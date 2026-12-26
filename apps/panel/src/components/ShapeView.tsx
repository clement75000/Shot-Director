import {
  ORBIT,
  TEMPLATES,
  guardMessage,
  initialValues,
  shapeTake,
  snap,
  takeIdFrom,
  templateById,
  type ShapeSize,
  type ShapeValues,
  type Side,
  type Take,
  type Template,
  type TemplateId,
} from '@shot-director/take-format';
import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { availability, type LibraryEntry, type ShapeRecipe } from '../model/library.ts';
import { PREVIEW_ID, previewTake, sizeFromStatus } from '../model/shape.ts';
import type { Status } from '../protocol.ts';
import { setSimInputFocus } from '../sim-input.ts';
import { PathPreview } from './PathPreview.tsx';
import { RingSetting } from './RingSetting.tsx';
import { ScreenHeader } from './ScreenHeader.tsx';
import { Segmented } from './Segmented.tsx';
import { Slider } from './Slider.tsx';
import { ActionIcon, SideIcon, TemplateIcon } from './Icons.tsx';

interface Props {
  readonly status: Status | null;
  /** A saved take to change, when it was shaped; otherwise a new one. */
  readonly editing: LibraryEntry | null;
  /** This aircraft's LOD ring, and what it is set for (`null` while no aircraft is known). */
  readonly ringM: number;
  /** The ring this aircraft gets without a setting. */
  readonly autoRingM: number;
  readonly ringFor: string | null;
  readonly onRing: (m: number | null) => void;
  readonly onPreview: (take: Take) => void;
  readonly onSave: (take: Take, shape: ShapeRecipe) => void;
  readonly onClose: () => void;
  /** Opens Sequence instead (offered for a new take): views and takes, in order. */
  readonly onSequence?: (() => void) | undefined;
  /** For the take ids (tests pass a fixed clock). */
  readonly now?: () => number;
}

const TITLE_FIELD_ID = 'sd-shape-title';
/** How long the sliders must rest before a running preview restarts with the new values. */
export const LIVE_PREVIEW_DELAY_MS = 400;

const SIDES: readonly Side[] = ['left', 'right'];

type Attachment = 'rides' | 'level';
const ATTACHMENTS = [
  { value: 'rides', label: 'Rides with the aircraft' },
  { value: 'level', label: 'Stays level' },
] as const satisfies readonly { readonly value: Attachment; readonly label: string }[];

const sameSize = (a: ShapeSize, b: ShapeSize): boolean =>
  a.wingspanM === b.wingspanM && a.lengthM === b.lengthM && a.noseM === b.noseM;

/** The value of each slider, with the template's start for any that is missing. */
function valueOf(template: Template, values: ShapeValues, size: ShapeSize, id: string): number {
  const spec = template.sliders.find((s) => s.id === id);
  if (!spec) return 0;
  return snap(spec, values.sliders[id] ?? spec.initial(size));
}

/**
 * Shape (docs/ux-flows.md): a template, a few sliders, a drawing of the path and its guards, a
 * live preview in the simulator, and Save, which asks only for a title.
 */
