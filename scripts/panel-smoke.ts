// Clicks through the panel and checks what it shows, in a web browser or in the simulator.
//
//   node scripts/panel-smoke.ts --target browser [--url http://127.0.0.1:5190] [--out dir]
//       The preview with a fake module (pnpm --filter @shot-director/panel dev), in headless Edge.
//       Adds a take and a broken file to the fake Inbox, imports them, and saves screenshots.
//   node scripts/panel-smoke.ts --target sim [--out dir]
//       The panel in MSFS, through the Coherent GT debugger (Dev Mode, port 19999). Read-only:
//       it opens Settings and comes back, and imports nothing into the player's library. Measure
//       shows its camera for a moment and gives the view back; it saves no measurement.
//
// scripts/test-local.ps1 runs it. Exit code 0 when every check passes.
import { spawn, type ChildProcess } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const args = process.argv.slice(2);
const option = (name: string, fallback: string): string => {
  const at = args.indexOf(`--${name}`);
  return at >= 0 && at + 1 < args.length ? (args[at + 1] ?? fallback) : fallback;
};
const target = option('target', 'browser');
if (target !== 'browser' && target !== 'sim') throw new Error('--target is browser or sim.');
const url = option('url', 'http://127.0.0.1:5190');
const out = resolve(option('out', 'out/test-local'));
const EDGE = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const EDGE_PORT = 9333;
const COHERENT = 'http://127.0.0.1:19999';
const PANEL_URL = 'coui://html_ui/InGamePanels/ShotDirector/ShotDirector.html';

/** A property of an unknown value, or undefined. */
function prop(value: unknown, key: string): unknown {
  if (typeof value !== 'object' || value === null) return undefined;
  return Object.getOwnPropertyDescriptor(value, key)?.value;
}
/** The items of an unknown value, when it is an array. */
const items = (value: unknown): readonly unknown[] => (Array.isArray(value) ? value : []);
const text = (value: unknown): string => (typeof value === 'string' ? value : '');
const sleep = (ms: number): Promise<void> =>
  new Promise((done) => {
    setTimeout(done, ms);
  });

/** A minimal Chrome DevTools Protocol client (Edge and Coherent GT both speak it). */
class Cdp {
  private next = 0;
  private readonly waiting = new Map<number, (result: unknown) => void>();
  readonly console: string[] = [];

  private readonly socket: WebSocket;

  // Not a parameter property: Node runs this file by stripping types, which can't rewrite those.
  private constructor(socket: WebSocket) {
    this.socket = socket;
    socket.addEventListener('message', (event) => {
      const message: unknown = JSON.parse(text(event.data));
      const id = prop(message, 'id');
      if (typeof id === 'number') {
        this.waiting.get(id)?.(prop(message, 'result') ?? { error: prop(message, 'error') });
        this.waiting.delete(id);
      } else if (prop(message, 'method') === 'Console.messageAdded') {
        const m = prop(prop(message, 'params'), 'message');
        this.console.push(`${text(prop(m, 'level'))}: ${text(prop(m, 'text'))}`);
      }
    });
  }

  static connect(wsUrl: string): Promise<Cdp> {
    return new Promise((done, fail) => {
      const socket = new WebSocket(wsUrl);
      socket.addEventListener('open', () => {
        done(new Cdp(socket));
      });
      socket.addEventListener('error', () => {
        fail(new Error(`Could not connect to ${wsUrl}.`));
      });
    });
  }

  send(method: string, params: Record<string, unknown> = {}): Promise<unknown> {
    const id = ++this.next;
    this.socket.send(JSON.stringify({ id, method, params }));
    return new Promise((done, fail) => {
      const timer = setTimeout(() => {
        fail(new Error(`${method}: no answer.`));
      }, 10_000);
      this.waiting.set(id, (result) => {
        clearTimeout(timer);
        done(result);
      });
    });
  }

