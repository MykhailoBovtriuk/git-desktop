import { useEffect } from 'react';
import { fileKey, useFilesStore } from '../../stores/files-store';
import { useRepoStore } from '../../stores/repo-store';

export function useFilePreview() {
  const repoPath = useRepoStore(s => s.repoPath);
  // Replaced on every refresh, so files changed outside the app are read again.
  const status = useRepoStore(s => s.status);
  const sync = useFilesStore(s => s.sync);
  const loadFile = useFilesStore(s => s.loadFile);
  const path = useFilesStore(s => (s.repoPath === repoPath ? s.selected : null));
  const key = path === null ? null : fileKey(repoPath, path);
  const file = useFilesStore(s => (s.loaded?.key === key ? s.loaded?.file : undefined));
  const edit = useFilesStore(s => (key === null ? undefined : s.edits[key]));

  useEffect(() => {
    if (repoPath) void sync(repoPath).catch(() => {});
  }, [repoPath, status, sync]);

  useEffect(() => {
    if (path) void loadFile(path);
  }, [path, repoPath, status, loadFile]);

  return { path, file, edit };
}
