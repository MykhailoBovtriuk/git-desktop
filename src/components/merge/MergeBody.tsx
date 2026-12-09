import { useTranslation } from 'react-i18next';
import {
  blockResult,
  currentPicks,
  isPicked,
  type Choice,
  type ConflictSegment,
  type Segment,
  type Side,
} from '../../lib/merge-conflicts';

const gutter = 'w-9 shrink-0 flex items-center justify-center border-x border-surface0';

interface MergeBodyProps {
  segs: Segment[];
  setChoice: (idx: number, choice: Choice) => void;
  toggleLine: (idx: number, side: Side, line: number) => void;
  dropSide: (idx: number, side: Side) => void;
  setCustom: (idx: number, text: string) => void;
}

export function MergeBody({ segs, setChoice, toggleLine, dropSide, setCustom }: MergeBodyProps) {
  return (
    <div className="flex-1 overflow-auto bg-base font-mono text-xs">
      {segs.map((s, idx) =>
        s.type === 'common' ? (
          <CommonRow key={idx} lines={s.lines} />
        ) : (
          <ConflictRow
            key={idx}
            seg={s}
            onChoose={choice => setChoice(idx, choice)}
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

const display = (lines: string[]) => lines.map(l => l.replace(/\r$/, '')).join('\n');

interface ConflictRowProps {
  seg: ConflictSegment;
  onChoose: (choice: Choice) => void;
  onToggle: (side: Side, line: number) => void;
  onDrop: (side: Side) => void;
  onCustom: (text: string) => void;
}

function ConflictRow({ seg, onChoose, onToggle, onDrop, onCustom }: ConflictRowProps) {
  const { t } = useTranslation('merge');
  const { choice } = seg;
  const result = blockResult(seg);
  const bothChosen = choice === 'both' || choice === 'bothTheirsFirst';
  return (
    <div className="flex items-stretch border-y border-surface0">
      <SideLines seg={seg} side="ours" onToggle={onToggle} />
      <SideGutter
        arrow="»"
        active={choice === 'ours'}
        activeColor="text-blue"
        takeTitle={t('useCurrentBlock')}
        dropTitle={t('dropCurrentBlock')}
        onTake={() => onChoose('ours')}
        onDrop={() => onDrop('ours')}
      />
      <div
        className={`flex-1 min-w-0 flex flex-col ${result ? 'bg-green/10 text-text' : 'bg-red/15'}`}
      >
        <div className="flex justify-end gap-2 px-2 pt-0.5 font-sans text-[10px] text-subtext">
          <button
            className={`underline hover:text-text ${bothChosen ? 'text-text' : ''}`}
            title={t('blockBothHint')}
            onClick={() => onChoose('both')}
          >
            {t('blockBoth')}
          </button>
          {bothChosen && (
            <button
              className="underline hover:text-text"
              title={t('blockSwap')}
              onClick={() => onChoose(choice === 'both' ? 'bothTheirsFirst' : 'both')}
            >
              ⇅
            </button>
          )}
          {choice !== 'custom' && (
            <button
              className="underline hover:text-text"
              title={t('blockEdit')}
              onClick={() => onCustom(display(result ?? [...seg.ours, ...seg.theirs]))}
            >
              ✎
            </button>
          )}
        </div>
        {choice === 'custom' ? (
          <textarea
            aria-label={t('blockEdit')}
            className="mx-1 mb-1 px-2 py-1 bg-base text-text font-mono text-xs rounded outline-none focus:ring-1 focus:ring-blue resize-y"
            rows={Math.max(2, (seg.custom?.length ?? 0) + 1)}
            value={display(seg.custom ?? [])}
            onChange={e => onCustom(e.target.value)}
            autoFocus
          />
        ) : result ? (
          <div className="pb-1">
            {currentPicks(seg).map(p => (
              <div key={`${p.side}${p.line}`} className="group flex items-start hover:bg-surface1">
                <pre className="flex-1 min-w-0 px-3 whitespace-pre-wrap">
                  {seg[p.side][p.line].replace(/\r$/, '') || ' '}
                </pre>
                <button
                  type="button"
                  title={t('removeLine')}
                  aria-label={t('removeLine')}
                  onClick={() => onToggle(p.side, p.line)}
                  className="px-2 text-subtext opacity-0 group-hover:opacity-100 focus:opacity-100 hover:text-red"
                >
                  ✕
                </button>
              </div>
            ))}
          </div>
        ) : (
          <span className="px-3 pb-1 text-red">{t('unresolvedHint')}</span>
        )}
      </div>
      <SideGutter
        arrow="«"
        active={choice === 'theirs'}
        activeColor="text-green"
        takeTitle={t('useIncomingBlock')}
        dropTitle={t('dropIncomingBlock')}
        onTake={() => onChoose('theirs')}
        onDrop={() => onDrop('theirs')}
      />
      <SideLines seg={seg} side="theirs" onToggle={onToggle} />
    </div>
  );
}

interface SideGutterProps {
  arrow: string;
  active: boolean;
  activeColor: string;
  takeTitle: string;
  dropTitle: string;
  onTake: () => void;
  onDrop: () => void;
}

function SideGutter({
  arrow,
  active,
  activeColor,
  takeTitle,
  dropTitle,
  onTake,
  onDrop,
}: SideGutterProps) {
  return (
    <div className={`${gutter} flex-col`}>
      <button
        onClick={onTake}
        title={takeTitle}
        className={`flex-1 w-full hover:bg-surface1 transition-colors ${active ? `${activeColor} bg-surface0` : 'text-subtext hover:text-text'}`}
      >
        {arrow}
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

function SideLines({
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
            className={`group flex items-start text-text hover:bg-surface1 ${ours ? '' : 'flex-row-reverse'} ${picked ? 'bg-green/15' : seg.choice ? 'opacity-50' : 'bg-red/10'}`}
          >
            <pre className="flex-1 min-w-0 px-3 whitespace-pre-wrap">
              {line.replace(/\r$/, '') || ' '}
            </pre>
            {buttons}
          </div>
        );
      })}
    </div>
  );
}
