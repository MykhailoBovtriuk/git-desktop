import { gitApi } from '../../api/git-api';
import type { RepoState, RepoSlice } from './types';
import { settleConflicts } from './conflict.slice';
import { classifyGitError } from '../../lib/git-error-mapper';

export class DivergentPullError extends Error {
  constructor() {
    super('Pull needs a merge or rebase choice');
    this.name = 'DivergentPullError';
  }
}

type RemoteSlice = Pick<
  RepoState,
  'divergentPull' | 'fetch' | 'pull' | 'pullWith' | 'cancelDivergentPull' | 'push' | 'publishBranch'
>;

export const createRemoteSlice: RepoSlice<RemoteSlice> = (set, get) => ({
  divergentPull: false,

  fetch: async () =>
    get().runOperation(async () => {
      await gitApi.fetch();
      await get().refresh();
    }),

  pull: async () =>
    get().runOperation(async () => {
      try {
        return await settleConflicts(get, () => gitApi.pull());
      } catch (err) {
        if (classifyGitError(err).kind !== 'divergent') throw err;
        set({ divergentPull: true });
        throw new DivergentPullError();
      }
    }),

  pullWith: async (mode, remember) =>
    get().runOperation(async () => {
      set({ divergentPull: false });
      if (remember) await gitApi.setPullRebase(mode === 'rebase');
      return settleConflicts(get, () => gitApi.pull(mode));
    }),

  cancelDivergentPull: () => set({ divergentPull: false }),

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
