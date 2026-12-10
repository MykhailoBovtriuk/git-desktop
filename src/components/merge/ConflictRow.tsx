import { useTranslation } from 'react-i18next';
import {
  blockResult,
  displayLine,
  presetOf,
  type ConflictSegment,
  type Preset,
  type Side,
} from '../../lib/merge-conflicts';
import { SideGutter, SideLines } from './SideLines';

const display = (lines: string[]) => lines.map(displayLine).join('\n');

interface ConflictRowProps {
  seg: ConflictSegment;
  onPreset: (preset: Preset | null) => void;
  onToggle: (side: Side, line: number) => void;
  onDrop: (side: Side) => void;
  onCustom: (text: string) => void;
}

export function ConflictRow({ seg, onPreset, onToggle, onDrop, onCustom }: ConflictRowProps) {
  const { t } = useTranslation('merge');
  const result = blockResult(seg);
  const preset = presetOf(seg);
  const bothChosen = preset === 'both' || preset === 'bothTheirsFirst';
  const editing = seg.custom !== null;
  return (
    <div className="flex items-stretch border-y border-surface0">
      <SideLines seg={seg} side="ours" onToggle={onToggle} />
      <SideGutter
        side="ours"
        active={preset === 'ours'}
        takeTitle={t('useCurrentBlock')}
        dropTitle={t('dropCurrentBlock')}
        onTake={() => onPreset('ours')}
        onDrop={() => onDrop('ours')}
      />
      <div
        className={`flex-1 min-w-0 flex flex-col ${result ? 'bg-green/10 text-text' : 'bg-red/15'}`}
      >
        <div className="flex justify-end gap-2 px-2 pt-0.5 font-sans text-[10px] text-subtext">
          <button
            className={`underline hover:text-text ${bothChosen ? 'text-text' : ''}`}
            title={t('blockBothHint')}
            onClick={() => onPreset('both')}
          >
            {t('blockBoth')}
          </button>
          {bothChosen && (
            <button
              className="underline hover:text-text"
              title={t('blockSwap')}
              onClick={() => onPreset(preset === 'both' ? 'bothTheirsFirst' : 'both')}
            >
              ⇅
            </button>
          )}
          {!editing && (
            <button
              className="underline hover:text-text"
              title={t('blockEdit')}
              onClick={() => onCustom(display(result ?? [...seg.ours, ...seg.theirs]))}
            >
              ✎
            </button>
          )}
        </div>
        {editing ? (
          <textarea
            aria-label={t('blockEdit')}
            className="mx-1 mb-1 px-2 py-1 bg-base text-text font-mono text-xs rounded outline-none focus:ring-1 focus:ring-blue resize-y"
            rows={Math.max(2, (seg.custom?.length ?? 0) + 1)}
            value={display(seg.custom ?? [])}
            onChange={e => onCustom(e.target.value)}
            autoFocus
          />
        ) : seg.picks ? (
          <div className="pb-1">
            {seg.picks.map(p => (
              <div key={`${p.side}${p.line}`} className="group flex items-start hover:bg-surface1">
                <pre className="flex-1 min-w-0 px-3 whitespace-pre-wrap">
                  {displayLine(seg[p.side][p.line]) || ' '}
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
        side="theirs"
        active={preset === 'theirs'}
        takeTitle={t('useIncomingBlock')}
        dropTitle={t('dropIncomingBlock')}
        onTake={() => onPreset('theirs')}
        onDrop={() => onDrop('theirs')}
      />
      <SideLines seg={seg} side="theirs" onToggle={onToggle} />
    </div>
  );
}
