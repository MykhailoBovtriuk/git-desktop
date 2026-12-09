import { gitApi } from '../../api/git-api';
import type { RepoState, RepoSlice } from './types';

export class ConflictError extends Error {
  constructor() {
    super('Stopped on conflicts');
    this.name = 'ConflictError';
  }
}

/**
 * Runs an operation that can stop on conflicts. git does not report that
 * reliably (a conflicted stash apply or pull exits as a success), so the
 * repository is read afterwards: conflicts there mean the operation stopped,
 * whatever it returned or threw.
 */
export async function settleConflicts<T>(get: () => RepoState, fn: () => Promise<T>): Promise<T> {
  let result: T;
  try {
    result = await fn();
  } catch (err) {
    await get().refresh();
    // Only files to resolve explain the failure; an operation merely waiting
    // to continue would otherwise hide git's own error.
    if (get().conflict?.files.length) throw new ConflictError();
    throw err;
  }
  await get().refresh();
  if (get().conflict) throw new ConflictError();
  return result;
}

export class ConflictMarkersError extends Error {
  constructor(readonly files: string[]) {
    super(`Conflict markers left in ${files.join(', ')}`);
    this.name = 'ConflictMarkersError';
  }
}

type ConflictSlice = Pick<
  RepoState,
  | 'poppedStash'
  | 'parkedStash'
  | 'merge'
  | 'abortConflict'
  | 'concludeConflict'
  | 'withStashedChanges'
>;

async function restoreParked(get: () => RepoState, set: (p: Partial<RepoState>) => void) {
  const sha = get().parkedStash;
  if (!sha) return;
  set({ parkedStash: null });
  await settleConflicts(get, async () => {
    set({ poppedStash: await gitApi.stashPopByHash(sha) });
  });
}

export const createConflictSlice: RepoSlice<ConflictSlice> = (set, get) => ({
  poppedStash: null,
  parkedStash: null,

  merge: async branch =>
    get().runOperation(() =>
      settleConflicts(get, async () => {
        await gitApi.merge(branch);
      }),
    ),

  abortConflict: async kind =>
    get().runOperation(async () => {
      try {
        await gitApi.abortConflict(kind);
        set({ poppedStash: null });
      } finally {
        await get().refresh();
      }
      await restoreParked(get, set);
    }),

  concludeConflict: async (kind, files) =>
    get().runOperation(() =>
      settleConflicts(get, async () => {
        const drop = kind === 'stash' ? get().poppedStash : null;
        const result = await gitApi.concludeConflict(kind, files, drop);
        if (kind === 'stash') set({ poppedStash: null });
        return result;
      }).then(async result => {
        await restoreParked(get, set);
        return result;
      }),
    ),

  withStashedChanges: async (label, op) =>
    get().runOperation(async () => {
      const before = await gitApi.getStashTop();
      await gitApi.stashSave(`Auto-stash before ${label}`);
      const after = await gitApi.getStashTop();
      set({ parkedStash: after && after !== before ? after : null });
      let result;
      try {
        result = await op();
      } catch (err) {
        // Stopped on conflicts: the changes come back once those are concluded or aborted.
        if (!(err instanceof ConflictError)) await restoreParked(get, set);
        throw err;
      }
      await restoreParked(get, set);
      return result;
    }),
});
