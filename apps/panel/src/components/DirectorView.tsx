import { takeDurationSec } from '@shot-director/take-format';
import { useState } from 'preact/hooks';
import { formatSeconds, type LibraryEntry } from '../model/library.ts';
import {
  CUE_HEIGHTS_FT,
  DEFAULT_HEIGHT_FT,
  MAX_CUES,
  STARTERS,
  TRIGGER_INFO,
  TRIGGER_ORDER,
  cueEntry,
  feet,
  hasHeight,
  suitsTrigger,
  triggerText,
  type Cue,
} from '../model/cues.ts';
import type { CueState, Status, TriggerId } from '../protocol.ts';
import { ActionIcon } from './Icons.tsx';
import { ScreenHeader } from './ScreenHeader.tsx';
import { Section } from './Section.tsx';

interface Props {
  readonly status: Status | null;
  /** The library's takes for the aircraft flown now. */
  readonly entries: readonly LibraryEntry[];
  readonly cues: readonly Cue[];
  readonly holdSec: number;
  readonly onCues: (cues: readonly Cue[]) => void;
  readonly onArm: () => void;
  readonly onClose: () => void;
}

const STATE_LABELS: Readonly<Record<CueState, string>> = {
  waiting: 'Waiting',
  due: 'Starting',
  fired: 'Played',
  skipped: 'Skipped',
};

/** Why the list can't be armed now, or `null`. */
function armBlocked(status: Status | null, playable: number): string | null {
  if (!status) return 'Waiting for the Shot Director module.';
  if (!status.director)
    return 'Restart the simulator: the module it loaded is older than this panel.';
  if (!status.sim.connected) return 'Waiting for the simulator.';
  if (!status.aircraft) return 'Load a flight first.';
  return playable === 0 ? 'Add a cue first.' : null;
}

/**
 * Director (docs/ux-flows.md, "Director"): cues that start takes by themselves as the flight goes,
 * armed together. While armed the list is the module's, and can't be changed.
 */
export function DirectorView({ status, entries, cues, holdSec, onCues, onArm, onClose }: Props) {
  const armed = status?.director?.armed === true ? status.director : null;
  const blocked = armBlocked(status, cues.filter((c) => cueEntry(c, entries)).length);
  return (
    <section class="sd-shape sd-director" aria-label="Director">
      <ScreenHeader title="Director" onBack={onClose} />
      <div class="sd-shape-body">
        <p class="sd-muted sd-director-note">
          Each cue starts a take by itself, once, even with this panel closed. Your own view comes
          back in between.
        </p>
        {armed ? (
          <Section title="Cues" icon="steps">
            <ul class="sd-rows" aria-label="Cues armed">
              {armed.cues.map((c, i) => (
                <li key={i} class="sd-row">
                  <div class="sd-row-text">
                    <span class="sd-row-label">{triggerText(c)}</span>
                    <span class="sd-row-hint">{c.title}</span>
                  </div>
                  <span class={`sd-chip${c.state === 'due' ? ' sd-chip--on' : ''}`}>
                    {STATE_LABELS[c.state]}
                  </span>
                </li>
              ))}
            </ul>
          </Section>
        ) : (
          <>
            <CueList cues={cues} entries={entries} holdSec={holdSec} onCues={onCues} />
            <AddCue cues={cues} entries={entries} holdSec={holdSec} onCues={onCues} />
          </>
        )}
      </div>
      {/* While armed, Disarm is in the header, on every page. */}
      {!armed && (
        <div class="sd-director-arm">
          {blocked !== null && (
            <p class="sd-take-reason" id="sd-arm-reason">
              {blocked}
            </p>
          )}
          <button
            type="button"
            class="sd-btn sd-btn--primary"
            disabled={blocked !== null}
            aria-describedby={blocked === null ? undefined : 'sd-arm-reason'}
            onClick={onArm}
          >
            <ActionIcon kind="director" />
            Arm
          </button>
        </div>
      )}
    </section>
  );
}

type ListProps = Pick<Props, 'cues' | 'entries' | 'holdSec' | 'onCues'>;

