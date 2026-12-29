import { describe, expect, it } from 'vitest';
import { findGaps, mayHaveGaps, newVersionLines } from '../../../src/components/diff/diff-gaps';
import { parseDiff } from '../../../src/components/diff/parse-diff';
import type { DiffHunk } from '../../../src/types';

const hunk = (newStart: number, newCount: number): DiffHunk => ({
  oldStart: newStart,
  oldCount: newCount,
  newStart,
  newCount,
  lines: [],
});

describe('findGaps', () => {
  it('finds the gaps before, between and after the hunks', () => {
    expect(findGaps([hunk(7, 7), hunk(197, 7)], 300)).toEqual([
      { id: '1-7', start: 1, count: 6 },
      { id: '14-197', start: 14, count: 183 },
      { id: '204-301', start: 204, count: 97 },
    ]);
  });

  it('finds none where the hunks reach the file edges or touch', () => {
    expect(findGaps([hunk(1, 5), hunk(6, 5)], 10)).toEqual([null, null, null]);
  });

  it('leaves the last gap out until the file length is known', () => {
    expect(findGaps([hunk(1, 5)], null)).toEqual([null, null]);
  });

  it('counts a hunk with no new lines as sitting after the line it names', () => {
    expect(findGaps([hunk(4, 0)], 6)).toEqual([
      { id: '1-5', start: 1, count: 4 },
      { id: '5-7', start: 5, count: 2 },
    ]);
  });
});

const raw = (body: string) => `diff --git a/a.txt b/a.txt\n--- a/a.txt\n+++ b/a.txt\n${body}`;

describe('newVersionLines', () => {
  const [diff] = parseDiff(raw('@@ -2,1 +2,2 @@\n-b\n+B\n+B2\n'));

  it('returns every line of the new version with both numbers', () => {
    const whole = parseDiff(raw('@@ -1,3 +1,4 @@\n a\n-b\n+B\n+B2\n c\n'));
    const lines = newVersionLines(diff, whole)!;
    expect(lines.map(l => l.content)).toEqual(['a', 'B', 'B2', 'c']);
    expect(lines[3]).toMatchObject({ type: 'context', oldLineNumber: 3, newLineNumber: 4 });
  });

  it('refuses a whole diff that holds another change or is missing', () => {
    expect(newVersionLines(diff, parseDiff(raw('@@ -1,1 +1,2 @@\n a\n+x\n')))).toBeNull();
    expect(newVersionLines(diff, [])).toBeNull();
  });
});

describe('mayHaveGaps', () => {
  const [modified] = parseDiff(raw('@@ -2,1 +2,1 @@\n-b\n+B\n'));

  it('is false for added, deleted and hunkless files', () => {
    expect(mayHaveGaps(modified)).toBe(true);
    expect(mayHaveGaps({ ...modified, status: 'R' })).toBe(true);
    expect(mayHaveGaps({ ...modified, status: 'A' })).toBe(false);
    expect(mayHaveGaps({ ...modified, status: 'D' })).toBe(false);
    expect(mayHaveGaps({ ...modified, hunks: [] })).toBe(false);
  });
});
