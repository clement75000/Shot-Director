import type { TemplateId } from '@shot-director/take-format';
import type { JSX } from 'preact';
import type { Group } from '../model/library.ts';

/** The icon of each kind of move, plus Sequence. */
export type TemplateIconKind = TemplateId | 'sequence';

const SIZE = 20;

/** The strokes of an icon, on a 20 × 20 grid. Only lines, circles, polylines and rects (Coherent GT). */
function strokes(kind: TemplateIconKind): JSX.Element {
  switch (kind) {
    case 'orbit':
      return (
        <>
          <circle cx={10} cy={10} r={7} />
          <circle class="sd-ti-fill" cx={10} cy={10} r={1.6} />
          <polyline points="14.5,1.8 17,4.6 13.4,5.6" />
        </>
      );
    case 'flyby':
      return (
        <>
          <circle class="sd-ti-fill" cx={10} cy={6} r={1.8} />
          <line x1={2} y1={15} x2={18} y2={15} />
          <polyline points="15,12 18,15 15,18" />
        </>
      );
    case 'chase':
      return (
        <>
          <polyline points="4,4 10,10 4,16" />
          <polyline points="10,4 16,10 10,16" />
        </>
      );
    case 'reveal':
      return (
        <>
          <polyline points="2,10 6,5.5 10,4 14,5.5 18,10 14,14.5 10,16 6,14.5 2,10" />
          <circle cx={10} cy={10} r={2.6} />
        </>
      );
    case 'roadside':
      return (
        <>
          <line x1={2} y1={9} x2={18} y2={9} />
          <line x1={2} y1={17} x2={18} y2={17} />
          <line x1={4} y1={13} x2={7} y2={13} />
          <line x1={10} y1={13} x2={13} y2={13} />
          <circle class="sd-ti-fill" cx={10} cy={4} r={1.8} />
        </>
      );
    case 'walkAround':
      return (
        <>
          <circle cx={10} cy={4} r={2} />
          <line x1={10} y1={7} x2={10} y2={13} />
          <line x1={6} y1={10} x2={14} y2={10} />
          <line x1={10} y1={13} x2={7} y2={18} />
          <line x1={10} y1={13} x2={13} y2={18} />
        </>
      );
    case 'engine':
      return (
        <>
          <circle cx={10} cy={10} r={7.5} />
          <circle cx={10} cy={10} r={2} />
          <line x1={10} y1={8} x2={10} y2={2.5} />
          <line x1={11.7} y1={11} x2={16.5} y2={13.8} />
          <line x1={8.3} y1={11} x2={3.5} y2={13.8} />
        </>
      );
    case 'gear':
      return (
        <>
          <line x1={10} y1={2} x2={10} y2={13.5} />
          <line x1={10} y1={8} x2={15} y2={2} />
          <circle cx={6} cy={14.5} r={3} />
          <circle cx={14} cy={14.5} r={3} />
          <line x1={6} y1={14.5} x2={14} y2={14.5} />
        </>
      );
    case 'fixedCuts':
      return (
        <>
          <rect x={2} y={5} width={6.5} height={10} rx={1} />
          <rect x={11.5} y={5} width={6.5} height={10} rx={1} />
        </>
      );
    case 'sequence':
      return (
        <>
          <circle class="sd-ti-fill" cx={4} cy={5} r={1.4} />
          <circle class="sd-ti-fill" cx={4} cy={10} r={1.4} />
          <circle class="sd-ti-fill" cx={4} cy={15} r={1.4} />
          <line x1={8} y1={5} x2={17} y2={5} />
          <line x1={8} y1={10} x2={17} y2={10} />
          <line x1={8} y1={15} x2={17} y2={15} />
        </>
      );
  }
}

