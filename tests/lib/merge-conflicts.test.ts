import { describe, it, expect } from 'vitest';
import {
  blockResult,
  parseConflicts,
  rebuild,
  dropSide,
  presetOf,
  toggleLine,
  withCustomText,
  withPreset,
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
      picks: null,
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

  it('takes picked lines from both sides in the order they were clicked', () => {
    let s = block(['a1', 'a2'], ['b1', 'b2']);
    s = toggleLine(s, 'theirs', 0);
    s = toggleLine(s, 'ours', 1);
    s = toggleLine(s, 'theirs', 1);
    expect(blockResult(s)).toEqual(['b1', 'a2', 'b2']);
  });

  it('a second click takes the line out again', () => {
    let s = block(['a1'], ['b1']);
    s = toggleLine(s, 'ours', 0);
    s = toggleLine(s, 'theirs', 0);
    s = toggleLine(s, 'ours', 0);
    expect(blockResult(s)).toEqual(['b1']);
  });

  it('starts from the side already chosen when a line is clicked', () => {
    const s = toggleLine(withPreset(block(['a1', 'a2'], ['b1']), 'ours'), 'ours', 0);
    expect(blockResult(s)).toEqual(['a2']);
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

  it('dropping a side keeps the picked lines of the other side', () => {
    let s = block(['a1', 'a2'], ['b1', 'b2']);
    s = toggleLine(toggleLine(s, 'ours', 0), 'theirs', 1);
    expect(blockResult(dropSide(s, 'ours'))).toEqual(['b2']);
  });

  it('dropping a side of a typed block replaces the text with the other side', () => {
    const s = withCustomText(block(['a'], ['b']), 'typed');
    expect(blockResult(dropSide(s, 'ours'))).toEqual(['b']);
  });

  it('dropping a side of an unresolved block leaves the other side', () => {
    expect(blockResult(dropSide(block(['a'], ['b']), 'theirs'))).toEqual(['a']);
  });

  it('dropping both sides leaves the block empty', () => {
    const s = dropSide(dropSide(withPreset(block(['a'], ['b']), 'both'), 'ours'), 'theirs');
    expect(blockResult(s)).toEqual([]);
  });

  it('names the whole-block choice the picks amount to', () => {
    const s = block(['a'], ['b']);
    expect(presetOf(withPreset(s, 'bothTheirsFirst'))).toBe('bothTheirsFirst');
    expect(presetOf(toggleLine(withPreset(s, 'both'), 'theirs', 0))).toBe('ours');
    expect(presetOf(toggleLine(s, 'theirs', 0))).toBe('theirs');
    expect(presetOf(s)).toBeNull();
  });

  it('an emptied text removes the block entirely', () => {
    expect(blockResult(withCustomText(block(['a'], ['b']), ''))).toEqual([]);
  });
});
