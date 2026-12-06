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
    if (get().conflict) throw new ConflictError();
    throw err;
  }
  await get().refresh();
  if (get().conflict) throw new ConflictError();
  return result;
}

type ConflictSlice = Pick<RepoState, 'merge' | 'abortConflict' | 'concludeConflict'>;

export const createConflictSlice: RepoSlice<ConflictSlice> = (_set, get) => ({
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
      } finally {
        await get().refresh();
      }
    }),

  concludeConflict: async (kind, files) =>
    get().runOperation(() =>
      settleConflicts(get, async () => {
        await gitApi.concludeConflict(kind, files);
      }),
    ),
});