/** A small pictogram for a template button. Decorative: the button's text names it. */
export function TemplateIcon({ kind }: { readonly kind: TemplateIconKind }) {
  return (
    <svg
      class="sd-template-icon"
      width={SIZE}
      height={SIZE}
      viewBox={`0 0 ${String(SIZE)} ${String(SIZE)}`}
      fill="none"
      aria-hidden="true"
    >
      {strokes(kind)}
    </svg>
  );
}

/**
 * The mark of the cut time: on the Cut setting and on every take it lengthens or shortens (one
 * that holds its shots), so the two read as linked. Decorative: the text around it names it.
 */
export function CutMark() {
  return (
    <svg
      class="sd-cut-mark"
      width={14}
      height={14}
      viewBox="0 0 20 20"
      fill="none"
      aria-hidden="true"
    >
      {strokes('fixedCuts')}
    </svg>
  );
}

/** The strokes of a library group's icon, on the same 20 × 20 grid. */
function groupStrokes(group: Group): JSX.Element {
  switch (group) {
    case 'ground':
      return (
        <>
          <polyline points="2,11 3,6.5 5,10 16,10 18,11.5 16,13 4,13 2,11" />
          <line x1={9} y1={11.5} x2={12} y2={11.5} />
          <circle class="sd-ti-fill" cx={6} cy={15} r={1.3} />
          <circle class="sd-ti-fill" cx={14} cy={15} r={1.3} />
          <line x1={1} y1={18} x2={19} y2={18} />
        </>
      );
    case 'air':
      return (
        <>
          <polyline points="2.5,13 2.5,8.5 5,11.5 14.5,6.5 17.5,6 16.5,8.5 5.5,14.5 2.5,13" />
          <line x1={9} y1={10.5} x2={12} y2={13} />
          <line x1={2} y1={18} x2={6} y2={18} />
          <line x1={9} y1={18} x2={13} y2={18} />
        </>
      );
    case 'anywhere':
      return (
        <>
          <circle cx={10} cy={10} r={7.5} />
          <line x1={2.5} y1={10} x2={17.5} y2={10} />
          <line x1={10} y1={2.5} x2={10} y2={17.5} />
          <polyline points="10,2.5 7,6 6.2,10 7,14 10,17.5" />
          <polyline points="10,2.5 13,6 13.8,10 13,14 10,17.5" />
        </>
      );
  }
}

/** The icon of a library group ("On the ground"…). Decorative: the heading names it. */
export function GroupIcon({ group }: { readonly group: Group }) {
  return (
    <svg
      class="sd-group-icon"
      width={16}
      height={16}
      viewBox="0 0 20 20"
      fill="none"
      aria-hidden="true"
    >
      {groupStrokes(group)}
    </svg>
  );
}

/** Buttons with an icon before the label: the library's, Measure's, Import & share's. */
export type ActionIconKind =
  | 'shape'
  | 'import'
  | 'settings'
  | 'show'
  | 'hide'
  | 'save'
  | 'forget'
  | 'inbox'
  | 'pack'
  | 'pickAll'
  | 'pickNone'
  | 'copy'
  | 'close'
  | 'eye'
  | 'tag'
  | 'scan'
  | 'stop'
  | 'keep'
  | 'skip'
  | 'play'
  | 'add'
  | 'up'
  | 'down'
  | 'share'
  | 'measure'
  | 'refresh'
  | 'reset'
  | 'edit'
  | 'minus'
  | 'runway'
  | 'director';