  /** Evaluates ES5 code in the page (Coherent GT has no newer syntax there) and returns its value. */
  async eval(expression: string): Promise<unknown> {
    const result = await this.send('Runtime.evaluate', { expression, returnByValue: true });
    return prop(prop(result, 'result'), 'value');
  }

  close(): void {
    this.socket.close();
  }
}

async function getJson(address: string): Promise<unknown> {
  const response = await fetch(address);
  return response.json();
}

/** Waits until `check` returns something truthy, or fails after `ms`. */
async function until<T>(what: string, ms: number, check: () => Promise<T>): Promise<T> {
  const end = Date.now() + ms;
  for (;;) {
    try {
      const value = await check();
      if (value) return value;
    } catch {
      // not there yet
    }
    if (Date.now() > end) throw new Error(`Timed out: ${what}.`);
    await sleep(250);
  }
}

// Edge's profile is a temp folder named sd-edge-<pid>-<random>. It goes when the script exits, on an
// error or Ctrl+C too. A killed run can't clean up after itself, so each run first removes the
// profiles of runs that are no longer running.
let edge: ChildProcess | null = null;
let profile: string | null = null;

function removeProfile(dir: string): boolean {
  try {
    // Edge can hold its profile a moment after it exits.
    rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
    return true;
  } catch {
    return false;
  }
}

function isRunning(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    return prop(error, 'code') !== 'ESRCH';
  }
}

function removeStaleProfiles(): void {
  for (const name of readdirSync(tmpdir())) {
    const pid = /^sd-edge-(\d+)-[^-]+$/.exec(name)?.[1];
    if (pid !== undefined && !isRunning(Number(pid))) removeProfile(join(tmpdir(), name));
  }
}

process.on('exit', () => {
  edge?.kill();
  if (profile !== null && !removeProfile(profile)) {
    console.error(`Could not remove ${profile}: the next run will try again.`);
  }
});
const signals: readonly NodeJS.Signals[] = ['SIGINT', 'SIGTERM', 'SIGHUP'];
for (const signal of signals) {
  process.on(signal, () => process.exit(130));
}

async function openBrowser(): Promise<Cdp> {
  if (!existsSync(EDGE)) throw new Error(`Microsoft Edge not found at ${EDGE}.`);
  removeStaleProfiles();
  profile = mkdtempSync(join(tmpdir(), `sd-edge-${String(process.pid)}-`));
  edge = spawn(
    EDGE,
    [
      '--headless=new',
      `--remote-debugging-port=${String(EDGE_PORT)}`,
      `--user-data-dir=${profile}`,
      '--window-size=700,900',
      url,
    ],
    { stdio: 'ignore' },
  );
  const wsUrl = await until('Edge to open the preview', 20_000, async () => {
    const pages = await getJson(`http://127.0.0.1:${String(EDGE_PORT)}/json/list`);
    const page = items(pages).find((p) => text(prop(p, 'url')).startsWith(url));
    return text(prop(page, 'webSocketDebuggerUrl'));
  });
  return Cdp.connect(wsUrl);
}

async function openSim(): Promise<Cdp> {
  const id = await until(
    'the Shot Director panel in the Coherent GT debugger (Dev Mode on, toolbar loaded)',
    30_000,
    async () => {
      const pages = await getJson(`${COHERENT}/pagelist.json`);
      const page = items(pages).find(
        (p) => text(prop(p, 'url')).toLowerCase() === PANEL_URL.toLowerCase(),
      );
      const value = prop(page, 'id');
      return typeof value === 'number' ? String(value) : '';
    },
  );
  return Cdp.connect(`ws://127.0.0.1:19999/devtools/page/${id}`);
}

