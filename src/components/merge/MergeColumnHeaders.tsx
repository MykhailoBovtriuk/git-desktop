import { useTranslation } from 'react-i18next';
import type { Preset } from '../../lib/merge-conflicts';

const colHead = 'flex-1 flex items-center justify-between px-3 py-1';

interface MergeColumnHeadersProps {
  oursLabel: string;
  theirsLabel: string;
  onAll: (preset: Preset | null) => void;
}

export function MergeColumnHeaders({ oursLabel, theirsLabel, onAll }: MergeColumnHeadersProps) {
  const { t } = useTranslation('merge');
  return (
    <div className="flex bg-mantle border-b border-surface0 text-xs shrink-0">
      <div className={`${colHead} text-blue`}>
        <span>{oursLabel}</span>
        <button onClick={() => onAll('ours')} className="underline text-subtext hover:text-text">
          {t('useThis')}
        </button>
      </div>
      <div className="w-9 shrink-0" />
      <div className={`${colHead} text-text`}>
        <span>{t('resultUpper')}</span>
        <div className="flex gap-3">
          <button onClick={() => onAll('both')} className="underline text-subtext hover:text-text">
            {t('both')}
          </button>
          <button onClick={() => onAll(null)} className="underline text-subtext hover:text-text">
            {t('reset')}
          </button>
        </div>
      </div>
      <div className="w-9 shrink-0" />
      <div className={`${colHead} text-green`}>
        <span>{theirsLabel}</span>
        <button onClick={() => onAll('theirs')} className="underline text-subtext hover:text-text">
          {t('useThis')}
        </button>
      </div>
    </div>
  );
}
