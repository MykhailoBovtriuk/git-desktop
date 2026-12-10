import type { Preset, Segment, Side } from '../../lib/merge-conflicts';
import { ConflictRow } from './ConflictRow';

interface MergeBodyProps {
  segs: Segment[];
  setPreset: (idx: number, preset: Preset | null) => void;
  toggleLine: (idx: number, side: Side, line: number) => void;
  dropSide: (idx: number, side: Side) => void;
  setCustom: (idx: number, text: string) => void;
}

export function MergeBody({ segs, setPreset, toggleLine, dropSide, setCustom }: MergeBodyProps) {
  return (
    <div className="flex-1 overflow-auto bg-base font-mono text-xs">
      {segs.map((s, idx) =>
        s.type === 'common' ? (
          <CommonRow key={idx} lines={s.lines} />
        ) : (
          <ConflictRow
            key={idx}
            seg={s}
            onPreset={preset => setPreset(idx, preset)}
            onToggle={(side, line) => toggleLine(idx, side, line)}
            onDrop={side => dropSide(idx, side)}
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
    <div className="flex">
      <pre className="flex-1 px-3 py-0.5 text-subtext whitespace-pre-wrap">{text}</pre>
      <div className="w-9 shrink-0" />
      <pre className="flex-1 px-3 py-0.5 text-text whitespace-pre-wrap border-x border-surface0">
        {text}
      </pre>
      <div className="w-9 shrink-0" />
      <pre className="flex-1 px-3 py-0.5 text-subtext whitespace-pre-wrap">{text}</pre>
    </div>
  );
}
