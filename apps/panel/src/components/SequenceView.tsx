import {
  ROLE_LABELS,
  buildSequence,
  takeDurationSec,
  takeIdFrom,
  type NamedView,
  type SequenceStep,
  type Take,
  type ViewMap,
  type ViewRole,
} from '@shot-director/take-format';
import { useEffect, useMemo, useState } from 'preact/hooks';
import {
  availability,
  formatSeconds,
  type LibraryEntry,
  type SequenceRecipe,
} from '../model/library.ts';
import { aircraftFromStatus } from '../model/shape.ts';
import { ROLE_ORDER, currentViews, viewPlace } from '../model/views.ts';
import type { Status } from '../protocol.ts';
import { setSimInputFocus } from '../sim-input.ts';
import { ScreenHeader } from './ScreenHeader.tsx';
import { Section } from './Section.tsx';
import { Segmented } from './Segmented.tsx';
import { ActionIcon, BlendIcon, StepKindIcon } from './Icons.tsx';

interface Props {
  readonly status: Status | null;
  readonly entries: readonly LibraryEntry[];
  readonly maps: readonly ViewMap[];
  readonly holdSec: number;
  /** A saved sequence to change, step by step; otherwise a new one. */
  readonly editing?: LibraryEntry | null;
  readonly onPreview: (take: Take) => void;
  readonly onSave: (take: Take, sequence: SequenceRecipe) => void;
  readonly onClose: () => void;
  readonly now?: () => number;
}

const TITLE_ID = 'sd-sequence-title';
const VIEW_HOLDS = ['3', '5', '8'] as const;
type ViewHold = (typeof VIEW_HOLDS)[number];
const BLENDS = ['0', '2', '4'] as const;
type Blend = (typeof BLENDS)[number];

/** One step as the editor lists it. */
interface Step {
  readonly id: number;
  readonly label: string;
  readonly step: SequenceStep;
}

const stepSec = (s: SequenceStep, holdSec: number): number =>
  s.kind === 'view' ? s.durationSec : takeDurationSec(s.take, holdSec);

/**
 * Sequence (docs/ux-flows.md, "Sequence"): one take made of the aircraft's own views, by what they
 * show, and camera takes from the library, in order. It plays and saves like any take, and on
 * another aircraft each view plays that aircraft's view of the same role.
 */
