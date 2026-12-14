// Renders an HTML page to pictures with headless Edge (no Playwright needed): a motion graphic
// (lower third, chapter card, feature label, banner, intro/outro sting) as a transparent video to
// overlay in a cut, or a still (thumbnail, logo, card).
//
//   node graphic.mjs <page.html> <out.mov> [--size 1920x1080] [--fps 30] [--dur 4]   # animation
//   node graphic.mjs <page.html> <out.png> [--size 1280x720] [--at 1.2]              # one frame
//   add --png to an animation to keep its frames as a PNG folder instead of a .mov
//
// The page draws on a transparent background (html, body { background: transparent }) and animates
// with CSS animations or the Web Animations API. Every frame is set exactly (each animation is
// paused and seeked to t), so timing is frame-accurate on any machine. --dur defaults to the
// longest animation. A .mov is QuickTime PNG with alpha; overlay it with
//   ffmpeg -i cut.mp4 -itsoffset <t> -i out.mov -filter_complex "[0][1]overlay=eof_action=pass" …
// A .png output is the frame at --at seconds (default: the end of the animations, i.e. the settled
// layout), transparent where the page is.
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const EDGE = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const args = process.argv.slice(2);
const opt = (name, def) => {
  const i = args.indexOf(name);
  if (i < 0) return def;
  const [, v] = args.splice(i, 2);
  return v;
};
const keepPng = args.includes('--png') && args.splice(args.indexOf('--png'), 1).length > 0;
const still = (args[1] ?? '').toLowerCase().endsWith('.png');
const [w, h] = opt('--size', still ? '1280x720' : '1920x1080')
  .split('x')
  .map(Number);
const fps = Number(opt('--fps', '30'));
const durArg = opt('--dur');
const atArg = opt('--at');
const [html, out] = args;
if (!html || !out) {
  console.error(
    'node graphic.mjs <page.html> <out.mov|out.png> [--size WxH] [--fps 30] [--dur s] [--at s] [--png]',
  );
  process.exit(2);
}
if (!existsSync(EDGE)) throw new Error(`Microsoft Edge not found at ${EDGE}`);

// Edge, headless, on a free port it writes into the profile folder.
const profile = mkdtempSync(join(tmpdir(), 'sd-graphic-'));
const edge = spawn(EDGE, [
  '--headless=new',
  '--remote-debugging-port=0',
  `--user-data-dir=${profile}`,
  '--hide-scrollbars',
  '--force-device-scale-factor=1',
  '--no-first-run',
  'about:blank',
]);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let port;
for (let i = 0; i < 100 && !port; i++) {
  await sleep(100);
  const f = join(profile, 'DevToolsActivePort');
  if (existsSync(f)) port = readFileSync(f, 'utf8').split('\n')[0].trim();
}
if (!port) throw new Error('Edge did not open its debugging port');
let pageWs;
for (let i = 0; i < 50 && !pageWs; i++) {
  const list = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
  pageWs = list.find((t) => t.type === 'page')?.webSocketDebuggerUrl;
  if (!pageWs) await sleep(100);
}

const socket = new WebSocket(pageWs);
await new Promise((ok, fail) => {
  socket.addEventListener('open', ok);
  socket.addEventListener('error', () => fail(new Error('CDP connection failed')));
});
let next = 0;
const waiting = new Map();
socket.addEventListener('message', (e) => {
  const m = JSON.parse(String(e.data));
  if (m.id && waiting.has(m.id)) {
    waiting.get(m.id)(m);
    waiting.delete(m.id);
  }
});
const send = (method, params = {}) =>
  new Promise((ok, fail) => {
    const id = ++next;
    waiting.set(id, (m) =>
      m.error ? fail(new Error(`${method}: ${m.error.message}`)) : ok(m.result),
    );
    socket.send(JSON.stringify({ id, method, params }));
  });
const evaluate = async (expression) =>
  (await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true })).result
    .value;

try {
  await send('Emulation.setDeviceMetricsOverride', {
    width: w,
    height: h,
    deviceScaleFactor: 1,
    mobile: false,
  });
  await send('Emulation.setDefaultBackgroundColorOverride', { color: { r: 0, g: 0, b: 0, a: 0 } });
  await send('Page.navigate', { url: pathToFileURL(resolve(html)).href });
  for (let i = 0; i < 100; i++) {
    if ((await evaluate('document.readyState')) === 'complete') break;
    await sleep(100);
  }
  await evaluate('document.fonts.ready.then(() => true)');
  // Pause everything at 0 and find the longest animation.
  const longest = await evaluate(`Math.max(0, ...document.getAnimations().map((a) => {
    a.pause(); a.currentTime = 0;
    const t = a.effect.getComputedTiming();
    return Number.isFinite(t.endTime) ? t.endTime / 1000 : 0;
  }))`);
  const seek = (sec) =>
    evaluate(`(() => { for (const a of document.getAnimations()) { a.pause(); a.currentTime = ${sec * 1000}; }
      return new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => r(true)))); })()`);
  const shoot = async (file) => {
    const { data } = await send('Page.captureScreenshot', { format: 'png' });
    writeFileSync(file, Buffer.from(data, 'base64'));
  };

  if (still) {
    await seek(atArg != null ? Number(atArg) : longest);
    mkdirSync(dirname(resolve(out)), { recursive: true });
    await shoot(out);
    console.log(`${out}: ${w}x${h} at ${atArg ?? longest} s`);
  } else {
    const dur = durArg ? Number(durArg) : longest || 3;
    const frames = Math.round(dur * fps);
    const dir = keepPng ? out.replace(/\.[^.]+$/, '') : join(profile, 'frames');
    mkdirSync(dir, { recursive: true });
    for (let i = 0; i < frames; i++) {
      await seek(i / fps);
      await shoot(join(dir, `f${String(i).padStart(5, '0')}.png`));
    }
    if (!keepPng) {
      const r = spawnSync(
        'ffmpeg',
        [
          '-hide_banner',
          '-loglevel',
          'error',
          '-y',
          '-framerate',
          String(fps),
          '-i',
          join(dir, 'f%05d.png'),
          '-c:v',
          'png',
          '-pix_fmt',
          'rgba',
          out,
        ],
        { stdio: 'inherit' },
      );
      if (r.status !== 0) throw new Error('ffmpeg failed');
    }
    console.log(
      `${keepPng ? dir : out}: ${frames} frames, ${dur.toFixed(2)} s, ${w}x${h} @ ${fps}`,
    );
  }
} finally {
  socket.close();
  edge.kill();
  await sleep(300);
  rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
}
