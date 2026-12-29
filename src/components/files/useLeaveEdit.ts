import { useTranslation } from 'react-i18next';
import { editsIn, useFilesStore } from '../../stores/files-store';
import { useRepoStore } from '../../stores/repo-store';
import { useUiStore } from '../../stores/ui-store';
import { basenameFromPath } from '../../lib/basename';
import { useSaveFile } from './useSaveFile';

export function useLeaveEdit() {
  const { t } = useTranslation('files');
  const { write, refresh } = useSaveFile();

  /** Ends the edit of every file but `next`; false when the user chose to stay. */
  return async (next: string | null): Promise<boolean> => {
    const { repoPath } = useRepoStore.getState();
    for (const [path, edit] of editsIn(useFilesStore.getState().edits, repoPath)) {
      if (path === next) continue;
      if (edit.draft !== null) {
        let saving = false;
        const discard = await useUiStore.getState().requestConfirm({
          title: t('leaveTitle'),
          message: t('leaveMessage', { name: basenameFromPath(path) }),
          confirmLabel: t('discardConfirm'),
          danger: true,
          alternative: { label: t('save'), onChoose: () => (saving = true) },
        });
        if (!discard && !saving) return false;
        if (useRepoStore.getState().repoPath !== repoPath) return false;
        if (saving) {
          if (!(await write(path))) return false;
          void refresh();
          if (useRepoStore.getState().repoPath !== repoPath) return false;
        }
      }
      useFilesStore.getState().stopEdit(path);
    }
    return true;
  };
}
