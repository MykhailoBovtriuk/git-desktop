import type { DiffHunk, DiffLine, FileDiff } from '../../types';

/** Unchanged lines a diff leaves out, numbered as in the new version of the file. */
export interface DiffGap {
  id: string;
  start: number;
  count: number;
}

/** An added or deleted file is one hunk with every line in it. */
export const mayHaveGaps = (diff: FileDiff) =>
  diff.hunks.length > 0 && diff.status !== 'A' && diff.status !== 'D';

/** Every line of the new version, or null when `whole` is not the same change as `diff`. */
export function newVersionLines(diff: FileDiff, whole: FileDiff[]): DiffLine[] | null {
  const match = whole.find(f => f.path === diff.path);
  // The file may have changed between the two reads.
  if (!match || match.additions !== diff.additions || match.deletions !== diff.deletions) {
    return null;
  }
  return match.hunks.flatMap(h => h.lines.filter(l => l.type !== 'remove'));
}

/**
 * Item i is the gap above hunk i, the last item the one below them all; null where nothing is hidden.
 * The last one stays null until `totalLines` is known.
 */
export function findGaps(hunks: DiffHunk[], totalLines: number | null): (DiffGap | null)[] {
  const gap = (start: number, end: number): DiffGap | null =>
    end > start ? { id: `${start}-${end}`, start, count: end - start } : null;
  let next = 1;
  const gaps = hunks.map(h => {
    // With no new lines in the hunk, git gives the line before it.
    const first = h.newCount === 0 ? h.newStart + 1 : h.newStart;
    const above = gap(next, first);
    next = first + h.newCount;
    return above;
  });
  return [...gaps, totalLines === null ? null : gap(next, totalLines + 1)];
}
