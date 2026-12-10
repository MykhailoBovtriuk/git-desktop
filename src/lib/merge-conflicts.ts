export type Side = 'ours' | 'theirs';
/** A whole-block choice; any other result is a list of picked lines or typed text. */
export type Preset = 'ours' | 'theirs' | 'both' | 'bothTheirsFirst';
export interface LinePick {
  side: Side;
  line: number;
}

export type Segment =
  | { type: 'common'; lines: string[] }
  | {
      type: 'conflict';
      ours: string[];
      theirs: string[];
      /** The result as lines taken from either side, in order; null while unresolved. */
      picks: LinePick[] | null;
      /** The result as the user typed it; replaces picks while set. */
      custom: string[] | null;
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

export const isResolved = (s: ConflictSegment) => s.picks !== null || s.custom !== null;

export function blockResult(s: ConflictSegment): string[] | null {
  return s.custom ?? s.picks?.map(p => s[p.side][p.line]) ?? null;
}

const sideLines = (s: ConflictSegment, side: Side): LinePick[] =>
  s[side].map((_, line) => ({ side, line }));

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

/** Null resets the block to unresolved. */
export function withPreset(s: ConflictSegment, preset: Preset | null): ConflictSegment {
  return { ...s, picks: preset && presetPicks(s, preset), custom: null };
}

const samePicks = (a: LinePick[], b: LinePick[]) =>
  a.length === b.length && a.every((p, i) => p.side === b[i].side && p.line === b[i].line);

/** The whole-block choice the picks amount to, if any; a single side wins over both. */
export function presetOf(s: ConflictSegment): Preset | null {
  if (!s.picks) return null;
  const presets: Preset[] = ['ours', 'theirs', 'both', 'bothTheirsFirst'];
  return presets.find(p => samePicks(s.picks!, presetPicks(s, p))) ?? null;
}

export const keepsBothUntouched = (s: ConflictSegment) => {
  const preset = presetOf(s);
  return preset === 'both' || preset === 'bothTheirsFirst';
};

export function isPicked(s: ConflictSegment, side: Side, line: number): boolean {
  return !!s.picks?.some(p => p.side === side && p.line === line);
}

/** Adds the line at the end of the result, or takes it out if it is there. */
export function toggleLine(s: ConflictSegment, side: Side, line: number): ConflictSegment {
  const picks = s.picks ?? [];
  const next = isPicked(s, side, line)
    ? picks.filter(p => p.side !== side || p.line !== line)
    : [...picks, { side, line }];
  return { ...s, picks: next, custom: null };
}

/** Takes every line of a side out of the result; with nothing chosen yet, the other side stays. */
export function dropSide(s: ConflictSegment, side: Side): ConflictSegment {
  const other: Side = side === 'ours' ? 'theirs' : 'ours';
  const base = s.picks ?? sideLines(s, other);
  return { ...s, picks: base.filter(p => p.side !== side), custom: null };
}

// The textarea drops a CRLF file's \r; it goes back on so the file keeps its endings.
export function withCustomText(s: ConflictSegment, text: string): ConflictSegment {
  const crlf = [...s.ours, ...s.theirs].some(l => l.endsWith('\r'));
  const lines = text === '' ? [] : text.split('\n').map(l => (crlf ? `${l}\r` : l));
  return { ...s, picks: null, custom: lines };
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
    picks: null,
    custom: null,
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
    const result = s.type === 'conflict' ? blockResult(s) : null;
    if (s.type === 'common') {
      out.push(...s.lines);
    } else if (result) {
      out.push(...result);
    } else {
      out.push(s.startMarker, ...s.ours);
      if (s.baseMarker !== undefined) out.push(s.baseMarker, ...(s.base ?? []));
      out.push(s.midMarker, ...s.theirs, s.endMarker);
    }
  }
  return out.join('\n');
}
