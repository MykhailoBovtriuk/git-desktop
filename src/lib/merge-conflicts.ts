export type Choice = 'ours' | 'theirs' | 'both' | 'bothTheirsFirst' | 'lines' | 'custom' | null;
export type Side = 'ours' | 'theirs';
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
      choice: Choice;
      /** For 'lines': the picked lines, in the order they were clicked. */
      picks?: LinePick[];
      /** For 'custom': the result as the user typed it. */
      custom?: string[];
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

export function blockResult(s: ConflictSegment): string[] | null {
  switch (s.choice) {
    case 'ours':
      return s.ours;
    case 'theirs':
      return s.theirs;
    case 'both':
      return [...s.ours, ...s.theirs];
    case 'bothTheirsFirst':
      return [...s.theirs, ...s.ours];
    case 'lines':
      return (s.picks ?? []).map(p => s[p.side][p.line]);
    case 'custom':
      return s.custom ?? [];
    default:
      return null;
  }
}

const sideLines = (s: ConflictSegment, side: Side): LinePick[] =>
  s[side].map((_, line) => ({ side, line }));

/** The result's lines as picks from either side; empty for typed text. */
export function currentPicks(s: ConflictSegment): LinePick[] {
  switch (s.choice) {
    case 'lines':
      return s.picks ?? [];
    case 'ours':
    case 'theirs':
      return sideLines(s, s.choice);
    case 'both':
      return [...sideLines(s, 'ours'), ...sideLines(s, 'theirs')];
    case 'bothTheirsFirst':
      return [...sideLines(s, 'theirs'), ...sideLines(s, 'ours')];
    default:
      return [];
  }
}

/** Whether a side's line is in the block's result, for showing it picked. */
export function isPicked(s: ConflictSegment, side: Side, line: number): boolean {
  return currentPicks(s).some(p => p.side === side && p.line === line);
}

/** Adds the line at the end of the result, or takes it out if it is there. */
export function toggleLine(s: ConflictSegment, side: Side, line: number): ConflictSegment {
  const picks = currentPicks(s);
  const next = picks.some(p => p.side === side && p.line === line)
    ? picks.filter(p => p.side !== side || p.line !== line)
    : [...picks, { side, line }];
  return { ...s, choice: 'lines', picks: next, custom: undefined };
}

/** Takes every line of a side out of the result; with nothing chosen yet, the other side stays. */
export function dropSide(s: ConflictSegment, side: Side): ConflictSegment {
  const other: Side = side === 'ours' ? 'theirs' : 'ours';
  const base = s.choice === null ? sideLines(s, other) : currentPicks(s);
  return { ...s, choice: 'lines', picks: base.filter(p => p.side !== side), custom: undefined };
}

// The textarea drops a CRLF file's \r; it goes back on so the file keeps its endings.
export function withCustomText(s: ConflictSegment, text: string): ConflictSegment {
  const crlf = [...s.ours, ...s.theirs].some(l => l.endsWith('\r'));
  const lines = text === '' ? [] : text.split('\n').map(l => (crlf ? `${l}\r` : l));
  return { ...s, choice: 'custom', custom: lines, picks: undefined };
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