function actionStrokes(kind: ActionIconKind): JSX.Element {
  switch (kind) {
    case 'shape':
      // A camera path: a curve from a start to an end.
      return (
        <>
          <polyline points="4,15 5.5,10.5 8.5,7 12.5,5.5 16,5.5" />
          <circle cx={4} cy={15} r={2} />
          <circle class="sd-ti-fill" cx={16} cy={5.5} r={2} />
        </>
      );
    case 'import':
      // An arrow down into a tray.
      return (
        <>
          <line x1={10} y1={2.5} x2={10} y2={12} />
          <polyline points="6,8.5 10,12.5 14,8.5" />
          <polyline points="3,12 3,17 17,17 17,12" />
        </>
      );
    case 'settings':
      // Three sliders.
      return (
        <>
          <line x1={3} y1={5} x2={17} y2={5} />
          <line x1={3} y1={10} x2={17} y2={10} />
          <line x1={3} y1={15} x2={17} y2={15} />
          <circle class="sd-ti-knob" cx={7} cy={5} r={2} />
          <circle class="sd-ti-knob" cx={13} cy={10} r={2} />
          <circle class="sd-ti-knob" cx={9} cy={15} r={2} />
        </>
      );
    case 'show':
      // The camera, as on Add a view.
      return sectionStrokes('view');
    case 'hide':
      // The camera, struck through.
      return (
        <>
          {sectionStrokes('view')}
          <line x1={2.5} y1={2.5} x2={17.5} y2={17.5} />
        </>
      );
    case 'save':
      // A floppy disk.
      return (
        <>
          <polyline points="3,3 14,3 17,6 17,17 3,17 3,3" />
          <polyline points="6.5,3 6.5,7 12.5,7 12.5,3" />
          <rect x={6} y={11} width={8} height={6} />
        </>
      );
    case 'inbox':
      // The work folder's Inbox.
      return sectionStrokes('folder');
    case 'pack':
      // A box, several takes in one.
      return (
        <>
          <rect x={2.5} y={7} width={15} height={10} rx={1} />
          <polyline points="2.5,7 4.5,3 15.5,3 17.5,7" />
          <line x1={8} y1={10.5} x2={12} y2={10.5} />
        </>
      );
    case 'pickAll':
      // A ticked box.
      return (
        <>
          <rect x={3} y={3} width={14} height={14} rx={2} />
          <polyline points="6.5,10 9,12.5 13.5,7.5" />
        </>
      );
    case 'pickNone':
      // An empty box.
      return <rect x={3} y={3} width={14} height={14} rx={2} />;
    case 'copy':
      // Two sheets.
      return (
        <>
          <rect x={7} y={7} width={10} height={10} rx={1.5} />
          <polyline points="13,4.5 13,3 3,3 3,13 4.5,13" />
        </>
      );
    case 'close':
      return (
        <>
          <line x1={5} y1={5} x2={15} y2={15} />
          <line x1={15} y1={5} x2={5} y2={15} />
        </>
      );
    case 'eye':
      // Show this view: the eye, as on Reveal.
      return strokes('reveal');
    case 'tag':
      // Name a view: a label.
      return (
        <>
          <polyline points="3,3 10.5,3 17.5,10 10,17.5 3,10.5 3,3" />
          <circle class="sd-ti-fill" cx={7} cy={7} r={1.4} />
        </>
      );
    case 'scan':
      // A frame's corners, swept by a line.
      return (
        <>
          <polyline points="3,7 3,3 7,3" />
          <polyline points="13,3 17,3 17,7" />
          <polyline points="17,13 17,17 13,17" />
          <polyline points="7,17 3,17 3,13" />
          <line x1={6} y1={10} x2={14} y2={10} />
        </>
      );
    case 'stop':
      return <rect class="sd-ti-fill" x={5} y={5} width={10} height={10} rx={1.5} />;
    case 'keep':
      return sectionStrokes('finish');
    case 'skip':
      // On to the next.
      return (
        <>
          <polyline points="4,5 9,10 4,15" />
          <polyline points="10,5 15,10 10,15" />
        </>
      );
    case 'play':
      return <polyline class="sd-ti-fill" points="5,3 16.5,10 5,17 5,3" />;
    case 'add':
      return (
        <>
          <line x1={10} y1={4} x2={10} y2={16} />
          <line x1={4} y1={10} x2={16} y2={10} />
        </>
      );
    case 'up':
      return <polyline points="4.5,13 10,7.5 15.5,13" />;
    case 'down':
      return <polyline points="4.5,7.5 10,13 15.5,7.5" />;
    case 'share':
      // The share sign, as on the Views page's Share card.
      return sectionStrokes('share');
    case 'measure':
      // The ruler, as on the Measured aircraft card.
      return sectionStrokes('measured');
    case 'refresh':
      // A turning arrow.
      return (
        <>
          <polyline points="15,5.8 16.5,10.2 14.8,14.4 10.6,16.5 6.2,15.3 3.7,11.4 4.3,6.9 7.8,3.9" />
          <polyline points="15.5,1.8 15,5.8 11,5.3" />
        </>
      );
    case 'reset':
      // An arrow turning back.
      return (
        <>
          <polyline points="5,5.8 3.5,10.2 5.2,14.4 9.4,16.5 13.8,15.3 16.3,11.4 15.7,6.9 12.2,3.9" />
          <polyline points="4.5,1.8 5,5.8 9,5.3" />
        </>
      );
    case 'edit':
      // A pencil, leaning up to the right.
      return (
        <>
          <polyline points="13,3.5 16.5,7 7,16.5 3,17 3.5,13 13,3.5" />
          <line x1={11} y1={5.5} x2={14.5} y2={9} />
        </>
      );
    case 'minus':
      return <line x1={4} y1={10} x2={16} y2={10} />;
    case 'runway':
      // A runway seen on approach, with its centre line.
      return (
        <>
          <line x1={8} y1={3} x2={3} y2={17} />
          <line x1={12} y1={3} x2={17} y2={17} />
          <line x1={10} y1={4} x2={10} y2={6} />
          <line x1={10} y1={9} x2={10} y2={11.5} />
          <line x1={10} y1={14.5} x2={10} y2={17} />
        </>
      );
    case 'director':
      // A clapperboard.
      return (
        <>
          <rect x={2.5} y={8.5} width={15} height={8.5} rx={1} />
          <polyline points="2.5,8.5 2,5.5 16.5,2.5 17,5.5 2.5,8.5" />
          <line x1={7} y1={4.5} x2={8.5} y2={7.2} />
          <line x1={11.5} y1={3.6} x2={13} y2={6.3} />
        </>
      );
    case 'forget':
      // A bin.
      return (
        <>
          <line x1={3} y1={5.5} x2={17} y2={5.5} />
          <polyline points="8,5.5 8,3 12,3 12,5.5" />
          <polyline points="5,5.5 6,17 14,17 15,5.5" />
        </>
      );
  }
}

