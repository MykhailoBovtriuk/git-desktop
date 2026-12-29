import { describe, it, expect } from 'vitest';
import {
  blockResult,
  insertPoints,
  parseConflicts,
  rebuild,
  isResolved,
  presetOf,
  sideState,
  withCustomText,
  withLine,
  withPreset,
  withSide,
  type ConflictSegment,
  type Segment,
} from '../../src/lib/merge-conflicts';

const conflictOf = (segs: Segment[]) => {
  const seg = segs.find(s => s.type === 'conflict');
  if (!seg || seg.type !== 'conflict') throw new Error('no conflict segment');
  return seg;
};

const resolve = (segs: Segment[], preset: 'ours' | 'theirs' | 'both') =>
  segs.map(s => (s.type === 'conflict' ? withPreset(s, preset) : s));

describe('parseConflicts', () => {
  it('splits common text and a conflict block', () => {
    const segs = parseConflicts(
      'before\n<<<<<<< HEAD\nmine\n=======\ntheirs\n>>>>>>> feature\nafter',
    );
    expect(segs).toHaveLength(3);
    expect(segs[0]).toMatchObject({ type: 'common', lines: ['before'] });
    expect(conflictOf(segs)).toMatchObject({
      ours: ['mine'],
      theirs: ['theirs'],
      picks: [],
      dropped: [],
      custom: null,
    });
    expect(segs[2]).toMatchObject({ type: 'common', lines: ['after'] });
  });

  it('handles an empty side (delete/modify conflict)', () => {
    const segs = parseConflicts('<<<<<<< HEAD\n=======\nkept\n>>>>>>> feature');
    expect(conflictOf(segs).ours).toEqual([]);
    expect(conflictOf(segs).theirs).toEqual(['kept']);
  });

  it('skips the diff3 base section', () => {
    const segs = parseConflicts(
      '<<<<<<< HEAD\nmine\n||||||| base\nold\n=======\ntheirs\n>>>>>>> feature',
    );
    expect(conflictOf(segs)).toMatchObject({ ours: ['mine'], theirs: ['theirs'] });
  });

  it('does not treat longer runs of marker chars as markers', () => {
    const content =
      '<<<<<<< HEAD\nmine\n========\nstill mine\n=======\ntheirs\n>>>>>>>> not-a-marker\nstill theirs\n>>>>>>> feature';
    const seg = conflictOf(parseConflicts(content));
    expect(seg.ours).toEqual(['mine', '========', 'still mine']);
    expect(seg.theirs).toEqual(['theirs', '>>>>>>>> not-a-marker', 'still theirs']);
  });

  it('requires a space or line end after <<<<<<<', () => {
    const segs = parseConflicts('<<<<<<<not-a-marker\ntext');
    expect(segs).toEqual([{ type: 'common', lines: ['<<<<<<<not-a-marker', 'text'] }]);
  });

  it('treats an unterminated conflict block as common text', () => {
    const content = 'a\n<<<<<<< HEAD\nmine\n=======\ntheirs but no end';
    const segs = parseConflicts(content);
    expect(segs.every(s => s.type === 'common')).toBe(true);
    expect(rebuild(segs)).toBe(content);
  });

  it('treats a block missing ======= as common text', () => {
    const content = '<<<<<<< HEAD\nmine\n>>>>>>> feature';
    const segs = parseConflicts(content);
    expect(segs.every(s => s.type === 'common')).toBe(true);
    expect(rebuild(segs)).toBe(content);
  });

  it('parses CRLF files', () => {
    const segs = parseConflicts(
      'before\r\n<<<<<<< HEAD\r\nmine\r\n=======\r\ntheirs\r\n>>>>>>> feature\r\nafter',
    );
    const seg = conflictOf(segs);
    expect(seg.ours).toEqual(['mine\r']);
    expect(seg.theirs).toEqual(['theirs\r']);
  });
});

describe('rebuild', () => {
  const content = 'before\n<<<<<<< HEAD\nmine\n=======\ntheirs\n>>>>>>> feature\nafter';

  it('applies ours / theirs / both choices', () => {
    const segs = parseConflicts(content);
    expect(rebuild(resolve(segs, 'ours'))).toBe('before\nmine\nafter');
    expect(rebuild(resolve(segs, 'theirs'))).toBe('before\ntheirs\nafter');
    expect(rebuild(resolve(segs, 'both'))).toBe('before\nmine\ntheirs\nafter');
  });

  it('choosing an empty side does not insert a blank line', () => {
    const segs = parseConflicts('before\n<<<<<<< HEAD\n=======\ntheirs\n>>>>>>> feature\nafter');
    expect(rebuild(resolve(segs, 'ours'))).toBe('before\nafter');
  });

  it('keeps unresolved blocks verbatim, including labels and diff3 base', () => {
    const diff3 =
      'a\n<<<<<<< ours-label\nmine\n||||||| base-label\nold\n=======\ntheirs\n>>>>>>> theirs-label\nb';
    expect(rebuild(parseConflicts(diff3))).toBe(diff3);
  });

  it('round-trips a file with a trailing newline', () => {
    const withTrailing = `${content}\n`;
    expect(rebuild(parseConflicts(withTrailing))).toBe(withTrailing);
  });
});

