import type { ReactNode } from 'react';
import type { LineState, Preset, Segment, Side } from '../../lib/merge-conflicts';
import { useDiffHighlighter } from '../diff/useDiffHighlighter';
import { ConflictRow } from './ConflictRow';
import { mergeGrid } from './mergeGrid';

interface MergeBodyProps {
  header: ReactNode;
  path: string | null;
  segs: Segment[];
  chooseBoth: (idx: number) => void;
  undoBlock: (idx: number) => void;
  setOrder: (idx: number, preset: Preset) => void;
  setLine: (idx: number, side: Side, line: number, state: LineState) => void;
  setSide: (idx: number, side: Side, state: LineState) => void;
  setCustom: (idx: number, text: string | null) => void;
}

export function MergeBody({
  header,
  path,
  segs,
  chooseBoth,
  undoBlock,
  setOrder,
  setLine,
  setSide,
  setCustom,
}: MergeBodyProps) {
  const renderContent = useDiffHighlighter(path);
  return (
    <div className="flex-1 overflow-auto bg-base font-mono text-xs">
      {/* Inside the scroller, so the scrollbar narrows the header and the rows alike. */}
      {header}
      {segs.map((s, idx) =>
        s.type === 'common' ? (
          <CommonRow key={idx} lines={s.lines} />
        ) : (
          <ConflictRow
            key={idx}
            seg={s}
            renderContent={renderContent}
            onBoth={() => chooseBoth(idx)}
            onUndo={() => undoBlock(idx)}
            onOrder={preset => setOrder(idx, preset)}
            onLine={(side, line, state) => setLine(idx, side, line, state)}
            onSide={(side, state) => setSide(idx, side, state)}
            onCustom={text => setCustom(idx, text)}
          />
        ),
      )}
    </div>
  );
}

function CommonRow({ lines }: { lines: string[] }) {
  const text = lines.join('\n');
  return (
    <div className={mergeGrid}>
      <pre className="px-3 py-0.5 text-subtext whitespace-pre-wrap wrap-anywhere">{text}</pre>
      <div />
      <pre className="px-3 py-0.5 text-text whitespace-pre-wrap wrap-anywhere border-x border-surface0">
        {text}
      </pre>
      <div />
      <pre className="px-3 py-0.5 text-subtext whitespace-pre-wrap wrap-anywhere">{text}</pre>
    </div>
  );
}
