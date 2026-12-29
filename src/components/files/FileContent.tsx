import { useEffect, useMemo, useRef, type KeyboardEvent } from 'react';
import { useVirtualizer } from '@tanstack/react-virtual';
import { changedLines } from '../../lib/changed-lines';
import { toEditorText } from '../../lib/editor-text';
import { useSettingsStore } from '../../stores/settings-store';
import { useDiffHighlighter } from '../diff/useDiffHighlighter';
import { cn } from '../../shared/ui';

// Tokenizing one line of a minified bundle would freeze the window.
const HIGHLIGHT_MAX_COLS = 2000;

interface FileContentProps {
  path: string;
  text: string;
  /** What the text is compared with: null for a new file, undefined while unknown. */
  before?: string | null;
  onEdit?: (text: string) => void;
}

export function FileContent({ path, text, before, onEdit }: FileContentProps) {
  const editing = !!onEdit;
  const fontSize = useSettingsStore(s => s.diffFontSize);
  // The textarea lies exactly over the highlighted lines; with wrapping, the
  // heights of lines not yet on screen are guesses and the two would drift apart.
  const wrap = useSettingsStore(s => s.diffWrapLines) && !editing;
  const lineHeight = Math.round((fontSize * 4) / 3);
  const renderContent = useDiffHighlighter(path);

  const lines = useMemo(() => {
    const all = text.split('\n');
    if (!editing && all.length > 1 && all[all.length - 1] === '') all.pop();
    return all;
  }, [text, editing]);
  const beforeLines = useMemo(
    () => (before == null ? [] : toEditorText(before).split('\n')),
    [before],
  );
  const changed = useMemo(
    () => (before === undefined ? null : changedLines(beforeLines, lines)),
    [before, beforeLines, lines],
  );
  const maxCols = useMemo(() => lines.reduce((m, l) => Math.max(m, l.length), 0), [lines]);
  const gutterWidth = `max(2rem, ${String(lines.length).length}ch + 1.25rem)`;

  const parentRef = useRef<HTMLDivElement>(null);
  // Mutable instance by design; the lint rule cannot prove it stable.
  // eslint-disable-next-line react-hooks/incompatible-library
  const virtualizer = useVirtualizer({
    count: lines.length,
    getScrollElement: () => parentRef.current,
    estimateSize: () => lineHeight,
    overscan: 20,
  });

  useEffect(() => {
    virtualizer.measure();
  }, [fontSize, wrap, virtualizer]);

  const inputRef = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    if (!editing) return;
    inputRef.current?.setSelectionRange(0, 0);
    inputRef.current?.focus({ preventScroll: true });
  }, [editing]);

  const onKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key !== 'Tab' || e.shiftKey || e.ctrlKey || e.metaKey || e.altKey) return;
    e.preventDefault();
    // Deprecated, but the only way to insert text that undo still knows about.
    document.execCommand('insertText', false, /^\t/m.test(text) ? '\t' : '  ');
  };

  return (
    <div
      ref={parentRef}
      className={cn('h-full font-mono overflow-auto transition-colors', editing && 'bg-blue/10')}
      style={{ fontSize, lineHeight: `${lineHeight}px` }}
    >
      <div
        className="relative"
        style={{
          height: virtualizer.getTotalSize(),
          minWidth: wrap ? '100%' : `max(100%, ${maxCols}ch + ${gutterWidth} + 1rem)`,
        }}
      >
        {virtualizer.getVirtualItems().map(({ index, start }) => {
          const line = lines[index];
          return (
            <div
              key={index}
              data-index={index}
              ref={virtualizer.measureElement}
              className={cn(
                'absolute top-0 left-0 w-full flex',
                changed?.has(index) && 'bg-green/15',
              )}
              style={{ transform: `translateY(${start}px)`, minHeight: lineHeight }}
            >
              <span
                className="text-subtext shrink-0 text-right pr-2 select-none border-r border-surface0"
                style={{ width: gutterWidth }}
              >
                {index + 1}
              </span>
              <span
                className={
                  wrap ? 'px-2 whitespace-pre-wrap break-all min-w-0' : 'px-2 whitespace-pre'
                }
              >
                {line.length > HIGHLIGHT_MAX_COLS ? (
                  <span className="text-text">{line}</span>
                ) : (
                  renderContent({ type: 'context', content: line })
                )}
              </span>
            </div>
          );
        })}
        {onEdit && (
          <textarea
            ref={inputRef}
            aria-label={path}
            value={text}
            onChange={e => onEdit(e.target.value)}
            onKeyDown={onKeyDown}
            wrap="off"
            spellCheck={false}
            autoCapitalize="off"
            autoCorrect="off"
            className="absolute top-0 m-0 px-2 py-0 border-0 outline-none resize-none overflow-hidden whitespace-pre field-sizing-content bg-transparent text-transparent caret-text"
            style={{
              left: gutterWidth,
              minWidth: `calc(100% - ${gutterWidth})`,
              minHeight: '100%',
              font: 'inherit',
              lineHeight: 'inherit',
            }}
          />
        )}
      </div>
    </div>
  );
}