describe('mixing a block', () => {
  const block = (ours: string[], theirs: string[]) =>
    parseConflicts(
      ['<<<<<<< HEAD', ...ours, '=======', ...theirs, '>>>>>>> f'].join('\n'),
    )[0] as ConflictSegment;

  it('takes lines from both sides in the order they were clicked', () => {
    let s = block(['a1', 'a2'], ['b1', 'b2']);
    s = withLine(s, 'theirs', 0, 'taken');
    s = withLine(s, 'ours', 1, 'taken');
    s = withLine(s, 'theirs', 1, 'taken');
    expect(blockResult(s)).toEqual(['b1', 'a2', 'b2']);
    expect(isResolved(s)).toBe(false);
    expect(isResolved(withLine(s, 'ours', 0, 'dropped'))).toBe(true);
  });

  it('stays unresolved, markers included, until both sides are decided', () => {
    const taken = withSide(block(['a'], ['b']), 'ours', 'taken');
    expect(isResolved(taken)).toBe(false);
    expect(rebuild([taken])).toBe('<<<<<<< HEAD\na\n=======\nb\n>>>>>>> f');
    expect(rebuild([withSide(taken, 'theirs', 'dropped')])).toBe('a');
  });

  it('taking both sides keeps them in the order they were taken', () => {
    const s = withSide(withSide(block(['a'], ['b']), 'theirs', 'taken'), 'ours', 'taken');
    expect(blockResult(s)).toEqual(['b', 'a']);
    expect(presetOf(s)).toBe('bothTheirsFirst');
  });

  it.each(['taken', 'dropped'] as const)('stepping back from %s reopens only that side', state => {
    const decided = withSide(withSide(block(['a'], ['b']), 'theirs', 'taken'), 'ours', state);
    const s = withSide(decided, 'ours', 'open');
    expect(sideState(s, 'ours')).toBe('open');
    expect(sideState(s, 'theirs')).toBe('taken');
    expect(blockResult(s)).toEqual(['b']);
  });

  it('a side goes in after whatever is already taken', () => {
    const s = block(['a1', 'a2'], ['b']);
    expect(insertPoints(s, 'ours')).toEqual([{ side: 'ours', at: 0 }]);
    expect(insertPoints(withSide(s, 'theirs', 'taken'), 'ours')).toEqual([{ side: 'ours', at: 1 }]);
    expect(insertPoints(withSide(s, 'ours', 'taken'), 'theirs')).toEqual([
      { side: 'theirs', at: 2 },
    ]);
  });

  it('keeping both puts each missing part in its place, current first', () => {
    const s = block(['a1', 'a2'], ['b1', 'b2']);
    expect(insertPoints(s, 'both')).toEqual([
      { side: 'ours', at: 0 },
      { side: 'theirs', at: 0 },
    ]);
    expect(insertPoints(withSide(s, 'theirs', 'taken'), 'both')).toEqual([{ side: 'ours', at: 0 }]);
    expect(insertPoints(withLine(s, 'theirs', 1, 'taken'), 'both')).toEqual([
      { side: 'ours', at: 0 },
      { side: 'theirs', at: 0 },
    ]);
    expect(insertPoints(withPreset(s, 'both'), 'both')).toEqual([]);
  });

  it('dropping a side neither takes nor decides the other one', () => {
    const s = withSide(block(['a'], ['b']), 'ours', 'dropped');
    expect(blockResult(s)).toEqual([]);
    expect(sideState(s, 'theirs')).toBe('open');
  });

  it('deciding a side leaves lines already decided as they are', () => {
    const s = withLine(block(['a1', 'a2'], ['b']), 'ours', 0, 'dropped');
    expect(sideState(s, 'ours')).toBe('open');
    const taken = withSide(s, 'ours', 'taken');
    expect(blockResult(taken)).toEqual(['a2']);
    expect(sideState(taken, 'ours')).toBe('mixed');
  });

  it('a side without lines needs no decision', () => {
    expect(isResolved(withSide(block([], ['b']), 'theirs', 'dropped'))).toBe(true);
  });

  it('keeps both sides in either order', () => {
    const s = block(['a'], ['b']);
    expect(blockResult(withPreset(s, 'both'))).toEqual(['a', 'b']);
    expect(blockResult(withPreset(s, 'bothTheirsFirst'))).toEqual(['b', 'a']);
  });

  it('uses typed text as the result, keeping CRLF endings', () => {
    const s = withCustomText(block(['a\r'], ['b\r']), 'x\ny');
    expect(blockResult(s)).toEqual(['x\r', 'y\r']);
    expect(rebuild([{ type: 'common', lines: ['top\r'] }, s])).toBe('top\r\nx\r\ny\r');
  });

  it('discarding typed text brings the earlier choices back', () => {
    const before = withSide(block(['a'], ['b']), 'ours', 'taken');
    const typed = withCustomText(before, 'typed');
    expect(isResolved(typed)).toBe(true);
    expect(withCustomText(typed, null)).toEqual(before);
  });

  it('dropping both sides leaves the block empty', () => {
    const s = withSide(withSide(block(['a'], ['b']), 'ours', 'dropped'), 'theirs', 'dropped');
    expect(isResolved(s)).toBe(true);
    expect(blockResult(s)).toEqual([]);
  });

  it('names the whole-block choice the picks amount to', () => {
    const s = block(['a'], ['b']);
    expect(presetOf(withPreset(s, 'bothTheirsFirst'))).toBe('bothTheirsFirst');
    expect(presetOf(withLine(withPreset(s, 'both'), 'theirs', 0, 'dropped'))).toBe('ours');
    expect(presetOf(withLine(s, 'theirs', 0, 'taken'))).toBeNull();
    expect(presetOf(s)).toBeNull();
  });

  it('an emptied text removes the block entirely', () => {
    expect(blockResult(withCustomText(block(['a'], ['b']), ''))).toEqual([]);
  });
});
