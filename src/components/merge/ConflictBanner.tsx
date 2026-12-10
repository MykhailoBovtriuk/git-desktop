import { useTranslation } from 'react-i18next';
import { useRepoStore } from '../../stores/repo-store';
import { Button, TruncatedText } from '../../shared/ui';
import { useConflictActions, useConflictBannerShown } from './useConflictActions';

export function ConflictBanner() {
  const { t } = useTranslation(['rebase', 'merge']);
  const conflict = useRepoStore(s => s.conflict);
  const shown = useConflictBannerShown();
  const { abort, resolve, finish } = useConflictActions(conflict);

  if (!shown || !conflict) return null;

  return (
    <div
      role="status"
      className="flex items-center gap-3 px-4 py-2 bg-surface0 border-b border-red/40"
    >
      <span className="text-red text-sm font-semibold">
        {t(`merge:kinds.${conflict.kind}.title`)}
      </span>
      <TruncatedText className="text-subtext text-xs flex-1">
        {conflict.files.length
          ? t('conflictingFilesCount', { count: conflict.files.length })
          : conflict.empty
            ? t(`merge:kinds.${conflict.kind}.empty`)
            : conflict.kind === 'rebase'
              ? t('merge:kinds.rebase.paused')
              : t('merge:allResolved')}
      </TruncatedText>
      <Button variant="secondary" onClick={abort}>
        {t(`merge:kinds.${conflict.kind}.abort`)}
      </Button>
      {conflict.files.length ? (
        <Button variant="primary" onClick={resolve}>
          {t('resolveConflicts')}
        </Button>
      ) : (
        <Button variant="primary" onClick={finish}>
          {conflict.empty ? t('merge:skip') : t('merge:continue')}
        </Button>
      )}
    </div>
  );
}
