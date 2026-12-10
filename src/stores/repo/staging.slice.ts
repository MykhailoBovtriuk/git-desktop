import { gitApi } from '../../api/git-api';
import type { RepoState, RepoSlice } from './types';
import { ConflictMarkersError } from '../../lib/repo-errors';

type StagingSlice = Pick<
  RepoState,
  'stageFiles' | 'unstageFiles' | 'stageHunk' | 'unstageHunk' | 'discardChanges' | 'commit'
>;

export const createStagingSlice: RepoSlice<StagingSlice> = (_set, get) => ({
  // Staging a conflicted file is how git marks it resolved; with markers
  // still in it, they would go into the next commit.
  stageFiles: async paths => {
    const marked = get().conflict ? await gitApi.filesWithConflictMarkers(paths) : [];
    const rest = paths.filter(p => !marked.includes(p));
    if (rest.length) await gitApi.stageFiles(rest);
    await get().loadStatus();
    if (marked.length) throw new ConflictMarkersError(marked);
  },

  unstageFiles: async paths => {
    await gitApi.unstageFiles(paths);
    await get().loadStatus();
  },

  stageHunk: async patch =>
    get().runOperation(async () => {
      await gitApi.applyPatch(patch, { cached: true });
      await get().loadStatus();
    }),

  unstageHunk: async patch =>
    get().runOperation(async () => {
      await gitApi.applyPatch(patch, { cached: true, reverse: true });
      await get().loadStatus();
    }),

  discardChanges: async paths => {
    await gitApi.discardChanges(paths);
    await get().loadStatus();
  },

  commit: async message =>
    get().runOperation(async () => {
      await gitApi.commit(message);
      await get().refresh();
    }),
});
