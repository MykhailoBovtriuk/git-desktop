import { execFileSync } from 'child_process';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { expect, it } from 'vitest';
import { changedLines } from '../../src/lib/changed-lines';

const diff = (before: string, after: string) => [
  ...changedLines(before.split(' '), after.split(' ')),
];

it.each([
  ['a b c', 'a b c', []],
  ['a b c', 'a X c', [1]],
  ['a b c', 'a c', []],
  ['a b c', 'X a b Y c Z', [0, 3, 5]],
  ['f } g }', 'f } h } g }', [2, 3]],
])('%s -> %s', (before, after, expected) => {
  expect(diff(before, after).sort((x, y) => x - y)).toEqual(expected);
});

it('marks everything in a new file', () => {
  expect(changedLines([], ['a', 'b']).size).toBe(2);
});

it('marks as few lines as git does, and only ones that rebuild the file', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'changed-lines-'));
  let seed = 7;
  const random = (n: number) => (seed = (seed * 48271) % 2147483647) % n;
  try {
    for (let round = 0; round < 25; round++) {
      const before = Array.from({ length: 40 }, () => `l${random(12)}`);
      const after = before.flatMap(l =>
        random(6) === 0 ? [] : random(6) === 0 ? [l, `l${random(12)}`] : [l],
      );
      const files = ['a', 'b'].map(f => path.join(dir, f));
      fs.writeFileSync(files[0], before.join('\n') + '\n');
      fs.writeFileSync(files[1], after.join('\n') + '\n');
      let out = '';
      try {
        execFileSync('git', ['diff', '--no-index', '--minimal', '--numstat', ...files]);
      } catch (err) {
        out = String((err as { stdout: Buffer }).stdout);
      }
      const marked = changedLines(before, after);
      expect(marked.size).toBe(Number(out.split('\t')[0]));
      let at = 0;
      const kept = after.filter((_, i) => !marked.has(i));
      for (const line of before) if (line === kept[at]) at++;
      expect(at).toBe(kept.length);
    }
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

it('stays fast when everything differs', () => {
  const lines = (p: string) => Array.from({ length: 20_000 }, (_, i) => `${p}${i}`);
  const start = performance.now();
  expect(changedLines(lines('a'), lines('b')).size).toBe(20_000);
  expect(performance.now() - start).toBeLessThan(1000);
});
