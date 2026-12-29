// Past this many differing lines the exact answer costs more than it tells.
const MAX_EDITS = 1000;

/** Indexes of the lines in `after` that `before` lacks, as in a git diff. */
export function changedLines(before: string[], after: string[]): Set<number> {
  let head = 0;
  const shared = Math.min(before.length, after.length);
  while (head < shared && before[head] === after[head]) head++;
  let tail = 0;
  while (
    tail < shared - head &&
    before[before.length - 1 - tail] === after[after.length - 1 - tail]
  ) {
    tail++;
  }
  const a = before.slice(head, before.length - tail);
  const b = after.slice(head, after.length - tail);
  const added = [...insertions(a, b)].map(i => i + head).sort((x, y) => x - y);
  return slideDown(added, after);
}

/** Myers' greedy diff, walked back to collect the inserted lines. */
function insertions(a: string[], b: string[]): Set<number> {
  const result = new Set<number>();
  if (a.length === 0) return new Set(b.keys());
  if (b.length === 0) return result;

  const max = Math.min(a.length + b.length, MAX_EDITS);
  const offset = max + 1;
  const reach = new Int32Array(2 * max + 3);
  const trace: Int32Array[] = [];
  const goesDown = (v: Int32Array, d: number, k: number, at: number) =>
    k === -d || (k !== d && v[at + k - 1] < v[at + k + 1]);

  for (let d = 0; d <= max; d++) {
    // Only diagonals -d-1..d+1 matter at this step.
    trace.push(reach.slice(offset - d - 1, offset + d + 2));
    for (let k = -d; k <= d; k += 2) {
      let x = goesDown(reach, d, k, offset) ? reach[offset + k + 1] : reach[offset + k - 1] + 1;
      let y = x - k;
      while (x < a.length && y < b.length && a[x] === b[y]) {
        x++;
        y++;
      }
      reach[offset + k] = x;
      if (x < a.length || y < b.length) continue;

      let diagonal = k;
      for (let step = d; step > 0; step--) {
        const v = trace[step];
        const at = step + 1;
        if (goesDown(v, step, diagonal, at)) {
          diagonal++;
          result.add(v[at + diagonal] - diagonal);
        } else {
          diagonal--;
        }
      }
      return result;
    }
  }

  const known = new Set(a);
  b.forEach((line, i) => {
    if (!known.has(line)) result.add(i);
  });
  return result;
}

/** A block inserted between equal lines has several right answers; git picks the lowest. */
function slideDown(added: number[], lines: string[]): Set<number> {
  const result = new Set(added);
  for (let i = added.length - 1; i >= 0; i--) {
    let end = added[i];
    while (i > 0 && added[i - 1] === added[i] - 1) i--;
    let start = added[i];
    while (end + 1 < lines.length && !result.has(end + 1) && lines[start] === lines[end + 1]) {
      result.delete(start++);
      result.add(++end);
    }
  }
  return result;
}