/** The icon before a library button's label. Decorative: the label names the button. */
export function ActionIcon({ kind }: { readonly kind: ActionIconKind }) {
  return (
    <svg
      class="sd-action-icon"
      width={18}
      height={18}
      viewBox="0 0 20 20"
      fill="none"
      aria-hidden="true"
    >
      {actionStrokes(kind)}
    </svg>
  );
}

/** The cards of Settings, Sequence and Views. */
export type SectionIconKind =
  | 'aircraft'
  | 'measured'
  | 'hangar'
  | 'folder'
  | 'about'
  | 'steps'
  | 'view'
  | 'take'
  | 'finish'
  | 'share';

function sectionStrokes(kind: SectionIconKind): JSX.Element {
  switch (kind) {
    case 'aircraft':
      // An aircraft from above.
      return (
        <>
          <line x1={10} y1={2.5} x2={10} y2={17} />
          <polyline points="2.5,11.5 10,7.5 17.5,11.5" />
          <polyline points="7,17.5 10,15.5 13,17.5" />
        </>
      );
    case 'measured':
      // A ruler.
      return (
        <>
          <rect x={2} y={6.5} width={16} height={7} rx={1} />
          <line x1={5.5} y1={6.5} x2={5.5} y2={9.5} />
          <line x1={8.5} y1={6.5} x2={8.5} y2={8.5} />
          <line x1={11.5} y1={6.5} x2={11.5} y2={9.5} />
          <line x1={14.5} y1={6.5} x2={14.5} y2={8.5} />
        </>
      );
    case 'hangar':
      // A hangar, for the other aircraft.
      return (
        <>
          <polyline points="2,17 2,8 10,3.5 18,8 18,17" />
          <polyline points="6,17 6,11 14,11 14,17" />
          <line x1={1.5} y1={17} x2={18.5} y2={17} />
        </>
      );
    case 'folder':
      return <polyline points="2.5,16 2.5,4.5 8,4.5 10,6.5 17.5,6.5 17.5,16 2.5,16" />;
    case 'about':
      return (
        <>
          <circle cx={10} cy={10} r={7.5} />
          <line x1={10} y1={9} x2={10} y2={14} />
          <circle class="sd-ti-fill" cx={10} cy={6.3} r={1.1} />
        </>
      );
    case 'steps':
      // The steps of a sequence, in order: the same list as Sequence… in Shape.
      return strokes('sequence');
    case 'view':
      // A camera.
      return (
        <>
          <rect x={2} y={6} width={16} height={11} rx={2} />
          <polyline points="7,6 8,3.5 12,3.5 13,6" />
          <circle cx={10} cy={11.5} r={3} />
        </>
      );
    case 'take':
      // Play.
      return <polyline points="6,3.5 16,10 6,16.5 6,3.5" />;
    case 'finish':
      return <polyline points="3.5,10.5 8,15 16.5,5" />;
    case 'share':
      return (
        <>
          <circle cx={5} cy={10} r={2.2} />
          <circle cx={15} cy={4.5} r={2.2} />
          <circle cx={15} cy={15.5} r={2.2} />
          <line x1={7} y1={9} x2={13} y2={5.6} />
          <line x1={7} y1={11} x2={13} y2={14.4} />
        </>
      );
  }
}

