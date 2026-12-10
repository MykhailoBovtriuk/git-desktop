import { gitApi } from '../../api/git-api';
import type { RepoState, RepoSlice } from './types';
import { settleConflicts } from './conflict.slice';

type RebaseSlice = Pick<RepoState, 'rebase'>;

export const createRebaseSlice: RepoSlice<RebaseSlice> = (_set, get) => ({
  rebase: async branch =>
    get().runOperation(() =>
      settleConflicts(get, async () => {
        await gitApi.rebase(branch);
      }),
    ),
});
