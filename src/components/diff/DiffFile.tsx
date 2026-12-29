import { useCallback, useEffect, useMemo, useRef } from 'react';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { useVirtualizer } from '@tanstack/react-virtual';
import type { DiffHunk, DiffLine, FileDiff } from '../../types';
import { TruncatedText } from '../../shared/ui';
import { ChevronDownIcon, ChevronRightIcon } from '../../shared/ui/icons';
import { useSettingsStore } from '../../stores/settings-store';
import { CopyPathButton } from './CopyPathButton';
import { findGaps, newVersionLines, type DiffGap } from './diff-gaps';

interface DiffFileProps {
  diff: FileDiff;
  absolutePath?: string;
  /** The same diff with the whole file as context, once loaded. */
  wholeDiffs: FileDiff[];
  openGaps: ReadonlySet<string>;
  onToggleGap: (id: string) => void;
  baseHunkIndex?: number;
  showHunkActions?: boolean;
  whitespaceBlocksStaging?: boolean;
  isStaged?: boolean;
  onHunk?: (globalHunkIndex: number) => void;
  renderContent: (line: DiffLine) => ReactNode;
}

type Row =
  | { kind: 'hunk'; key: string; hunkIndex: number; hunk: DiffHunk }
  | { kind: 'gap'; key: string; gap: DiffGap; open: boolean }
  | { kind: 'line'; key: string; line: DiffLine };

const lineRow = (line: DiffLine): Row => ({
  kind: 'line',
  key: `l${line.oldLineNumber ?? ''}:${line.newLineNumber ?? ''}`,
  line,
});

