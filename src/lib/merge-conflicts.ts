export type Side = 'ours' | 'theirs';
/** A whole-block choice; any other result is a list of picked lines or typed text. */
export type Preset = 'ours' | 'theirs' | 'both' | 'bothTheirsFirst';
export type LineState = 'open' | 'taken' | 'dropped';
export interface LinePick {
  side: Side;
  line: number;
}

/** A "both" or "use this" press: it hides the per-side buttons until it is undone. */
export interface Choice {
  preset: Preset;
  scope: 'block' | 'file';
  before: ConflictSegment;
}

export type Segment =
  | { type: 'common'; lines: string[] }
  | {
      type: 'conflict';
      ours: string[];
      theirs: string[];
      /** Lines taken into the result, in the order they were taken. */
      picks: LinePick[];
      /** Lines the user decided to leave out; a line in neither list is still open. */
      dropped: LinePick[];
      /** The result as the user typed it; hides picks and dropped while set. */
      custom: string[] | null;
      choice: Choice | null;
      startMarker: string;
      midMarker: string;
      endMarker: string;
      baseMarker?: string;
      base?: string[];
    };

const START = /^<{7}( .*)?\r?$/;
const BASE = /^\|{7}( .*)?\r?$/;
const MID = /^={7}\r?$/;
const END = /^>{7}( .*)?\r?$/;

export type ConflictSegment = Extract<Segment, { type: 'conflict' }>;

/** For showing: a CRLF file's lines keep their \r. */
export const displayLine = (line: string) => line.replace(/\r$/, '');

const sideLines = (s: ConflictSegment, side: Side): LinePick[] =>
  s[side].map((_, line) => ({ side, line }));

const has = (list: LinePick[], side: Side, line: number) =>
  list.some(p => p.side === side && p.line === line);

export function lineState(s: ConflictSegment, side: Side, line: number): LineState {
  if (has(s.picks, side, line)) return 'taken';
  return has(s.dropped, side, line) ? 'dropped' : 'open';
}

/** Open while any line is; mixed when every line is decided but not alike; null with no lines. */
export function sideState(s: ConflictSegment, side: Side): LineState | 'mixed' | null {
  const states = new Set(s[side].map((_, i) => lineState(s, side, i)));
  if (states.has('open')) return 'open';
  if (states.size > 1) return 'mixed';
  return [...states][0] ?? null;
}

export const isResolved = (s: ConflictSegment) =>
  s.custom !== null || (sideState(s, 'ours') !== 'open' && sideState(s, 'theirs') !== 'open');

/** What the result holds so far; it is final once the block is resolved. */
export function blockResult(s: ConflictSegment): string[] {
  return s.custom ?? s.picks.map(p => s[p.side][p.line]);
}

function presetPicks(s: ConflictSegment, preset: Preset): LinePick[] {
  switch (preset) {
    case 'ours':
    case 'theirs':
      return sideLines(s, preset);
    case 'both':
      return [...sideLines(s, 'ours'), ...sideLines(s, 'theirs')];
    case 'bothTheirsFirst':
      return [...sideLines(s, 'theirs'), ...sideLines(s, 'ours')];
  }
}

export type InsertTarget = Side | 'both';
export interface InsertPoint {
  side: Side;
  /** Index in picks the new lines would go before; picks.length means the end. */
  at: number;
}

/** Where taking the target would put its missing lines among those already taken. */
export function insertPoints(s: ConflictSegment, target: InsertTarget): InsertPoint[] {
  if (target !== 'both') return [{ side: target, at: s.picks.length }];
  const points: InsertPoint[] = [];
  let at = s.picks.length;
  for (const { side, line } of presetPicks(s, 'both').reverse()) {
    const taken = s.picks.findIndex(p => p.side === side && p.line === line);
    if (taken >= 0) at = taken;
    else if (!points.some(p => p.side === side && p.at === at)) points.unshift({ side, at });
  }
  return points;
}

/** Null resets the block to unresolved. */
export function withPreset(s: ConflictSegment, preset: Preset | null): ConflictSegment {
  const picks = preset ? presetPicks(s, preset) : [];
  const rest = [...sideLines(s, 'ours'), ...sideLines(s, 'theirs')].filter(
    p => !has(picks, p.side, p.line),
  );
  return { ...s, picks, dropped: preset ? rest : [], custom: null };
}

export const choosePreset = (
  s: ConflictSegment,
  preset: Preset,
  scope: Choice['scope'],
): ConflictSegment => ({ ...withPreset(s, preset), choice: { preset, scope, before: s } });

export const undoChoice = (s: ConflictSegment) => s.choice?.before ?? s;

export const resetBlock = (s: ConflictSegment): ConflictSegment => ({
  ...withPreset(s, null),
  choice: null,
});

/** The whole-file choice, for as long as at least one block still follows it. */
export function fileChoice(segs: Segment[]): Preset | null {
  for (const s of segs) {
    if (s.type === 'conflict' && s.choice?.scope === 'file') return s.choice.preset;
  }
  return null;
}

