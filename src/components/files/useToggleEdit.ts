import { useTranslation } from 'react-i18next';
import { fileKey, useFilesStore } from '../../stores/files-store';
import { useUiStore } from '../../stores/ui-store';
import { useLeaveEdit } from './useLeaveEdit';

export function useToggleEdit() {
  const { t } = useTranslation('files');
  const leaveEdit = useLeaveEdit();

  return async (path: string) => {
    const files = useFilesStore.getState();
    const ui = useUiStore.getState();
    const edit = files.edits[fileKey(files.repoPath, path)];
    if (!(await leaveEdit(edit ? null : path)) || edit) return;

    files.select(path);
    const file = await files.loadFile(path);
    const now = useFilesStore.getState();
    if (now.repoPath !== files.repoPath || now.selected !== path) return;
    // Anything but text explains itself in the viewer.
    if (file.kind !== 'text') return;
    if (file.utf8) files.startEdit(path);
    else ui.addToast({ variant: 'error', title: t('edit'), message: t('notUtf8') });
  };
}
