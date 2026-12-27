import { useTranslation } from 'react-i18next';
import {
  displayLine,
  lineState,
  sidesLocked,
  sideState,
  type ConflictSegment,
  type LineState,
  type Side,
} from '../../lib/merge-conflicts';

const TAKE = { ours: '»', theirs: '«' };
const UNTAKE = { ours: '«', theirs: '»' };

interface SideGutterProps {
  seg: ConflictSegment;
  side: Side;
  takeTitle: string;
  dropTitle: string;
  onSide: (side: Side, state: LineState) => void;
  onAim: (side: Side | null) => void;
}

export function SideGutter({ seg, side, takeTitle, dropTitle, onSide, onAim }: SideGutterProps) {
  const { t } = useTranslation('merge');
  const state = sidesLocked(seg) ? null : sideState(seg, side);
  const button = (glyph: string, title: string, next: LineState, className: string) => (
    <button
      type="button"
      onClick={() => {
        onAim(null);
        onSide(side, next);
      }}
      onMouseEnter={() => next === 'taken' && onAim(side)}
      onMouseLeave={() => onAim(null)}
      title={title}
      aria-label={title}
      className={`w-full text-subtext hover:bg-surface1 transition-colors ${className}`}
    >
      {glyph}
    </button>
  );
  return (
    <div className="flex flex-col border-x border-surface0">
      {state === 'open' && (
        <>
          {button(TAKE[side], takeTitle, 'taken', 'flex-1 hover:text-text')}
          {button('✕', dropTitle, 'dropped', 'py-0.5 hover:text-red')}
        </>
      )}
      {state === 'taken' && button(UNTAKE[side], t('undoTake'), 'open', 'flex-1 hover:text-text')}
      {(state === 'dropped' || state === 'mixed') &&
        button('↶', t('undoDrop'), 'open', 'mt-auto py-0.5 hover:text-text')}
    </div>
  );
}

interface SideLinesProps {
  seg: ConflictSegment;
  side: Side;
  onLine: (side: Side, line: number, state: LineState) => void;
  onAim: (side: Side | null) => void;
}

export function SideLines({ seg, side, onLine, onAim }: SideLinesProps) {
  const { t } = useTranslation('merge');
  const reverse = side === 'ours' ? '' : 'flex-row-reverse';
  return (
    <div className="py-1">
      {seg[side].map((line, i) => {
        const state = sidesLocked(seg) ? null : lineState(seg, side, i);
        const button = (glyph: string, title: string, next: LineState, hover: string) => (
          <button
            type="button"
            title={title}
            aria-label={title}
            onClick={() => {
              onAim(null);
              onLine(side, i, next);
            }}
            onMouseEnter={() => next === 'taken' && onAim(side)}
            onMouseLeave={() => onAim(null)}
            className={`w-full text-subtext ${hover}`}
          >
            {glyph}
          </button>
        );
        return (
          <div
            key={i}
            className={`group flex items-start hover:bg-surface1 ${reverse} ${state === 'open' ? 'bg-red/10 text-text' : 'text-subtext'}`}
          >
            <pre className="flex-1 min-w-0 px-3 whitespace-pre-wrap wrap-anywhere">
              {displayLine(line) || ' '}
            </pre>
            <div
              className={`grid grid-cols-[1.25rem_1.25rem] shrink-0 font-sans opacity-0 group-hover:opacity-100 focus-within:opacity-100 ${side === 'ours' ? '' : '[direction:rtl]'}`}
            >
              <div>
                {state === 'open' && button(TAKE[side], t('addLine'), 'taken', 'hover:text-text')}
                {state === 'taken' &&
                  button(UNTAKE[side], t('undoTake'), 'open', 'hover:text-text')}
              </div>
              <div>
                {state === 'open' && button('✕', t('dropLine'), 'dropped', 'hover:text-red')}
                {state === 'dropped' && button('↶', t('undoDrop'), 'open', 'hover:text-text')}
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );
}
