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
import { handle, wrapRead, wrapWrite } from './wrap';

function assertConflictKind(value: unknown): asserts value is ConflictKind {
  if (!conflicts.CONFLICT_KINDS.includes(value as ConflictKind)) {
    throw new Error('Invalid conflict kind');
  }
}

export function registerMergeHandlers(ctx: GitContext) {
  handle('git:merge', (_e, branch: unknown) =>
    wrapWrite(
      'merge',
      ctx,
      branch,
      async repo => {
        assertBranchName(branch, 'branch');
        return conflicts.noteConflicts(repo, () => merge.merge(repo, branch));
      },
      { multiStep: true },
    ),
  );

  handle('git:get-conflict-state', () =>
    wrapRead(ctx, 'conflicts', () => conflicts.getConflictState(ctx)),
  );

  handle('git:abort-conflict', (_e, kind: unknown) =>
    wrapWrite('merge-abort', ctx, kind, async repo => {
      assertConflictKind(kind);
      return conflicts.abortConflict(repo, kind);
    }),
  );

  handle('git:conclude-conflict', (_e, kind: unknown, files: unknown, dropStash: unknown) =>
    wrapWrite(
      'merge-conclude',
      ctx,
      kind,
      async repo => {
        assertConflictKind(kind);
        // Empty when the banner finishes an operation whose files were all resolved.
        if (!Array.isArray(files)) throw new Error('Invalid argument: files must be an array');
        if (files.length) assertStringArray(files, 'files');
        if (dropStash !== null) assertCommitHash(dropStash, 'dropStash');
        return conflicts.concludeConflict(repo, kind, files, dropStash);
      },
      { multiStep: true },
    ),
  );

  handle('git:files-with-conflict-markers', (_e, paths: unknown) =>
    wrapRead(ctx, 'conflict markers', () => {
      assertStringArray(paths, 'paths');
      return conflicts.filesWithConflictMarkers(ctx, paths);
    }),
  );

  handle('git:resolve-with', (_e, filePath: unknown, side: unknown) =>
    wrapWrite('resolve', ctx, `${filePath} (${side})`, async repo => {
      assertString(filePath, 'filePath');
      if (side !== 'ours' && side !== 'theirs') throw new Error('Invalid conflict side');
      return conflicts.resolveWith(repo, filePath, side);
    }),
  );

  handle('git:get-merge-message', () =>
    wrapRead(ctx, 'merge message', () => merge.getMergeMessage(ctx)),
  );

  handle('git:mark-resolved', (_e, filePath: unknown) =>
    wrapWrite('resolve', ctx, filePath, async repo => {
      assertString(filePath, 'filePath');
      return merge.markResolved(repo, filePath);
    }),
  );
}