export function DiffFile({
  diff,
  absolutePath,
  wholeDiffs,
  openGaps,
  onToggleGap,
  baseHunkIndex = 0,
  showHunkActions = false,
  whitespaceBlocksStaging,
  isStaged = false,
  onHunk,
  renderContent,
}: DiffFileProps) {
  const { t } = useTranslation('diff');
  const fontSize = useSettingsStore(s => s.diffFontSize);
  const wrap = useSettingsStore(s => s.diffWrapLines);
  const lineHeight = Math.round((fontSize * 4) / 3);

  const fileLines = useMemo(() => newVersionLines(diff, wholeDiffs), [diff, wholeDiffs]);

  // Flat row list so one virtualizer covers headers and lines alike. Without
  // it a 3000-line file rendered ~180k DOM nodes and took 1.7s to appear.
  const rows = useMemo<Row[]>(() => {
    const out: Row[] = [];
    const gaps = findGaps(diff.hunks, fileLines?.length ?? null);
    const pushGap = (gap: DiffGap | null) => {
      if (!gap) return;
      const open = fileLines !== null && openGaps.has(gap.id);
      out.push({ kind: 'gap', key: `g${gap.id}`, gap, open });
      if (!open) return;
      const from = gap.start - 1;
      for (const line of fileLines.slice(from, from + gap.count)) out.push(lineRow(line));
    };
    diff.hunks.forEach((hunk, hunkIndex) => {
      pushGap(gaps[hunkIndex]);
      out.push({ kind: 'hunk', key: `h${hunkIndex}`, hunkIndex, hunk });
      for (const line of hunk.lines) out.push(lineRow(line));
    });
    if (diff.hunks.length) pushGap(gaps[diff.hunks.length]);
    return out;
  }, [diff, fileLines, openGaps]);

  // Absolutely positioned rows cannot stretch the scroll area, so the sizing
  // div needs an explicit width in ch or the horizontal scrollbar jitters.
  const maxCols = useMemo(
    () =>
      rows.reduce((m, row) => (row.kind === 'line' ? Math.max(m, row.line.content.length) : m), 0),
    [rows],
  );

  const lastHunk = diff.hunks[diff.hunks.length - 1];
  const lastLine = Math.max(
    fileLines?.length ?? 0,
    lastHunk ? lastHunk.oldStart + lastHunk.oldCount : 0,
    lastHunk ? lastHunk.newStart + lastHunk.newCount : 0,
  );
  const gutterWidth = `max(2rem, ${String(lastLine).length}ch + 0.625rem)`;

  // Measured heights are cached per key; by index they would stick to the wrong
  // rows once a gap opens above them.
  const getItemKey = useCallback((i: number) => rows[i].key, [rows]);

  const parentRef = useRef<HTMLDivElement>(null);
  // Mutable instance by design; the lint rule cannot prove it stable.
  // eslint-disable-next-line react-hooks/incompatible-library
  const rowVirtualizer = useVirtualizer({
    count: rows.length,
    getScrollElement: () => parentRef.current,
    getItemKey,
    estimateSize: i => (rows[i].kind === 'line' ? lineHeight : lineHeight + 10),
    overscan: 20,
  });

  useEffect(() => {
    rowVirtualizer.measure();
  }, [fontSize, wrap, rowVirtualizer]);

  return (
    <div className="flex flex-col overflow-hidden flex-1">
      <div className="flex items-center gap-2 px-3 py-2 bg-mantle border-b border-surface0 shrink-0">
        <TruncatedText className="text-text text-sm font-medium min-w-0">{diff.path}</TruncatedText>
        {absolutePath && <CopyPathButton path={absolutePath} />}
        <div className="ml-auto flex items-center gap-2 text-xs shrink-0">
          {whitespaceBlocksStaging && <span className="text-subtext">{t('whitespaceHidden')}</span>}
          <span className="text-green">+{diff.additions}</span>
          <span className="text-red">-{diff.deletions}</span>
        </div>
      </div>

      <div
        ref={parentRef}
        className="font-mono overflow-auto flex-1"
        style={{ fontSize, lineHeight: `${lineHeight}px` }}
      >
        <div
          className="relative"
          style={{
            height: rowVirtualizer.getTotalSize(),
            // 1rem + 1ch ≈ px-2 + the +/- sign column. Wrapped
            // lines never overflow, so then the width is just the pane's.
            minWidth: wrap ? '100%' : `max(100%, ${maxCols + 1}ch + 2 * ${gutterWidth} + 1rem)`,
          }}
        >
          {rowVirtualizer.getVirtualItems().map(virtualRow => {
            const row = rows[virtualRow.index];
            return (
              <div
                key={row.key}
                data-index={virtualRow.index}
                ref={rowVirtualizer.measureElement}
                className="absolute top-0 left-0 w-full"
                style={{ transform: `translateY(${virtualRow.start}px)` }}
              >
                {row.kind === 'gap' ? (
                  <button
                    type="button"
                    disabled={!fileLines}
                    aria-expanded={row.open}
                    onClick={() => onToggleGap(row.gap.id)}
                    className="block w-full bg-mantle text-left text-subtext px-3 py-0.5 border-y border-surface0 enabled:hover:bg-surface0 enabled:hover:text-text"
                  >
                    <span className="sticky left-3 inline-flex items-center gap-1.5">
                      {row.open ? <ChevronDownIcon /> : <ChevronRightIcon />}
                      {t(row.open ? 'hideLines' : 'showLines', {
                        count: row.gap.count,
                        from: row.gap.start,
                        to: row.gap.start + row.gap.count - 1,
                      })}
                    </span>
                  </button>
                ) : row.kind === 'hunk' ? (
                  <div className="flex items-center justify-between bg-surface0 text-subtext px-3 py-0.5 border-y border-surface1">
                    <span>
                      @@ -{row.hunk.oldStart},{row.hunk.oldCount} +{row.hunk.newStart},
                      {row.hunk.newCount} @@
                    </span>
                    {showHunkActions && (
                      // The row is as wide as the longest line, so without sticky
                      // the button sat past the right edge until scrolled to.
                      <button
                        type="button"
                        onClick={() => onHunk?.(baseHunkIndex + row.hunkIndex)}
                        className="sticky right-0 bg-surface0 text-blue hover:text-sky text-xs px-1 shrink-0"
                      >
                        {isStaged ? t('unstageHunk') : t('stageHunk')}
                      </button>
                    )}
                  </div>
                ) : (
                  <div
                    className={`flex ${
                      row.line.type === 'add'
                        ? 'bg-green/10'
                        : row.line.type === 'remove'
                          ? 'bg-red/10'
                          : ''
                    }`}
                  >
                    <span
                      className="text-subtext shrink-0 text-right pr-2 select-none border-r border-surface0"
                      style={{ width: gutterWidth }}
                    >
                      {row.line.oldLineNumber ?? ''}
                    </span>
                    <span
                      className="text-subtext shrink-0 text-right pr-2 select-none border-r border-surface0"
                      style={{ width: gutterWidth }}
                    >
                      {row.line.newLineNumber ?? ''}
                    </span>
                    <span
                      className={
                        wrap ? 'px-2 whitespace-pre-wrap break-all min-w-0' : 'px-2 whitespace-pre'
                      }
                    >
                      <span
                        className={
                          row.line.type === 'add'
                            ? 'text-green'
                            : row.line.type === 'remove'
                              ? 'text-red'
                              : 'text-subtext'
                        }
                      >
                        {row.line.type === 'add' ? '+' : row.line.type === 'remove' ? '-' : ' '}
                      </span>
                      {renderContent(row.line)}
                    </span>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