function CueList({ cues, entries, holdSec, onCues }: ListProps) {
  const move = (at: number, to: number): void => {
    const next = [...cues];
    const [c] = next.splice(at, 1);
    if (c) next.splice(to, 0, c);
    onCues(next);
  };
  return (
    <Section title="Cues" icon="steps">
      {cues.length === 0 ? (
        <>
          <p class="sd-row-empty">Start from a list, or add your own cues below.</p>
          <div class="sd-views-actions">
            {STARTERS.map((s) => (
              <button
                key={s.name}
                type="button"
                class="sd-btn sd-btn--secondary"
                aria-label={`Start from ${s.name}`}
                onClick={() => {
                  onCues(s.cues);
                }}
              >
                {s.name}
              </button>
            ))}
          </div>
        </>
      ) : (
        <>
          <ul class="sd-rows" aria-label="Cues of the list">
            {cues.map((c, i) => {
              const e = cueEntry(c, entries);
              const title = e?.take.title ?? c.title;
              const name = `${triggerText(c)}, ${title}`;
              return (
                <li key={`${c.on}-${String(c.heightFt)}-${c.takeKey}-${String(i)}`} class="sd-row">
                  <div class="sd-row-text">
                    <span class="sd-row-label">{triggerText(c)}</span>
                    {e ? (
                      <span class="sd-row-hint">
                        {title} · {formatSeconds(takeDurationSec(e.take, holdSec))}
                      </span>
                    ) : (
                      <span class="sd-take-reason">{title}: not in your takes, left out.</span>
                    )}
                  </div>
                  <div class="sd-row-control">
                    <button
                      type="button"
                      class="sd-btn sd-btn--secondary sd-btn--square"
                      aria-label={`Move ${name} up`}
                      disabled={i === 0}
                      onClick={() => {
                        move(i, i - 1);
                      }}
                    >
                      <ActionIcon kind="up" />
                    </button>
                    <button
                      type="button"
                      class="sd-btn sd-btn--secondary sd-btn--square"
                      aria-label={`Move ${name} down`}
                      disabled={i === cues.length - 1}
                      onClick={() => {
                        move(i, i + 1);
                      }}
                    >
                      <ActionIcon kind="down" />
                    </button>
                    <button
                      type="button"
                      class="sd-btn sd-btn--secondary sd-btn--square"
                      aria-label={`Remove ${name}`}
                      onClick={() => {
                        onCues(cues.filter((_, at) => at !== i));
                      }}
                    >
                      <ActionIcon kind="close" />
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
          <p class="sd-row-hint sd-views-hint">
            They fire as the flight goes, whatever their order; if two fire at once, the first
            listed plays.
          </p>
        </>
      )}
    </Section>
  );
}

function AddCue({ cues, entries, holdSec, onCues }: ListProps) {
  const [on, setOn] = useState<TriggerId>('takeoffRoll');
  const [heightFt, setHeightFt] = useState(DEFAULT_HEIGHT_FT);
  const takes = entries.filter((e) => suitsTrigger(on, e.take));
  const full = cues.length >= MAX_CUES;
  const chosen = { on, ...(hasHeight(on) ? { heightFt } : {}) };
  return (
    <Section title="Add a cue" icon="take">
      <h4 class="sd-label sd-add-group">When</h4>
      <div class="sd-roles sd-triggers" role="group" aria-label="When it starts">
        {TRIGGER_ORDER.map((t) => (
          <button
            key={t}
            type="button"
            class={`sd-role${t === on ? ' sd-role--on' : ''}`}
            aria-pressed={t === on}
            onClick={() => {
              setOn(t);
            }}
          >
            {TRIGGER_INFO[t].label}
          </button>
        ))}
      </div>
      {hasHeight(on) && (
        <div class="sd-roles" role="group" aria-label="Height above the ground">
          {CUE_HEIGHTS_FT.map((h) => (
            <button
              key={h}
              type="button"
              class={`sd-role${h === heightFt ? ' sd-role--on' : ''}`}
              aria-pressed={h === heightFt}
              onClick={() => {
                setHeightFt(h);
              }}
            >
              {feet(h)}
            </button>
          ))}
        </div>
      )}
      <p class="sd-row-hint sd-views-hint">{TRIGGER_INFO[on].hint}</p>
      <h4 class="sd-label sd-add-group">Play</h4>
      {full && <p class="sd-row-empty">{String(MAX_CUES)} cues at most.</p>}
      <ul class="sd-rows" aria-label="Takes to cue">
        {takes.map((e) => (
          <li key={e.key} class="sd-row">
            <div class="sd-row-text">
              <span class="sd-row-label">{e.take.title}</span>
              <span class="sd-row-hint">{formatSeconds(takeDurationSec(e.take, holdSec))}</span>
            </div>
            <div class="sd-row-control">
              <button
                type="button"
                class="sd-btn sd-btn--secondary sd-btn--square"
                aria-label={`Cue ${e.take.title}`}
                title={`Cue ${e.take.title}`}
                disabled={full}
                onClick={() => {
                  onCues([...cues, { ...chosen, takeKey: e.key, title: e.take.title }]);
                }}
              >
                <ActionIcon kind="add" />
              </button>
            </div>
          </li>
        ))}
      </ul>
    </Section>
  );
}
