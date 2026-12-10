import { GitContext } from '../git/context';
import * as merge from '../git/merge';
import * as conflicts from '../git/conflicts';
import type { ConflictKind } from '../../src/types';
import {
  assertString,
  assertBranchName,
  assertStringArray,
  assertCommitHash,
} from '../ipc-validators';
import { handle, wrapLogged, wrapRead } from './wrap';

function assertConflictKind(value: unknown): asserts value is ConflictKind {
  if (!conflicts.CONFLICT_KINDS.includes(value as ConflictKind)) {
    throw new Error('Invalid conflict kind');
  }
}

export function registerMergeHandlers(ctx: GitContext) {
  handle('git:merge', (_e, branch: unknown) =>
    wrapLogged('merge', ctx, branch, () => {
      assertBranchName(branch, 'branch');
      return conflicts.noteConflicts(ctx, () => merge.merge(ctx, branch));
    }),
  );

  handle('git:get-conflict-state', () =>
    wrapRead(ctx, 'conflicts', () => conflicts.getConflictState(ctx)),
  );

  handle('git:abort-conflict', (_e, kind: unknown) =>
    wrapLogged('merge-abort', ctx, kind, () => {
      assertConflictKind(kind);
      return conflicts.abortConflict(ctx, kind);
    }),
  );

  handle('git:conclude-conflict', (_e, kind: unknown, files: unknown, dropStash: unknown) =>
    wrapLogged('merge-conclude', ctx, kind, () => {
      assertConflictKind(kind);
      // Empty when the banner finishes an operation whose files were all resolved.
      if (!Array.isArray(files)) throw new Error('Invalid argument: files must be an array');
      if (files.length) assertStringArray(files, 'files');
      if (dropStash !== null) assertCommitHash(dropStash, 'dropStash');
      return conflicts.concludeConflict(ctx, kind, files, dropStash);
    }),
  );

  handle('git:files-with-conflict-markers', (_e, paths: unknown) =>
    wrapRead(ctx, 'conflict markers', () => {
      assertStringArray(paths, 'paths');
      return conflicts.filesWithConflictMarkers(ctx, paths);
    }),
  );

  handle('git:resolve-with', (_e, filePath: unknown, side: unknown) =>
    wrapLogged('resolve', ctx, `${filePath} (${side})`, () => {
      assertString(filePath, 'filePath');
      if (side !== 'ours' && side !== 'theirs') throw new Error('Invalid conflict side');
      return conflicts.resolveWith(ctx, filePath, side);
    }),
  );

  handle('git:get-merge-message', () =>
    wrapRead(ctx, 'merge message', () => merge.getMergeMessage(ctx)),
  );

  handle('git:mark-resolved', (_e, filePath: unknown) =>
    wrapLogged('resolve', ctx, filePath, () => {
      assertString(filePath, 'filePath');
      return merge.markResolved(ctx, filePath);
    }),
  );
}
