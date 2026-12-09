import { ipcMain } from 'electron';
import { GitContext } from '../git/context';
import * as merge from '../git/merge';
import * as conflicts from '../git/conflicts';
import type { ConflictKind, ConflictSide } from '../../src/types';
import {
  assertString,
  assertBranchName,
  assertStringArray,
  assertCommitHash,
} from '../ipc-validators';
import { wrapLogged, wrapRead } from './wrap';
import { markCurrent } from '../log/git-logger';

function assertConflictKind(value: unknown): asserts value is ConflictKind {
  if (!conflicts.CONFLICT_KINDS.includes(value as ConflictKind)) {
    throw new Error('Invalid conflict kind');
  }
}

// git reports a stopped stash apply or pull on stdout with no stderr, which
// simple-git takes for success: the log entry would otherwise say so too.
export async function noteConflicts<T>(ctx: GitContext, run: () => Promise<T>): Promise<T> {
  const result = await run();
  const state = await conflicts.getConflictState(ctx).catch(() => null);
  if (state) {
    markCurrent({
      status: 'warning',
      error: `Stopped on conflicts in ${state.files.length} file(s): ${state.files.map(f => f.path).join(', ')}`,
    });
  }
  return result;
}

export function registerMergeHandlers(ctx: GitContext) {
  ipcMain.handle('git:merge', (_e, branch: string) =>
    wrapLogged('merge', ctx, branch, () => {
      assertBranchName(branch, 'branch');
      return noteConflicts(ctx, () => merge.merge(ctx, branch));
    }),
  );

  ipcMain.handle('git:get-conflict-state', () =>
    wrapRead(ctx, 'conflicts', () => conflicts.getConflictState(ctx)),
  );

  ipcMain.handle('git:abort-conflict', (_e, kind: ConflictKind) =>
    wrapLogged('merge-abort', ctx, kind, () => {
      assertConflictKind(kind);
      return conflicts.abortConflict(ctx, kind);
    }),
  );

  ipcMain.handle(
    'git:conclude-conflict',
    (_e, kind: ConflictKind, files: string[], dropStash: string | null) =>
      wrapLogged('merge-conclude', ctx, kind, () => {
        assertConflictKind(kind);
        // Empty when the banner finishes an operation whose files were all resolved.
        if (!Array.isArray(files)) throw new Error('Invalid argument: files must be an array');
        if (files.length) assertStringArray(files, 'files');
        if (dropStash !== null) assertCommitHash(dropStash, 'dropStash');
        return conflicts.concludeConflict(ctx, kind, files, dropStash);
      }),
  );

  ipcMain.handle('git:files-with-conflict-markers', (_e, paths: string[]) =>
    wrapRead(ctx, 'conflict markers', () => {
      assertStringArray(paths, 'paths');
      return conflicts.filesWithConflictMarkers(ctx, paths);
    }),
  );

  ipcMain.handle('git:resolve-with', (_e, filePath: string, side: ConflictSide) =>
    wrapLogged('resolve', ctx, `${filePath} (${side})`, () => {
      assertString(filePath, 'filePath');
      if (side !== 'ours' && side !== 'theirs') throw new Error('Invalid conflict side');
      return conflicts.resolveWith(ctx, filePath, side);
    }),
  );

  ipcMain.handle('git:is-merging', () => wrapRead(ctx, 'merge state', () => merge.isMerging(ctx)));

  ipcMain.handle('git:get-merge-message', () =>
    wrapRead(ctx, 'merge message', () => merge.getMergeMessage(ctx)),
  );

  ipcMain.handle('git:mark-resolved', (_e, filePath: string) =>
    wrapLogged('resolve', ctx, filePath, () => {
      assertString(filePath, 'filePath');
      return merge.markResolved(ctx, filePath);
    }),
  );
}
