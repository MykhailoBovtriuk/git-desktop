import { useTranslation } from 'react-i18next';
import type { TFunction } from 'i18next';
import { useShallow } from 'zustand/react/shallow';
import { useRepoStore } from '../../stores/repo-store';
import { useUiStore } from '../../stores/ui-store';
import { showErrorToast } from '../../stores/error-toast';
import { useGitAction } from '../../hooks/use-git-action';
import type { ConcludeResult, ConflictState, Toast } from '../../types';

// Not the file list: it shrinks as files are resolved, and the modal would come back.
export const conflictKey = (c: ConflictState) => [c.kind, c.ours, c.theirs].join('\0');

export function concludedToast(
  t: TFunction,
  conflict: ConflictState,
  result: ConcludeResult,
): Omit<Toast, 'id'> {
  const k = `kinds.${conflict.kind}`;
  const names = { ours: conflict.ours, theirs: conflict.theirs };
  if (result.skipped) {
    return { variant: 'info', title: t('skipped'), message: t('skippedMessage', names) };
  }
  return {
    variant: 'success',
    title: t(`${k}.done`),
    message: result.stashDropped ? t('stashDropped') : t(`${k}.doneMessage`, names),
  };
}

export function useConflictBannerShown() {
  const { rebasing, conflict } = useRepoStore(
    useShallow(s => ({ rebasing: s.rebasing, conflict: s.conflict })),
  );
  const deferredConflict = useUiStore(s => s.deferredConflict);
  if (rebasing || !conflict) return rebasing;
  return conflict.files.length === 0 || deferredConflict === conflictKey(conflict);
}

export function useConflictActions(conflict: ConflictState | null) {
  const { t } = useTranslation('merge');
  const { abortConflict, concludeConflict } = useRepoStore(
    useShallow(s => ({ abortConflict: s.abortConflict, concludeConflict: s.concludeConflict })),
  );
  const runGitAction = useGitAction();
  const { setActiveView, setActiveMergeFile, addToast } = useUiStore(
    useShallow(s => ({
      setActiveView: s.setActiveView,
      setActiveMergeFile: s.setActiveMergeFile,
      addToast: s.addToast,
    })),
  );

  const abort = async () => {
    if (!conflict) return;
    const k = `kinds.${conflict.kind}`;
    try {
      await abortConflict(conflict.kind);
      addToast({
        variant: 'info',
        title: t(`${k}.aborted`),
        message: t(`${k}.abortedMessage`, { ours: conflict.ours, theirs: conflict.theirs }),
      });
    } catch (err: unknown) {
      showErrorToast(t('abortFailed'), err);
    }
  };

  const resolve = () => {
    if (!conflict?.files.length) return;
    setActiveMergeFile(conflict.files[0].path);
    setActiveView('merge-editor');
  };

  const finish = async () => {
    if (!conflict) return;
    let result: ConcludeResult = { stashDropped: false, skipped: false };
    const ok = await runGitAction(
      async () => {
        result = await concludeConflict(conflict.kind, []);
      },
      { title: t('common:error') },
    );
    if (ok) addToast(concludedToast(t, conflict, result));
  };

  return { abort, resolve, finish };
}
