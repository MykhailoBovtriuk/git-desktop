import { useTranslation } from 'react-i18next';
import { useFilesStore } from '../../stores/files-store';
import { useRepoStore } from '../../stores/repo-store';
import { useUiStore } from '../../stores/ui-store';
import { showErrorToast } from '../../stores/error-toast';
import { useBusy } from '../../hooks/use-busy';
import { basenameFromPath } from '../../lib/basename';

export function useSaveFile() {
  const { t } = useTranslation('files');
  const [saving, track] = useBusy();

  const write = async (path: string): Promise<boolean> => {
    const confirmOverwrite = () =>
      useUiStore.getState().requestConfirm({
        title: t('changedTitle'),
        message: t('changedMessage', { name: basenameFromPath(path) }),
        confirmLabel: t('overwrite'),
        danger: true,
      });
    try {
      return await useFilesStore.getState().save(path, confirmOverwrite);
    } catch (err) {
      showErrorToast(t('saveFailed'), err);
      return false;
    }
  };

  const refresh = async () => {
    // An empty operation: a refresh already under way may have read the old status.
    const repo = useRepoStore.getState();
    await repo.runOperation(async () => {});
    await repo.refresh();
  };

  const save = (path: string) =>
    track(async () => {
      if (await write(path)) await refresh();
    });

  const revert = async (path: string) => {
    const ok = await useUiStore.getState().requestConfirm({
      title: t('discardTitle'),
      message: t('discardMessage', { name: basenameFromPath(path) }),
      confirmLabel: t('discardConfirm'),
      danger: true,
    });
    if (ok) useFilesStore.getState().revert(path);
  };

  const restore = (path: string, isNew: boolean) =>
    track(async () => {
      const { repoPath } = useRepoStore.getState();
      const ok = await useUiStore.getState().requestConfirm({
        title: t('revertTitle'),
        message: t(isNew ? 'restoreNewMessage' : 'restoreMessage', {
          name: basenameFromPath(path),
        }),
        confirmLabel: t('revert'),
        danger: true,
      });
      if (!ok || useRepoStore.getState().repoPath !== repoPath) return;
      try {
        await useRepoStore.getState().restoreToCommit(path);
        useFilesStore.getState().stopEdit(path);
      } catch (err) {
        showErrorToast(t('revertFailed'), err);
      }
    });

  return { saving, write, refresh, save, revert, restore };
}