/** Blocks taken out of the whole-file choice since then keep what was decided in them. */
export const undoFileChoice = (s: ConflictSegment) =>
  s.choice?.scope === 'file' ? s.choice.before : s;

export const sidesLocked = (s: ConflictSegment) => s.custom !== null || s.choice !== null;

const samePicks = (a: LinePick[], b: LinePick[]) =>
  a.length === b.length && a.every((p, i) => p.side === b[i].side && p.line === b[i].line);

/** The whole-block choice the picks amount to, if any; a single side wins over both. */
export function presetOf(s: ConflictSegment): Preset | null {
  if (s.custom !== null || !isResolved(s)) return null;
  const presets: Preset[] = ['ours', 'theirs', 'both', 'bothTheirsFirst'];
  return presets.find(p => samePicks(s.picks, presetPicks(s, p))) ?? null;
}

export const keepsBothUntouched = (s: ConflictSegment) => {
  const preset = presetOf(s);
  return preset === 'both' || preset === 'bothTheirsFirst';
};

function withLines(s: ConflictSegment, lines: LinePick[], state: LineState): ConflictSegment {
  const others = (list: LinePick[]) => list.filter(p => !has(lines, p.side, p.line));
  return {
    ...s,
    picks: state === 'taken' ? [...others(s.picks), ...lines] : others(s.picks),
    dropped: state === 'dropped' ? [...others(s.dropped), ...lines] : others(s.dropped),
    custom: null,
  };
}

export const withLine = (s: ConflictSegment, side: Side, line: number, state: LineState) =>
  withLines(s, [{ side, line }], state);

/** Taking or dropping a side leaves the lines already decided one by one as they are. */
export function withSide(s: ConflictSegment, side: Side, state: LineState): ConflictSegment {
  const lines = sideLines(s, side);
  return withLines(
    s,
    state === 'open' ? lines : lines.filter(p => lineState(s, side, p.line) === 'open'),
    state,
  );
}

// The textarea drops a CRLF file's \r; it goes back on so the file keeps its endings.
export function withCustomText(s: ConflictSegment, text: string | null): ConflictSegment {
  if (text === null) return { ...s, custom: null };
  const crlf = [...s.ours, ...s.theirs].some(l => l.endsWith('\r'));
  const lines = text === '' ? [] : text.split('\n').map(l => (crlf ? `${l}\r` : l));
  return { ...s, custom: lines };
}

function tryParseBlock(
  lines: string[],
  start: number,
): { segment: ConflictSegment; next: number } | null {
  let i = start + 1;
  const ours: string[] = [];
  while (i < lines.length && !MID.test(lines[i]) && !BASE.test(lines[i])) {
    if (START.test(lines[i])) return null;
    ours.push(lines[i]);
    i++;
  }
  if (i >= lines.length) return null;

  let baseMarker: string | undefined;
  const base: string[] = [];
  if (BASE.test(lines[i])) {
    baseMarker = lines[i];
    i++;
    while (i < lines.length && !MID.test(lines[i])) {
      if (START.test(lines[i])) return null;
      base.push(lines[i]);
      i++;
    }
    if (i >= lines.length) return null;
  }

  const midMarker = lines[i];
  i++;
  const theirs: string[] = [];
  while (i < lines.length && !END.test(lines[i])) {
    if (START.test(lines[i]) || MID.test(lines[i])) return null;
    theirs.push(lines[i]);
    i++;
  }
  if (i >= lines.length) return null;

  const segment: ConflictSegment = {
    type: 'conflict',
    ours,
    theirs,
    picks: [],
    dropped: [],
    custom: null,
    choice: null,
    startMarker: lines[start],
    midMarker,
    endMarker: lines[i],
  };
  if (baseMarker !== undefined) {
    segment.baseMarker = baseMarker;
    segment.base = base;
  }
  return { segment, next: i + 1 };
}

export function parseConflicts(content: string): Segment[] {
  const lines = content.split('\n');
  const segs: Segment[] = [];
  let common: string[] = [];
  const flush = () => {
    if (common.length) {
      segs.push({ type: 'common', lines: common });
      common = [];
    }
  };

  let i = 0;
  while (i < lines.length) {
    const block = START.test(lines[i]) ? tryParseBlock(lines, i) : null;
    if (block) {
      flush();
      segs.push(block.segment);
      i = block.next;
    } else {
      common.push(lines[i]);
      i++;
    }
  }
  flush();
  return segs;
}

export function rebuild(segs: Segment[]): string {
  const out: string[] = [];
  for (const s of segs) {
    if (s.type === 'common') {
      out.push(...s.lines);
    } else if (isResolved(s)) {
      out.push(...blockResult(s));
    } else {
      out.push(s.startMarker, ...s.ours);
      if (s.baseMarker !== undefined) out.push(s.baseMarker, ...(s.base ?? []));
      out.push(s.midMarker, ...s.theirs, s.endMarker);
    }
  }
  return out.join('\n');
}
