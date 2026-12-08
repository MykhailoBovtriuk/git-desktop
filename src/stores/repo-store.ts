import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import i18n from 'i18next';
import { getLocalStorage } from '../lib/storage';
import { basenameFromPath } from '../lib/basename';
import { showErrorToast } from './error-toast';
import type { RepoState } from './repo/types';
import { createLifecycleSlice } from './repo/lifecycle.slice';
import { createLoadersSlice } from './repo/loaders.slice';
import { createStagingSlice } from './repo/staging.slice';
import { createRemoteSlice } from './repo/remote.slice';
import { createBranchesSlice } from './repo/branches.slice';
import { createCheckoutSlice } from './repo/checkout.slice';
import { createConflictSlice } from './repo/conflict.slice';
import { createRebaseSlice } from './repo/rebase.slice';
import { createStashSlice } from './repo/stash.slice';

export { LOG_PAGE_SIZE } from './repo/types';
export { CheckoutConflictError } from './repo/checkout.slice';
export { ConflictError, ConflictMarkersError } from './repo/conflict.slice';
export { DivergentPullError } from './repo/remote.slice';
export type { RepoState } from './repo/types';

export const useRepoStore = create<RepoState>()(
  persist(
    (set, get) => ({
      ...createLifecycleSlice(set, get),
      ...createLoadersSlice(set, get),
      ...createStagingSlice(set, get),
      ...createRemoteSlice(set, get),
      ...createBranchesSlice(set, get),
      ...createCheckoutSlice(set, get),
      ...createConflictSlice(set, get),
      ...createRebaseSlice(set, get),
      ...createStashSlice(set, get),
    }),
    {
      name: 'git-desktop-repo',
      storage: createJSONStorage(() => getLocalStorage()),
      partialize: s => ({ repoPath: s.repoPath, recentRepos: s.recentRepos }),
      onRehydrateStorage: () => state => {
        if (!state) return;
        // Older builds saved other shapes here; anything but a path would
        // crash every screen that shows a repository name.
        const isPath = (v: unknown): v is string => typeof v === 'string' && v !== '';
        const recent: unknown = state.recentRepos;
        state.recentRepos = Array.isArray(recent) ? recent.filter(isPath) : [];
        if (!isPath(state.repoPath)) {
          state.repoPath = null;
          return;
        }
        const path = state.repoPath;
        setTimeout(() => {
          useRepoStore
            .getState()
            .openRepo(path)
            .catch((err: unknown) => {
              useRepoStore.setState({ repoPath: null });
              showErrorToast(i18n.t('repo:reopenFailed', { name: basenameFromPath(path) }), err);
            });
        }, 0);
      },
    },
  ),
);
