import { useTranslation } from 'react-i18next';
import { Button } from '../../shared/ui';
import type { ConflictFile, ConflictSide } from '../../types';
import type { WholeFileReason } from './useMergeEditor';

interface MergeWholeFileProps {
  file: ConflictFile;
  reason: WholeFileReason;
  ours: string;
  theirs: string;
  saving: boolean;
  onKeep: (side: ConflictSide) => void;
}

export function MergeWholeFile({
  file,
  reason,
  ours,
  theirs,
  saving,
  onKeep,
}: MergeWholeFileProps) {
  const { t } = useTranslation('merge');
  const label = (side: ConflictSide) => {
    const kept = side === 'ours' ? file.hasOurs : file.hasTheirs;
    return kept
      ? t('wholeFile.keepVersion', { name: side === 'ours' ? ours : theirs })
      : t('wholeFile.deleteFile');
  };

  return (
    <div className="flex-1 flex flex-col items-center justify-center gap-4 bg-base p-6 text-center">
      <p className="text-text text-sm font-mono">{file.path}</p>
      <p className="text-subtext text-sm max-w-md">{t(`wholeFile.${reason}`, { ours, theirs })}</p>
      <div className="flex gap-3">
        {reason === 'deletedBoth' ? (
          <Button onClick={() => onKeep('ours')} disabled={saving}>
            {t('wholeFile.deleteFile')}
          </Button>
        ) : (
          <>
            <Button variant="secondary" onClick={() => onKeep('ours')} disabled={saving}>
              {label('ours')}
            </Button>
            <Button variant="secondary" onClick={() => onKeep('theirs')} disabled={saving}>
              {label('theirs')}
            </Button>
          </>
        )}
      </div>
    </div>
  );
}