// ---- in-page helpers (ES5: they run in Coherent GT too)
const js = {
  text: (selector: string) =>
    `(function(){var e=document.querySelector(${JSON.stringify(selector)});return e?e.textContent:''})()`,
  count: (selector: string) => `document.querySelectorAll(${JSON.stringify(selector)}).length`,
  click: (label: string) =>
    `(function(){var b=document.querySelectorAll('button');for(var i=0;i<b.length;i++){` +
    `var n=b[i].getAttribute('aria-label')||b[i].textContent;` +
    `if(n===${JSON.stringify(label)}){b[i].click();return true}}return false})()`,
  values: (selector: string) =>
    `(function(){var e=document.querySelectorAll(${JSON.stringify(selector)}),r=[];` +
    `for(var i=0;i<e.length;i++)r.push(e[i].value);return r.join('\\n')})()`,
};

const results: { ok: boolean; what: string; detail: string }[] = [];
function check(ok: boolean, what: string, detail = ''): void {
  results.push({ ok, what, detail });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${what}${detail ? `  (${detail})` : ''}`);
}

async function screenshot(cdp: Cdp, name: string): Promise<void> {
  if (target !== 'browser') return; // the sim: test-local.ps1 takes a desktop screenshot
  const shot = await cdp.send('Page.captureScreenshot', { format: 'png' });
  const data = text(prop(shot, 'data'));
  if (data === '') return;
  mkdirSync(out, { recursive: true });
  const file = join(out, `${name}.png`);
  writeFileSync(file, Buffer.from(data, 'base64'));
  console.log(`      screenshot: ${file}`);
}

async function run(cdp: Cdp): Promise<void> {
  await cdp.send('Console.enable');
  const header = await until('the panel header', 20_000, async () => {
    const t = text(await cdp.eval(js.text('.sd-header-text')));
    return t !== '' && t !== 'Connecting…' ? t : '';
  });
  check(!header.includes('not answering'), 'the module answers', header);

  if (target === 'browser') {
    await cdp.eval(js.click('Parked'));
    await sleep(300);
  }
  // The panel may have been left on another page (Measure is two pages deep): back to the library.
  for (let i = 0; i < 3 && Number(await cdp.eval(js.count('.sd-library-actions'))) === 0; i++) {
    if ((await cdp.eval(js.click('Back'))) !== true) await cdp.eval(js.click('Back to takes'));
    await sleep(300);
  }
  const plays = Number(await cdp.eval(js.count('.sd-btn--play')));
  check(plays > 0, 'the library lists takes', `${String(plays)} play buttons`);
  await screenshot(cdp, '1-library');

  if (target === 'browser') {
    await cdp.eval(js.click('Inbox: empty it'));
    await cdp.eval(js.click('Inbox: add a take'));
    await cdp.eval(js.click('Inbox: add a measurement'));
    await cdp.eval(js.click('Inbox: add a broken file'));
  }
  check((await cdp.eval(js.click('Settings'))) === true, 'Settings opens');
  // Settings opens on this aircraft; the rest is folded.
  check((await cdp.eval(js.click('Work folder'))) === true, 'the work folder unfolds');
  const files = await until('the work folder to be read', 10_000, async () => {
    const t = text(await cdp.eval(js.text('.sd-settings-files')));
    return t.startsWith('Reading') ? '' : t;
  });
  check(files.startsWith('Inbox:'), 'Settings reads the work folder', files);
  if (target === 'browser') check(files.startsWith('Inbox: 3 files'), 'it counts the Inbox');
  const paths = text(await cdp.eval(js.values('.sd-settings-path input')));
  check(
    paths.includes('%APPDATA%\\Microsoft Flight Simulator\\Packages\\shot-director\\work'),
    'Settings shows the work folder paths',
  );
  check(
    Number(await cdp.eval(js.count('.sd-settings [aria-label="LOD ring for this aircraft"]'))) ===
      1,
    'Settings shows the LOD ring',
  );
  check((await cdp.eval(js.click('Measured aircraft'))) === true, 'the measurements unfold');
  const kept = await until('the measurements to be read', 10_000, async () => {
    const t = text(await cdp.eval(js.text('.sd-settings-kept')));
    return t === '' || t.includes('Reading') ? '' : t;
  });
  check(
    kept.startsWith('None yet') || kept.includes('m long'),
    'Settings lists the measured aircraft',
    kept,
  );
  await screenshot(cdp, '2-settings');
  check((await cdp.eval(js.click('About'))) === true, 'About unfolds');
  check(
    text(await cdp.eval(js.values('.sd-settings-path input'))).includes('ko-fi.com/'),
    'About gives the Ko-fi link',
  );
  await cdp.eval(
    `document.querySelector('[aria-label="Copy the Ko-fi link"]').scrollIntoView(false), true`,
  );
  await screenshot(cdp, '2-about');

  if (target === 'browser') {
    await cdp.eval(js.click('Import the files in the Inbox folder'));
    const note = await until('the import message', 5_000, async () =>
      text(await cdp.eval(js.text('.sd-settings .sd-note'))),
    );
    check(
      note.startsWith('Added “From Inbox 1”.') && note.includes('broken.sdtake'),
      'Import Inbox files adds the take and names the broken file',
      note,
    );
    check(
      note.includes('Kept the measurement of the A20N'),
      'Import Inbox files keeps the .sdfit measurement',
      note,
    );
    await until('the measurement in the list', 5_000, async () =>
      Number(await cdp.eval(js.count('[aria-label="Share the measurement of the A20N"]'))) === 1
        ? 'listed'
        : '',
    );
    await cdp.eval(js.click('Share the measurement of the A20N'));
    await sleep(300);
    const fitCode = text(await cdp.eval(js.values('#sd-share-code')));
    check(fitCode.startsWith('SD1.'), 'a measurement has a share code', fitCode.slice(0, 24));
    await cdp.eval(
      `(function(){var e=document.querySelector('.sd-settings-kept');if(e)e.scrollIntoView();return true})()`,
    );
    await screenshot(cdp, '3-imported');
  }

  // Measure: the camera shows, follows a move, and the view comes back on leaving.
  if (target === 'browser') {
    await cdp.eval(js.click('A32NX'));
    await sleep(300);
  }
  const measure =
    (await cdp.eval(js.click('Measure'))) === true ||
    (await cdp.eval(js.click('Measure again'))) === true;
  check(measure, 'Measure opens');
  const start = await until('the measuring camera', 10_000, async () =>
    text(await cdp.eval(js.text('.sd-measure-spot'))),
  );
  check(start.endsWith('m up'), 'Measure places the camera at the nose', start);
  check((await cdp.eval(js.click('Show the camera'))) === true, 'Show the camera');
  await cdp.eval(js.click('Move the camera in 1 m'));
  const moved = await until('the camera to show', 5_000, async () => {
    const playing = text(await cdp.eval(js.text('.sd-now-title')));
    return playing.startsWith('Measuring') ? playing : '';
  });
  check(moved === 'Measuring the nose', 'the measuring camera plays', moved);
  await sleep(500);
  await screenshot(cdp, '5-measure');
  check((await cdp.eval(js.click('Back'))) === true, 'Back from Measure');
  const stopped = await until('the view to come back', 5_000, async () =>
    Number(await cdp.eval(js.count('.sd-now-title'))) === 0 ? 'stopped' : '',
  );
  check(stopped === 'stopped', 'leaving Measure stops the camera');

  check((await cdp.eval(js.click('Back to takes'))) === true, 'Back to takes');
  await sleep(300);
  if (target === 'browser') {
    check(
      (await cdp.eval(js.count('[aria-label="Play From Inbox 1"]'))) === 1,
      'the imported take is in the library',
    );
  }
  // Import & share: the Inbox count; then Make a pack, where the browser packs the imported take
  // (the sim only opens the page and comes back).
  check((await cdp.eval(js.click('Import and share'))) === true, 'Import & share opens');
  const count = await until('the Inbox count', 5_000, async () =>
    text(await cdp.eval(js.text('.sd-inbox-count'))),
  );
  check(count.startsWith('Inbox:'), 'Import & share counts the Inbox', count);
  await screenshot(cdp, '4-import');
  check((await cdp.eval(js.click('Make a pack'))) === true, 'Make a pack opens');
  await sleep(300);
  if (target === 'browser') {
    await cdp.eval(js.click('Pick all'));
    await cdp.eval(
      `(function(){var f=document.getElementById('sd-pack-title');` +
        `var set=Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set;` +
        `set.call(f,'Smoke pack');f.dispatchEvent(new Event('input',{bubbles:true}));return true})()`,
    );
    await sleep(300);
    const code = text(await cdp.eval(js.values('#sd-share-code')));
    check(
      code.startsWith('SD1.'),
      'the pack has a share code',
      `${String(code.length)} characters`,
    );
    await screenshot(cdp, '4-pack');
  }
  check((await cdp.eval(js.click('Back'))) === true, 'Back from the pack');
  await sleep(300);
  check((await cdp.eval(js.click('Back to takes'))) === true, 'Back to takes from Import & share');
  await sleep(300);

  // Views: the aircraft's own views by what they show (read-only in the simulator).
  if (target === 'browser') {
    await cdp.eval(js.click('A310'));
    await sleep(300);
  }
  check((await cdp.eval(js.click('Settings'))) === true, 'Settings opens again');
  await sleep(300);
  check((await cdp.eval(js.click('Name this aircraft’s views'))) === true, 'Views opens');
  await sleep(500);
  const named = text(await cdp.eval(js.text('.sd-views .sd-card-summary')));
  check(named.length > 0, 'Views says what it knows of the aircraft', named);
  if (target === 'browser') {
    check(named === '17 views · built in', 'the A310 has its built-in views', named);
    await screenshot(cdp, '7-views');
    await cdp.eval(js.click('Scan the aircraft’s views one by one'));
    // A view counts as shown once the camera holds it for a second (SCAN_SHOWN_MS).
    const step = await until('the first view to show', 5_000, async () =>
      text(await cdp.eval(js.text('.sd-view-draft .sd-label'))),
    );
    check(step.startsWith('Seat 1'), 'Scan shows the first seat to name', step);
    await screenshot(cdp, '7-scan');
    check((await cdp.eval(js.click('Stop scan'))) === true, 'Stop scan');
    await sleep(300);
  }
  check((await cdp.eval(js.click('Back'))) === true, 'Back from Views');
  await sleep(300);
  check((await cdp.eval(js.click('Back to takes'))) === true, 'Back to takes from Settings');
  await sleep(300);

  // Sequence: views by role and takes, in order (browser only: Preview would move the camera).
  if (target === 'browser') {
    await cdp.eval(js.click('Shape a take'));
    await sleep(300);
    check((await cdp.eval(js.click('Gear'))) === true, 'Shape has the Gear template');
    await sleep(300);
    await screenshot(cdp, '9-gear');
    check((await cdp.eval(js.click('Stays level'))) === true, 'Shape can keep the camera level');
    await sleep(200);
    await cdp.eval(
      `(function(){var w=document.querySelector('.preview-window');if(w)w.style.width='340px';` +
        `var e=document.querySelector('.sd-side');if(e)e.scrollIntoView();return true})()`,
    );
    await sleep(200);
    const over = Number(
      await cdp.eval(
        `(function(){var b=document.querySelector('.sd-shape-body');` +
          `return b?b.scrollWidth-b.clientWidth:-1})()`,
      ),
    );
    check(over === 0, 'at 340 px Shape fits across', `${String(over)} px over`);
    await screenshot(cdp, '9-shape-narrow');
    await cdp.eval(
      `(function(){var w=document.querySelector('.preview-window');if(w)w.style.width='';return true})()`,
    );
    check(
      (await cdp.eval(js.click('Make a sequence of views and takes'))) === true,
      'Sequence opens from Shape',
    );
    await sleep(300);
    await cdp.eval(js.click('Add the Captain view (Pilot)'));
    await cdp.eval(js.click('Add the Right window view (Porthole 01)'));
    await sleep(300);
    const steps = Number(await cdp.eval(js.count('.sd-sequence .sd-rows .sd-row')));
    check(steps === 2, 'Sequence lists its steps', `${String(steps)} steps`);
    await screenshot(cdp, '8-sequence');
    await cdp.eval(
      `(function(){var e=document.querySelector('section[aria-label="Finish"]');if(e)e.scrollIntoView(false);return true})()`,
    );
    await sleep(200);
    await screenshot(cdp, '8-sequence-finish');
    check((await cdp.eval(js.click('Back to takes'))) === true, 'Back to takes from Sequence');
    await cdp.eval(js.click('Parked'));
    await sleep(300);
  }

  // Director: the starter list, armed, a cue that plays, and Disarm. In the simulator only opened:
  // arming there is a test of its own, in flight.
  check((await cdp.eval(js.click('Director'))) === true, 'Director opens');
  await sleep(300);
  if (target === 'browser') {
    const narrow = (px: string) =>
      `(function(){var w=document.querySelector('.preview-window');if(w)w.style.width='${px}';return true})()`;
    await cdp.eval(js.click('Start from Departure'));
    await sleep(300);
    const cues = Number(await cdp.eval(js.count('[aria-label="Cues of the list"] .sd-row')));
    check(cues === 4, 'the Departure list has its cues', String(cues));
    await screenshot(cdp, '11-director');
    await cdp.eval(js.click('Climbing through'));
    await cdp.eval(narrow('340px'));
    await cdp.eval(
      `(function(){var e=document.querySelector('.sd-triggers');if(e)e.scrollIntoView();return true})()`,
    );
    await sleep(300);
    await screenshot(cdp, '11-director-add-narrow');
    const directorOver = Number(
      await cdp.eval(
        `(function(){var b=document.querySelector('.sd-director .sd-shape-body');` +
          `return b?b.scrollWidth-b.clientWidth:-1})()`,
      ),
    );
    check(directorOver === 0, 'at 340 px Director fits across', `${String(directorOver)} px over`);
    check((await cdp.eval(js.click('Arm'))) === true, 'the list arms');
    await cdp.eval(js.click('Flying'));
    await sleep(300);
    await cdp.eval(js.click('Cue: gear up'));
    await sleep(400);
    check(
      text(await cdp.eval(js.text('.sd-armed-pill'))) === 'Armed · 3 left',
      'the header says how many cues are left',
    );
    await screenshot(cdp, '11-director-armed-narrow');
    await cdp.eval(narrow(''));
    await sleep(200);
    await screenshot(cdp, '11-director-armed');
    check((await cdp.eval(js.click('Disarm'))) === true, 'Disarm is in the header');
    await sleep(300);
    check(Number(await cdp.eval(js.count('.sd-armed-pill'))) === 0, 'the cues are disarmed');
    await cdp.eval(js.click('Stop'));
    await cdp.eval(js.click('Parked'));
  }
  check((await cdp.eval(js.click('Back to takes'))) === true, 'Back to takes from Director');
  await sleep(300);

  // Airport spots: in the simulator, of whatever airport is around (or none).
  check((await cdp.eval(js.click('Airport spots'))) === true, 'Airport spots opens');
  if (target === 'browser') {
    await cdp.eval(js.click('Flying'));
    await sleep(300);
  }
  const spots = await until('the airport to be looked for', 15_000, async () => {
    const t = text(await cdp.eval(js.text('.sd-spots .sd-shape-body')));
    return t === '' || t.includes('Looking') || t.includes('Measuring') ? '' : t;
  });
  const spotRows = Number(await cdp.eval(js.count('.sd-spot')));
  check(
    spotRows === 6 || spots.includes('No airport within') || spots.includes('Load a flight'),
    'Airport spots lists the nearest runway',
    spots.slice(0, 60),
  );
  if (target === 'browser') {
    check(spots.includes('Runway 18C / 36C'), 'the runway ahead comes first');
    check(spots.includes('Too far: '), 'a spot out of range says how far it is');
    await screenshot(cdp, '10-spots-far');
    await cdp.eval(js.click('Taxiing'));
    await cdp.eval(js.click('Runway 09 / 27'));
    await sleep(300);
    await cdp.eval(
      `(function(){var e=document.querySelector('section[aria-label="Runway 09 / 27"]');if(e)e.scrollIntoView();return true})()`,
    );
    const on = Number(await cdp.eval(js.count('.sd-spot .sd-btn--play:not(:disabled)')));
    check(on === 3, 'the spots near the aircraft can play', `${String(on)} of them`);
    check((await cdp.eval(js.click('Play 27 threshold'))) === true, 'a spot plays');
    await sleep(400);
    check(
      text(await cdp.eval(js.text('.sd-spot .sd-chip--on'))) === 'Playing',
      'the spot playing says so',
    );
    await screenshot(cdp, '10-spots');
    await cdp.eval(js.click('Stop'));
    await cdp.eval(
      `(function(){var w=document.querySelector('.preview-window');if(w)w.style.width='340px';return true})()`,
    );
    await sleep(300);
    const spotsOver = Number(
      await cdp.eval(
        `(function(){var b=document.querySelector('.sd-spots .sd-shape-body');` +
          `return b?b.scrollWidth-b.clientWidth:-1})()`,
      ),
    );
    check(spotsOver === 0, 'at 340 px Airport spots fits across', `${String(spotsOver)} px over`);
    await screenshot(cdp, '10-spots-narrow');
    await cdp.eval(
      `(function(){var w=document.querySelector('.preview-window');if(w)w.style.width='';return true})()`,
    );
    await cdp.eval(js.click('Parked'));
  }
  check((await cdp.eval(js.click('Back to takes'))) === true, 'Back to takes from Airport spots');
  await sleep(300);

  // A narrow window (the panel can be undocked and resized): the filter stays on one line.
  if (target === 'browser') {
    await cdp.eval(
      `(function(){var w=document.querySelector('.preview-window');if(w)w.style.width='340px';return true})()`,
    );
    await sleep(300);
    const tallest = Number(
      await cdp.eval(
        `(function(){var b=document.querySelectorAll('.sd-seg, .sd-shape-open'),m=0;` +
          `for(var i=0;i<b.length;i++)m=Math.max(m,b[i].offsetHeight);return m})()`,
      ),
    );
    check(
      tallest <= 48,
      'at 340 px the filter and Shape a take keep one line',
      `${String(tallest)} px`,
    );
    await screenshot(cdp, '6-narrow');
    await cdp.eval(
      `(function(){var w=document.querySelector('.preview-window');if(w)w.style.width='';return true})()`,
    );
  }

  const errors = cdp.console.filter((line) => line.startsWith('error'));
  check(errors.length === 0, 'no console errors', errors.join(' | '));
}

let cdp: Cdp | null = null;
try {
  cdp = target === 'browser' ? await openBrowser() : await openSim();
  await run(cdp);
} catch (error) {
  check(false, 'the run', error instanceof Error ? error.message : String(error));
} finally {
  cdp?.close();
}
const failed = results.filter((r) => !r.ok).length;
console.log(
  failed === 0
    ? `All ${String(results.length)} checks passed.`
    : `${String(failed)} of ${String(results.length)} checks failed.`,
);
process.exit(failed === 0 ? 0 : 1);