/** The icon before a card's title. Decorative: the title names the card. */
export function SectionIcon({ kind }: { readonly kind: SectionIconKind }) {
  return (
    <svg
      class="sd-card-icon"
      width={18}
      height={18}
      viewBox="0 0 20 20"
      fill="none"
      aria-hidden="true"
    >
      {sectionStrokes(kind)}
    </svg>
  );
}

/** What a pack lets others do with its takes. */
export type LicenceIconKind = 'credit' | 'shareAlike' | 'open' | 'reserved';

/** A person: a head over shoulders, centred on `x`. */
function person(x: number): JSX.Element {
  const shoulders = [
    [x - 5, 17],
    [x - 4, 12.5],
    [x + 4, 12.5],
    [x + 5, 17],
  ]
    .map(([px, py]) => `${String(px)},${String(py)}`)
    .join(' ');
  return (
    <>
      <circle cx={x} cy={6} r={2.6} />
      <polyline points={shoulders} />
    </>
  );
}

function licenceStrokes(kind: LicenceIconKind): JSX.Element {
  switch (kind) {
    case 'credit':
      return person(10);
    case 'shareAlike':
      // Two people: credit, and the same terms passed on.
      return (
        <>
          {person(6.5)}
          <circle cx={14.5} cy={6} r={2.2} />
          <polyline points="12.5,12.5 16.5,12.5 18,17" />
        </>
      );
    case 'open':
      // An open padlock.
      return (
        <>
          <rect x={4} y={9} width={12} height={8.5} rx={1.5} />
          <polyline points="7,9 7,5.5 9,3 11.5,3 13.5,5" />
        </>
      );
    case 'reserved':
      // A shut padlock.
      return (
        <>
          <rect x={4} y={9} width={12} height={8.5} rx={1.5} />
          <polyline points="7,9 7,5.5 9,3 11,3 13,5.5 13,9" />
        </>
      );
  }
}

