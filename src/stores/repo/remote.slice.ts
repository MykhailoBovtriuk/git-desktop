import { gitApi } from '../../api/git-api';
import type { RepoState, RepoSlice } from './types';
import { settleConflicts } from './conflict.slice';

type RemoteSlice = Pick<RepoState, 'fetch' | 'pull' | 'push' | 'publishBranch'>;

export const createRemoteSlice: RepoSlice<RemoteSlice> = (_set, get) => ({
  fetch: async () =>
    get().runOperation(async () => {
      await gitApi.fetch();
      await get().refresh();
    }),

  pull: async () => get().runOperation(() => settleConflicts(get, () => gitApi.pull())),

  push: async () =>
    get().runOperation(async () => {
      await gitApi.push();
      await get().refresh();
    }),

  publishBranch: async () =>
    get().runOperation(async () => {
      const branch = get().currentBranch;
      if (!branch) throw new Error('No current branch to publish');
      await gitApi.pushSetUpstream('origin', branch);
      await get().refresh();
    }),
});
