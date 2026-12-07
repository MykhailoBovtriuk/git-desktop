import { gitApi } from '../../api/git-api';
import type { RepoState, RepoSlice } from './types';
import { settleConflicts } from './conflict.slice';

type StashSlice = Pick<RepoState, 'stashSave' | 'stashApply' | 'stashPop' | 'stashDrop'>;

export const createStashSlice: RepoSlice<StashSlice> = (set, get) => ({
  stashSave: async (message, staged) =>
    get().runOperation(async () => {
      await gitApi.stashSave(message, staged);
      await get().loadStashes();
      await get().loadStatus();
    }),

  stashApply: async index =>
    get().runOperation(() =>
      settleConflicts(get, async () => {
        await gitApi.stashApply(index);
        set({ poppedStash: null });
      }),
    ),

  stashPop: async index =>
    get().runOperation(() =>
      settleConflicts(get, async () => {
        set({ poppedStash: await gitApi.stashPop(index) });
      }),
    ),

  stashDrop: async index =>
    get().runOperation(async () => {
      await gitApi.stashDrop(index);
      await get().loadStashes();
    }),
});
