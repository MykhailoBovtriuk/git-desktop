import { describe, expect, it } from 'vitest';
import { fromEditorText, toEditorText } from '../../src/lib/editor-text';

const edit = (base: string, change: (text: string) => string) =>
  fromEditorText(change(toEditorText(base)), base);

describe('editor text', () => {
  it.each(['a\nb\n', 'a\r\nb\r\n', '\uFEFFa\r\nb', 'a\r\nb\nc\rd', '', '\r\n', 'a\n\n'])(
    'gives %j back unchanged',
    base => expect(edit(base, t => t)).toBe(base),
  );

  it('uses the CRLF of the file for new lines', () => {
    expect(edit('a\r\nb\r\n', t => t.replace('b', 'x\ny'))).toBe('a\r\nx\r\ny\r\n');
  });

  it('leaves the endings of untouched lines alone in a mixed file', () => {
    expect(edit('a\nb\r\nc\r\nd\n', t => t.replace('b', 'B'))).toBe('a\nB\r\nc\r\nd\n');
    expect(edit('a\r\nb\r\nc\nd\n', t => t.replace('b\n', ''))).toBe('a\r\nc\nd\n');
  });

  it('handles emptying the file and repeated lines', () => {
    expect(edit('a\r\nb\r\n', () => '')).toBe('');
    expect(edit('a\r\na\r\na\r\n', t => t + 'a\n')).toBe('a\r\na\r\na\r\na\r\n');
  });
});
