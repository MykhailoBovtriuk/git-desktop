import { gitApi } from '../../api/git-api';
import type { RepoState, RepoSlice } from './types';
import { ConflictMarkersError } from '../../lib/repo-errors';

type StagingSlice = Pick<
  RepoState,
  | 'stageFiles'
  | 'unstageFiles'
  | 'stageHunk'
  | 'unstageHunk'
  | 'discardChanges'
  | 'restoreToCommit'
  | 'commit'
>;

// Another operation ending while the status loads makes the store drop it; with
// two quick stages, the second file would stay shown as unstaged.
async function loadSettledStatus(get: () => RepoState): Promise<void> {
  let started: number;
  do {
    started = get().epoch;
    await get().loadStatus();
  } while (get().epoch !== started);
}

export const createStagingSlice: RepoSlice<StagingSlice> = (_set, get) => ({
  // Staging a conflicted file is how git marks it resolved; with markers
  // still in it, they would go into the next commit.
  stageFiles: async paths =>
    get().runOperation(async () => {
      const marked = get().conflict ? await gitApi.filesWithConflictMarkers(paths) : [];
      const rest = paths.filter(p => !marked.includes(p));
      if (rest.length) await gitApi.stageFiles(rest);
      await loadSettledStatus(get);
      if (marked.length) throw new ConflictMarkersError(marked);
    }),

  unstageFiles: async paths =>
    get().runOperation(async () => {
      await gitApi.unstageFiles(paths);
      await loadSettledStatus(get);
    }),

  stageHunk: async patch =>
    get().runOperation(async () => {
      await gitApi.applyPatch(patch, { cached: true });
      await loadSettledStatus(get);
    }),

  unstageHunk: async patch =>
    get().runOperation(async () => {
      await gitApi.applyPatch(patch, { cached: true, reverse: true });
      await loadSettledStatus(get);
    }),

  discardChanges: async paths =>
    get().runOperation(async () => {
      await gitApi.discardChanges(paths);
      await loadSettledStatus(get);
    }),

  restoreToCommit: async path =>
    get().runOperation(async () => {
      await gitApi.restoreToCommit(path);
      await loadSettledStatus(get);
    }),

  commit: async message =>
    get().runOperation(async () => {
      await gitApi.commit(message);
      await get().refresh();
    }),
});
