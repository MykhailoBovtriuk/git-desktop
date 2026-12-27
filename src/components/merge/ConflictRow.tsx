import { Fragment, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import {
  blockResult,
  displayLine,
  insertPoints,
  isResolved,
  presetOf,
  type ConflictSegment,
  type InsertTarget,
  type LineState,
  type Preset,
  type Side,
} from '../../lib/merge-conflicts';
import type { DiffLine } from '../../types';
import { BlockEditor } from './BlockEditor';
import { mergeGrid } from './mergeGrid';
import { InsertLines } from './InsertLines';
import { SideGutter, SideLines } from './SideLines';

const display = (lines: string[]) => lines.map(displayLine).join('\n');

interface ConflictRowProps {
  seg: ConflictSegment;
  renderContent: (line: DiffLine) => ReactNode;
  onBoth: () => void;
  onUndo: () => void;
  onOrder: (preset: Preset) => void;
  onLine: (side: Side, line: number, state: LineState) => void;
  onSide: (side: Side, state: LineState) => void;
  onCustom: (text: string | null) => void;
}

export function ConflictRow({
  seg,
  renderContent,
  onBoth,
  onUndo,
  onOrder,
  onLine,
  onSide,
  onCustom,
}: ConflictRowProps) {
  const { t } = useTranslation('merge');
  const result = blockResult(seg);
  const preset = presetOf(seg);
  const bothChosen = preset === 'both' || preset === 'bothTheirsFirst';
  const editing = seg.custom !== null;
  const resolved = isResolved(seg);
  // A button that disappears under the pointer sends no mouseleave, so every press clears the aim itself.
  const [aim, setAim] = useState<InsertTarget | null>(null);
  const points = aim ? insertPoints(seg, aim) : [];
  const sidesAt = (at: number) => points.filter(p => p.at === at).map(p => p.side);
  return (
    <div className={`${mergeGrid} border-y border-surface0`}>
      <SideLines seg={seg} side="ours" onLine={onLine} onAim={setAim} />
      <SideGutter
        seg={seg}
        side="ours"
        takeTitle={t('useCurrentBlock')}
        dropTitle={t('dropCurrentBlock')}
        onSide={onSide}
        onAim={setAim}
      />
      <div className={`flex flex-col text-text ${resolved ? '' : 'bg-red/15'}`}>
        <div
          className={`flex justify-end gap-2 px-2 pt-0.5 font-sans text-[10px] text-subtext ${aim && aim !== 'both' ? 'invisible' : ''}`}
        >
          {seg.choice ? (
            <button
              className="hover:text-red"
              title={t('undoBlockChoice')}
              aria-label={t('undoBlockChoice')}
              onClick={onUndo}
            >
              ✕
            </button>
          ) : (
            <button
              className="underline hover:text-text"
              title={t('blockBothHint')}
              onClick={() => {
                setAim(null);
                onBoth();
              }}
              onMouseEnter={() => setAim('both')}
              onMouseLeave={() => setAim(null)}
            >
              {t('blockBoth')}
            </button>
          )}
          {bothChosen && (
            <button
              className="underline hover:text-text"
              title={t('blockSwap')}
              onClick={() => onOrder(preset === 'both' ? 'bothTheirsFirst' : 'both')}
            >
              ⇅
            </button>
          )}
          {editing ? (
            <button
              className="hover:text-text"
              title={t('discardTyped')}
              aria-label={t('discardTyped')}
              onClick={() => onCustom(null)}
            >
              ↶
            </button>
          ) : (
            <button
              className="underline hover:text-text"
              title={t('blockEdit')}
              onClick={() =>
                onCustom(display(resolved || result.length ? result : [...seg.ours, ...seg.theirs]))
              }
            >
              ✎
            </button>
          )}
        </div>
        {editing ? (
          <BlockEditor
            text={display(seg.custom ?? [])}
            renderContent={renderContent}
            onChange={onCustom}
          />
        ) : (
          <div className="pb-1">
            {seg.picks.map((p, i) => (
              <Fragment key={`${p.side}${p.line}`}>
                <InsertLines sides={sidesAt(i)} />
                <div className="group flex items-start hover:bg-surface1">
                  <pre className="flex-1 min-w-0 px-3 whitespace-pre-wrap wrap-anywhere">
                    {displayLine(seg[p.side][p.line]) || ' '}
                  </pre>
                  <button
                    type="button"
                    title={t('removeLine')}
                    aria-label={t('removeLine')}
                    onClick={() => onLine(p.side, p.line, 'dropped')}
                    className="px-2 text-subtext opacity-0 group-hover:opacity-100 focus:opacity-100 hover:text-red"
                  >
                    ✕
                  </button>
                </div>
              </Fragment>
            ))}
            <InsertLines sides={sidesAt(seg.picks.length)} />
            {!resolved && <p className="px-3 text-red">{t('unresolvedHint')}</p>}
          </div>
        )}
      </div>
      <SideGutter
        seg={seg}
        side="theirs"
        takeTitle={t('useIncomingBlock')}
        dropTitle={t('dropIncomingBlock')}
        onSide={onSide}
        onAim={setAim}
      />
      <SideLines seg={seg} side="theirs" onLine={onLine} onAim={setAim} />
    </div>
  );
}