export function SequenceView({
  status,
  entries,
  maps,
  holdSec,
  editing = null,
  onPreview,
  onSave,
  onClose,
  now = Date.now,
}: Props) {
  const recipe = editing?.sequence;
  const [steps, setSteps] = useState<readonly Step[]>(() =>
    (recipe?.steps ?? []).map((s, i) => ({ id: i + 1, label: s.label, step: s.step })),
  );
  const [nextId, setNextId] = useState((recipe?.steps.length ?? 0) + 1);
  const [title, setTitle] = useState(editing ? editing.take.title : 'My sequence');
  const [viewHold, setViewHold] = useState<ViewHold>('5');
  const [blend, setBlend] = useState<Blend>(
    BLENDS.find((b) => Number(b) === recipe?.blendSec) ?? '0',
  );
  const [error, setError] = useState<string | null>(null);
  useEffect(
    () => () => {
      setSimInputFocus(TITLE_ID, false);
    },
    [],
  );

  const named = currentViews(status, maps).views;
  const roleView = (role: ViewRole): NamedView | undefined => named.find((v) => v.role === role);
  const unroled = named.filter((v) => v.role === undefined);
  // Camera takes that play here and now (a sequence of sequences is fine: it is a take).
  const takes = useMemo(
    () => entries.filter((e) => availability(e.take, status).playable),
    [entries, status],
  );

  const add = (label: string, step: SequenceStep): void => {
    setSteps((current) => [...current, { id: nextId, label, step }]);
    setNextId(nextId + 1);
    setError(null);
  };
  const addView = (label: string, view: SequenceStep & { kind: 'view' }): void => {
    add(label, view);
  };
  const move = (at: number, by: number): void => {
    setSteps((current) => {
      const to = at + by;
      if (to < 0 || to >= current.length) return current;
      const next = [...current];
      const [s] = next.splice(at, 1);
      if (s) next.splice(to, 0, s);
      return next;
    });
  };
  const build = () =>
    buildSequence({
      id: editing ? editing.take.id : takeIdFrom(title, now()),
      title,
      steps: steps.map((s) => s.step),
      aircraft: aircraftFromStatus(status),
      model: status?.aircraft?.model,
      holdSec,
      blendSec: Number(blend),
    });
  const run = (then: (take: Take, sequence: SequenceRecipe) => void): void => {
    const result = build();
    if (!result.ok) {
      setError(result.error);
      return;
    }
    setError(null);
    then(result.take, {
      steps: steps.map((s) => ({ label: s.label, step: s.step })),
      blendSec: Number(blend),
    });
  };
  const totalSec = steps.reduce((t, s) => t + stepSec(s.step, holdSec), 0);
  const hold = Number(viewHold);

  return (
    <section
      class="sd-shape sd-sequence"
      aria-label={editing ? `Edit ${editing.take.title}` : 'Sequence'}
    >
      <ScreenHeader title={editing ? editing.take.title : 'Sequence'} onBack={onClose} />
      <div class="sd-shape-body">
        <Section
          title="Steps"
          icon="steps"
          summary={
            steps.length === 0 ? 'None yet' : `${String(steps.length)} · ${formatSeconds(totalSec)}`
          }
        >
          <ul class="sd-rows" aria-label="Steps of the sequence">
            {steps.length === 0 && (
              <li class="sd-row-empty">Add the aircraft’s views and takes below, in order.</li>
            )}
            {steps.map((s, i) => (
              <li key={s.id} class="sd-row">
                <div class="sd-row-text">
                  <span class="sd-row-label">
                    {String(i + 1)}. {s.label}
                  </span>
                  <span class="sd-row-hint sd-step-hint">
                    <StepKindIcon kind={s.step.kind} />
                    <span>
                      {s.step.kind === 'view' ? 'View' : 'Take'} ·{' '}
                      {formatSeconds(stepSec(s.step, holdSec))}
                    </span>
                  </span>
                </div>
                <div class="sd-row-control">
                  <button
                    type="button"
                    class="sd-btn sd-btn--secondary sd-btn--square"
                    aria-label={`Move ${s.label} up`}
                    title={`Move ${s.label} up`}
                    disabled={i === 0}
                    onClick={() => {
                      move(i, -1);
                    }}
                  >
                    <ActionIcon kind="up" />
                  </button>
                  <button
                    type="button"
                    class="sd-btn sd-btn--secondary sd-btn--square"
                    aria-label={`Move ${s.label} down`}
                    title={`Move ${s.label} down`}
                    disabled={i === steps.length - 1}
                    onClick={() => {
                      move(i, 1);
                    }}
                  >
                    <ActionIcon kind="down" />
                  </button>
                  <button
                    type="button"
                    class="sd-btn sd-btn--secondary sd-btn--square"
                    aria-label={`Remove ${s.label}`}
                    title={`Remove ${s.label}`}
                    onClick={() => {
                      setSteps((current) => current.filter((x) => x.id !== s.id));
                    }}
                  >
                    <span class="sd-icon-remove" aria-hidden="true" />
                  </button>
                </div>
              </li>
            ))}
          </ul>
        </Section>

        <Section
          title="Add a view"
          icon="view"
          collapsible
          defaultOpen
          summary={`${String(hold)} s each`}
        >
          <div class="sd-add-hold">
            <span class="sd-label">Each view holds</span>
            <Segmented
              label="How long each view holds"
              value={viewHold}
              options={VIEW_HOLDS.map((v) => ({ value: v, label: `${v} s` }))}
              onChange={setViewHold}
            />
          </div>
          <h4 class="sd-label sd-add-group">By what it shows</h4>
          <p class="sd-row-hint sd-views-hint">
            On another aircraft, its own view of the same thing plays.
          </p>
          <div class="sd-roles sd-roles--grid" role="group" aria-label="Views by what they show">
            {ROLE_ORDER.map((role) => {
              const own = roleView(role);
              return (
                <button
                  key={role}
                  type="button"
                  class="sd-role"
                  aria-label={`Add the ${ROLE_LABELS[role]} view${own ? ` (${own.name})` : ''}`}
                  onClick={() => {
                    addView(ROLE_LABELS[role], {
                      kind: 'view',
                      name: ROLE_LABELS[role],
                      view: own
                        ? { type: own.type, index: own.index, role }
                        : role === 'captain' || role === 'first-officer'
                          ? { type: 'pilot', index: 1, role }
                          : { type: 'fixed', index: 0, role },
                      durationSec: hold,
                    });
                  }}
                >
                  {ROLE_LABELS[role]}
                  {own ? '' : ' *'}
                </button>
              );
            })}
          </div>
          <p class="sd-row-hint sd-views-hint">
            * Not named on this aircraft: a camera stands in (Settings › Name views).
          </p>
          {unroled.length > 0 && (
            <>
              <h4 class="sd-label sd-add-group">Only on this aircraft</h4>
              <p class="sd-row-hint sd-views-hint">
                Views without a role keep the sequence to this aircraft type.
              </p>
              <div
                class="sd-roles sd-roles--grid"
                role="group"
                aria-label="This aircraft’s other views"
              >
                {unroled.map((v) => (
                  <button
                    key={`${v.type}-${String(v.index)}`}
                    type="button"
                    class="sd-role"
                    aria-label={`Add ${v.name} (${viewPlace(v)})`}
                    onClick={() => {
                      addView(v.name, {
                        kind: 'view',
                        name: v.name,
                        view: { type: v.type, index: v.index },
                        durationSec: hold,
                      });
                    }}
                  >
                    {v.name}
                  </button>
                ))}
              </div>
            </>
          )}
        </Section>

        <Section
          title="Add a take"
          icon="take"
          collapsible
          defaultOpen={false}
          summary={`${String(takes.length)} play here`}
        >
          <ul class="sd-rows" aria-label="Takes to add">
            {takes.length === 0 && <li class="sd-row-empty">No take plays here now.</li>}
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
                    aria-label={`Add ${e.take.title}`}
                    title={`Add ${e.take.title}`}
                    onClick={() => {
                      add(e.take.title, { kind: 'take', take: e.take });
                    }}
                  >
                    <ActionIcon kind="add" />
                  </button>
                </div>
              </li>
            ))}
          </ul>
        </Section>

        <Section title="Finish" icon="finish">
          <label class="sd-label sd-sequence-field" htmlFor={TITLE_ID}>
            Title
          </label>
          <input
            id={TITLE_ID}
            class="sd-input sd-sequence-title"
            type="text"
            autocomplete="off"
            spellcheck={false}
            maxLength={60}
            value={title}
            onInput={(e) => {
              setTitle(e.currentTarget.value);
            }}
            onFocus={() => {
              setSimInputFocus(TITLE_ID, true);
            }}
            onBlur={() => {
              setSimInputFocus(TITLE_ID, false);
            }}
          />
          <span class="sd-label sd-sequence-field">Between camera moves</span>
          <Segmented
            label="Between camera moves"
            value={blend}
            options={BLENDS.map((b) => ({
              value: b,
              label: b === '0' ? 'Cut' : `Glide ${b} s`,
              icon: <BlendIcon kind={b === '0' ? 'cut' : 'glide'} />,
            }))}
            onChange={setBlend}
          />
          {error && (
            <p class="sd-note sd-note--bad" role="status">
              {error}
            </p>
          )}
          <div class="sd-views-actions">
            <button
              type="button"
              class="sd-btn sd-btn--secondary"
              disabled={steps.length === 0}
              onClick={() => {
                run(onPreview);
              }}
            >
              <ActionIcon kind="play" />
              Preview
            </button>
            <button
              type="button"
              class="sd-btn sd-btn--primary"
              disabled={steps.length === 0}
              onClick={() => {
                run(onSave);
              }}
            >
              <ActionIcon kind="save" />
              {editing ? 'Save changes' : 'Save to my takes'}
            </button>
          </div>
        </Section>
      </div>
    </section>
  );
}
