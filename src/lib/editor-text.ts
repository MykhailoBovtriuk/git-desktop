const BOM = '\uFEFF';

/** A textarea turns every line ending into \n and shows a BOM as a stray character. */
export function toEditorText(content: string): string {
  return content.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
}

/**
 * Puts the BOM and line endings of `base` back on edited text. Lines that were
 * not touched keep their own ending, so a mixed file does not become one big diff.
 */
export function fromEditorText(text: string, base: string): string {
  const bom = base.startsWith(BOM) ? BOM : '';
  if (!base.includes('\r')) return bom + text;

  const old = toEditorText(base).split('\n');
  const endings = base.match(/\r\n|\r|\n/g) ?? [];
  const count = (ending: string) => endings.filter(e => e === ending).length;
  const usual = ['\r\n', '\n', '\r'].reduce((a, b) => (count(b) > count(a) ? b : a));

  const lines = text.split('\n');
  const shared = Math.min(old.length, lines.length);
  let head = 0;
  while (head < shared && old[head] === lines[head]) head++;
  let tail = 0;
  while (tail < shared - head && old[old.length - 1 - tail] === lines[lines.length - 1 - tail]) {
    tail++;
  }

  const ending = (i: number) => {
    if (i < head) return endings[i] ?? usual;
    if (i >= lines.length - tail) return endings[i - lines.length + old.length] ?? usual;
    return usual;
  };
  return bom + lines.map((line, i) => (i < lines.length - 1 ? line + ending(i) : line)).join('');
}