export function ShapeView({
  status,
  editing,
  ringM,
  autoRingM,
  ringFor,
  onRing,
  onPreview,
  onSave,
  onClose,
  onSequence,
  now = Date.now,
}: Props) {
  const [templateId, setTemplateId] = useState<TemplateId>(editing?.shape?.template ?? ORBIT.id);
  const template = templateById(templateId);
  // The status is a new object four times a second: keep the size until the aircraft's changes, so
  // the take is only rebuilt (and a running preview only restarted) when something real changes.
  const freshSize = sizeFromStatus(status);
  const [size, setSize] = useState<ShapeSize>(freshSize);
  if (!sameSize(size, freshSize)) setSize(freshSize);
  const [values, setValues] = useState<ShapeValues>(
    editing?.shape?.values ?? initialValues(template, size),
  );
  const [title, setTitle] = useState<string | null>(null);

  const take = useMemo(
    () =>
      shapeTake(template, values, size, {
        id: PREVIEW_ID,
        title: editing ? editing.take.title : template.title,
      }),
    [template, values, size, editing],
  );
  const { trace, guards } = useMemo(
    () => previewTake(take, size, status, ringM),
    [take, size, status, ringM],
  );
  const playable = availability(take, status);

  // While the preview plays, it follows the sliders: once they rest, it starts again with them
  // (unless the new take cannot play now, e.g. a roadside camera while parked).
  const previewing = status?.playing?.takeId === PREVIEW_ID && playable.playable;
  const takeJson = useMemo(() => JSON.stringify(take), [take]);
  const [sentJson, setSentJson] = useState<string | null>(null);
  const onPreviewRef = useRef(onPreview);
  useEffect(() => {
    onPreviewRef.current = onPreview;
  });
  useEffect(() => {
    if (!previewing || sentJson === null || sentJson === takeJson) return;
    const timer = setTimeout(() => {
      setSentJson(takeJson);
      onPreviewRef.current(take);
    }, LIVE_PREVIEW_DELAY_MS);
    return () => {
      clearTimeout(timer);
    };
  }, [previewing, sentJson, takeJson, take]);
  const preview = (): void => {
    setSentJson(takeJson);
    onPreview(take);
  };

  const pickTemplate = (id: TemplateId): void => {
    if (id === templateId) return;
    setTemplateId(id);
    setValues({
      ...initialValues(templateById(id), size),
      side: values.side,
      ...(values.level === undefined ? {} : { level: values.level }),
    });
  };
  const setSide = (side: Side): void => {
    setValues({ ...values, side });
  };
  const setSlider = (id: string, value: number): void => {
    setValues({ ...values, sliders: { ...values.sliders, [id]: value } });
  };

  const save = (event: Event): void => {
    event.preventDefault();
    const named = (title ?? '').trim() || template.title;
    const id = editing ? editing.take.id : takeIdFrom(named, now());
    onSave(shapeTake(template, values, size, { id, title: named }), {
      template: templateId,
      values,
    });
  };

  return (
    <section class="sd-shape" aria-label={editing ? `Edit ${editing.take.title}` : 'Shape a take'}>
      <ScreenHeader title={editing ? editing.take.title : 'Shape a take'} onBack={onClose} />
      <div class="sd-shape-body">
        <div class="sd-templates" role="group" aria-label="Kind of move">
          {TEMPLATES.map((t) => (
            <button
              key={t.id}
              type="button"
              class={`sd-template${t.id === templateId ? ' sd-template--on' : ''}`}
              aria-pressed={t.id === templateId}
              onClick={() => {
                pickTemplate(t.id);
              }}
            >
              <TemplateIcon kind={t.id} />
              {t.title}
            </button>
          ))}
          {onSequence && !editing && (
            <button
              type="button"
              class="sd-template"
              aria-label="Make a sequence of views and takes"
              onClick={onSequence}
            >
              <TemplateIcon kind="sequence" />
              Sequence…
            </button>
          )}
        </div>
        <p class="sd-muted sd-shape-desc">{template.description}</p>
        <PathPreview trace={trace} size={size} ringM={ringM} />
        <RingSetting ringM={ringM} autoM={autoRingM} aircraft={ringFor} onChange={onRing} />
        {guards.map((g) => (
          <p key={g.kind} class="sd-note sd-note--warn" role="status">
            <strong>Check: </strong>
            {guardMessage(g)}
          </p>
        ))}
        <div class="sd-side">
          <span class="sd-label">Side</span>
          <Segmented<Side>
            label="Side"
            value={values.side}
            options={SIDES.map((side) => ({
              value: side,
              label: side === 'left' ? 'Left' : 'Right',
              icon: <SideIcon side={side} />,
            }))}
            onChange={setSide}
          />
        </div>
        {template.canLevel && (
          <div class="sd-side">
            <span class="sd-label">Camera</span>
            <Segmented<Attachment>
              label="Camera"
              value={values.level === true ? 'level' : 'rides'}
              options={ATTACHMENTS}
              onChange={(picked) => {
                setValues({ ...values, level: picked === 'level' });
              }}
            />
          </div>
        )}
        {template.sliders.map((spec) => (
          <Slider
            key={`${templateId}-${spec.id}`}
            spec={spec}
            value={valueOf(template, values, size, spec.id)}
            onChange={(v) => {
              setSlider(spec.id, v);
            }}
          />
        ))}
      </div>
      {!playable.playable && <p class="sd-take-reason sd-shape-reason">{playable.reason}</p>}
      {title === null ? (
        <div class="sd-shape-actions">
          <button
            type="button"
            class="sd-btn sd-btn--primary"
            disabled={!playable.playable}
            onClick={preview}
          >
            <span class="sd-icon-play" aria-hidden="true" />
            {previewing ? 'Restart preview' : 'Preview'}
          </button>
          <button
            type="button"
            class="sd-btn sd-btn--secondary"
            onClick={() => {
              setTitle(editing ? editing.take.title : template.title);
            }}
          >
            <ActionIcon kind="save" />
            {editing ? 'Save changes…' : 'Save as take…'}
          </button>
        </div>
      ) : (
        <form class="sd-shape-save" onSubmit={save}>
          <label class="sd-label" htmlFor={TITLE_FIELD_ID}>
            Title
          </label>
          <div class="sd-import-row">
            <input
              id={TITLE_FIELD_ID}
              class="sd-input"
              type="text"
              maxLength={60}
              autocomplete="off"
              value={title}
              onInput={(e) => {
                setTitle(e.currentTarget.value);
              }}
              onFocus={() => {
                setSimInputFocus(TITLE_FIELD_ID, true);
              }}
              onBlur={() => {
                setSimInputFocus(TITLE_FIELD_ID, false);
              }}
            />
            <button type="submit" class="sd-btn sd-btn--primary">
              <ActionIcon kind="save" />
              Save
            </button>
            <button
              type="button"
              class="sd-btn sd-btn--secondary"
              onClick={() => {
                setTitle(null);
              }}
            >
              <ActionIcon kind="close" />
              Cancel
            </button>
          </div>
        </form>
      )}
    </section>
  );
}