/** The icon on a licence choice, coloured like a template's (muted, accent when picked). */
export function LicenceIcon({ kind }: { readonly kind: LicenceIconKind }) {
  return (
    <svg
      class="sd-template-icon"
      width={20}
      height={20}
      viewBox="0 0 20 20"
      fill="none"
      aria-hidden="true"
    >
      {licenceStrokes(kind)}
    </svg>
  );
}

/** The library's filter: the takes that fit now, or all of them. */
export type FilterIconKind = 'fits' | 'all';

/** The icon of a filter choice, muted, accent when picked. Decorative: the label names it. */
export function FilterIcon({ kind }: { readonly kind: FilterIconKind }) {
  return (
    <svg
      class="sd-seg-icon"
      width={16}
      height={16}
      viewBox="0 0 20 20"
      fill="none"
      aria-hidden="true"
    >
      {kind === 'fits' ? (
        <>
          <circle cx={10} cy={10} r={7.5} />
          <polyline points="6.5,10.2 9,12.7 13.5,7.5" />
        </>
      ) : (
        <>
          <rect x={3} y={3} width={5.5} height={5.5} rx={1} />
          <rect x={11.5} y={3} width={5.5} height={5.5} rx={1} />
          <rect x={3} y={11.5} width={5.5} height={5.5} rx={1} />
          <rect x={11.5} y={11.5} width={5.5} height={5.5} rx={1} />
        </>
      )}
    </svg>
  );
}

/** Which side of the aircraft a move keeps to: the aircraft from above, a dot on that side. */
export function SideIcon({ side }: { readonly side: 'left' | 'right' }) {
  return (
    <svg
      class="sd-seg-icon"
      width={16}
      height={16}
      viewBox="0 0 20 20"
      fill="none"
      aria-hidden="true"
    >
      <line x1={10} y1={3} x2={10} y2={17} />
      <polyline points="5,11 10,8 15,11" />
      <circle class="sd-ti-fill" cx={side === 'left' ? 2.8 : 17.2} cy={13} r={2} />
    </svg>
  );
}

/** What a step of a sequence is: a view (the camera) or a take (play). */
export function StepKindIcon({ kind }: { readonly kind: 'view' | 'take' }) {
  return (
    <svg
      class="sd-step-icon"
      width={14}
      height={14}
      viewBox="0 0 20 20"
      fill="none"
      aria-hidden="true"
    >
      {sectionStrokes(kind)}
    </svg>
  );
}

/** How a sequence goes from one camera move to the next: a cut, or a glide. */
export function BlendIcon({ kind }: { readonly kind: 'cut' | 'glide' }) {
  return (
    <svg
      class="sd-seg-icon"
      width={16}
      height={16}
      viewBox="0 0 20 20"
      fill="none"
      aria-hidden="true"
    >
      {kind === 'cut' ? strokes('fixedCuts') : actionStrokes('shape')}
    </svg>
  );
}

/** Before a field's label: what the link is. */
export type LabelIconKind = 'coffee' | 'code';

/** A small muted icon before a field's label. Decorative: the label names the field. */
export function LabelIcon({ kind }: { readonly kind: LabelIconKind }) {
  return (
    <svg
      class="sd-step-icon"
      width={14}
      height={14}
      viewBox="0 0 20 20"
      fill="none"
      aria-hidden="true"
    >
      {kind === 'coffee' ? (
        <>
          <polyline points="3,8 3,14 5.5,17 11.5,17 14,14 14,8 3,8" />
          <polyline points="14,9.5 16.5,9.5 17.5,11 16.5,12.5 14,12.5" />
          <line x1={6.5} y1={2.5} x2={6.5} y2={5} />
          <line x1={10.5} y1={2.5} x2={10.5} y2={5} />
        </>
      ) : (
        <>
          <polyline points="6.5,5 2.5,10 6.5,15" />
          <polyline points="13.5,5 17.5,10 13.5,15" />
          <line x1={11.5} y1={3.5} x2={8.5} y2={16.5} />
        </>
      )}
    </svg>
  );
}
