import type { GitStatus } from '../../types';
import { editsIn, type FileEdit } from '../../stores/files-store';

/** Files that differ from the last commit or have unsaved text, with every folder above them. */
export function changedPaths(
  status: GitStatus,
  edits: Record<string, FileEdit>,
  repoPath: string | null,
): Set<string> {
  // Deleted files are not in the tree: a dot would lead to a folder with nothing marked in it.
  const files = [...status.staged, ...status.unstaged]
    .filter(f => f.status !== 'D')
    .map(f => f.path.replace(/\/$/, ''));
  for (const [path, edit] of editsIn(edits, repoPath)) {
    if (edit.draft !== null) files.push(path);
  }

  const changed = new Set<string>();
  for (const file of files) {
    let path = file;
    while (path && !changed.has(path)) {
      changed.add(path);
      path = path.slice(0, Math.max(0, path.lastIndexOf('/')));
    }
  }
  return changed;
}
