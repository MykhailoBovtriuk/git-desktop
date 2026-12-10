import { useTranslation } from 'react-i18next';
import { displayLine, isPicked, type ConflictSegment, type Side } from '../../lib/merge-conflicts';

const gutter = 'w-9 shrink-0 flex items-center justify-center border-x border-surface0';

interface SideGutterProps {
  side: Side;
  active: boolean;
  takeTitle: string;
  dropTitle: string;
  onTake: () => void;
  onDrop: () => void;
}

export function SideGutter({
  side,
  active,
  takeTitle,
  dropTitle,
  onTake,
  onDrop,
}: SideGutterProps) {
  const activeColor = side === 'ours' ? 'text-blue' : 'text-green';
  return (
    <div className={`${gutter} flex-col`}>
      <button
        onClick={onTake}
        title={takeTitle}
        className={`flex-1 w-full hover:bg-surface1 transition-colors ${active ? `${activeColor} bg-surface0` : 'text-subtext hover:text-text'}`}
      >
        {side === 'ours' ? '»' : '«'}
      </button>
      <button
        onClick={onDrop}
        title={dropTitle}
        aria-label={dropTitle}
        className="w-full py-0.5 text-subtext hover:text-red hover:bg-surface1 transition-colors"
      >
        ✕
      </button>
    </div>
  );
}

export function SideLines({
  seg,
  side,
  onToggle,
}: {
  seg: ConflictSegment;
  side: Side;
  onToggle: (side: Side, line: number) => void;
}) {
  const { t } = useTranslation('merge');
  const ours = side === 'ours';
  return (
    <div className="flex-1 min-w-0 py-1">
      {seg[side].map((line, i) => {
        const picked = isPicked(seg, side, i);
        const buttons = (
          <div
            className={`flex shrink-0 font-sans opacity-0 group-hover:opacity-100 focus-within:opacity-100 ${ours ? '' : 'flex-row-reverse'}`}
          >
            <button
              type="button"
              title={t('addLine')}
              aria-label={t('addLine')}
              aria-pressed={picked}
              disabled={picked}
              onClick={() => onToggle(side, i)}
              className="px-1.5 text-subtext hover:text-text disabled:text-green disabled:cursor-default"
            >
              {ours ? '»' : '«'}
            </button>
            <button
              type="button"
              title={t('removeLine')}
              aria-label={t('removeLine')}
              disabled={!picked}
              onClick={() => onToggle(side, i)}
              className="px-1.5 text-subtext hover:text-red disabled:opacity-30 disabled:cursor-default"
            >
              ✕
            </button>
          </div>
        );
        return (
          <div
            key={i}
            className={`group flex items-start text-text hover:bg-surface1 ${ours ? '' : 'flex-row-reverse'} ${picked ? 'bg-green/15' : seg.picks || seg.custom ? 'opacity-50' : 'bg-red/10'}`}
          >
            <pre className="flex-1 min-w-0 px-3 whitespace-pre-wrap">
              {displayLine(line) || ' '}
            </pre>
            {buttons}
          </div>
        );
      })}
    </div>
  );
}
