import { useTranslation } from 'react-i18next';
import type { Preset } from '../../lib/merge-conflicts';
import { TruncatedText } from '../../shared/ui';
import { mergeGrid } from './mergeGrid';

const colHead = 'flex items-center gap-3 px-3 py-1';
const action = 'shrink-0 whitespace-nowrap underline text-subtext hover:text-text';

interface MergeColumnHeadersProps {
  oursLabel: string;
  theirsLabel: string;
  choice: Preset | null;
  onChoose: (preset: Preset) => void;
  onUndo: () => void;
  onReset: () => void;
}

export function MergeColumnHeaders({
  oursLabel,
  theirsLabel,
  choice,
  onChoose,
  onUndo,
  onReset,
}: MergeColumnHeadersProps) {
  const { t } = useTranslation('merge');
  const choose = (preset: Preset, label: string) => {
    if (choice === preset) {
      return (
        <button
          onClick={onUndo}
          title={t('undoFileChoice')}
          aria-label={t('undoFileChoice')}
          className="shrink-0 text-subtext hover:text-red"
        >
          ✕
        </button>
      );
    }
    if (choice) return null;
    return (
      <button onClick={() => onChoose(preset)} className={action}>
        {label}
      </button>
    );
  };
  return (
    <div
      className={`${mergeGrid} sticky top-0 z-10 bg-mantle border-b border-surface0 font-sans text-xs`}
    >
      <div className={`${colHead} text-blue`}>
        <TruncatedText>{oursLabel}</TruncatedText>
        {choose('ours', t('useThis'))}
      </div>
      <div />
      <div className={`${colHead} text-text`}>
        <TruncatedText>{t('resultUpper')}</TruncatedText>
        {choose('both', t('both'))}
        <button onClick={onReset} className={action}>
          {t('reset')}
        </button>
      </div>
      <div />
      <div className={`${colHead} text-green`}>
        <TruncatedText>{theirsLabel}</TruncatedText>
        {choose('theirs', t('useThis'))}
      </div>
    </div>
  );
}
