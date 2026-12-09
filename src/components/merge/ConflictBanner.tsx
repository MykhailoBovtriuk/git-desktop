import { useTranslation } from 'react-i18next';
import { useShallow } from 'zustand/react/shallow';
import { useRepoStore } from '../../stores/repo-store';
import { useGitAction } from '../../hooks/use-git-action';
import { Button, TruncatedText } from '../../shared/ui';
import { useConflictActions, useConflictBannerShown } from './useConflictActions';

export function ConflictBanner() {
  const { t } = useTranslation(['rebase', 'merge']);
  const runGitAction = useGitAction();
  const { conflict, abortRebase, continueRebase } = useRepoStore(
    useShallow(s => ({
      conflict: s.conflict,
      abortRebase: s.abortRebase,
      continueRebase: s.continueRebase,
    })),
  );
  const shown = useConflictBannerShown();
  const { abort, resolve, finish } = useConflictActions(conflict);

  if (!shown) return null;

  return (
    <div
      role="status"
      className="flex items-center gap-3 px-4 py-2 bg-surface0 border-b border-red/40"
    >
      {conflict ? (
        <>
          <span className="text-red text-sm font-semibold">
            {t(`merge:kinds.${conflict.kind}.title`)}
          </span>
          <TruncatedText className="text-subtext text-xs flex-1">
            {conflict.files.length
              ? t('conflictingFilesCount', { count: conflict.files.length })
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
              {t('merge:continue')}
            </Button>
          )}
        </>
      ) : (
        <>
          <span className="text-red text-sm font-semibold">{t('rebaseConflict')}</span>
          <TruncatedText className="text-subtext text-xs flex-1">{t('rebasing')}</TruncatedText>
          <Button
            variant="secondary"
            onClick={() =>
              runGitAction(abortRebase, { title: t('abortRebase'), success: t('rebaseAborted') })
            }
          >
            {t('abortRebase')}
          </Button>
          <Button
            variant="primary"
            onClick={() =>
              runGitAction(continueRebase, {
                title: t('continueRebase'),
                success: t('rebaseContinued'),
              })
            }
          >
            {t('continueRebase')}
          </Button>
        </>
      )}
    </div>
  );
}
