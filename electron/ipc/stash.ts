import { ipcMain } from 'electron';
import { GitContext } from '../git/context';
import * as stash from '../git/stash';
import {
  assertCommitHash,
  assertNonNegativeInteger,
  assertOptionalString,
  optionalBoolean,
} from '../ipc-validators';
import { wrapLogged, wrapRead } from './wrap';
import { noteConflicts } from './merge';

function stashDetail(index: unknown): string | undefined {
  return typeof index === 'number' ? `stash@{${index}}` : undefined;
}

export function registerStashHandlers(ctx: GitContext) {
  ipcMain.handle('git:get-stash-list', () =>
    wrapRead(ctx, 'stashes', () => stash.getStashList(ctx)),
  );

  ipcMain.handle(
    'git:stash-save',
    (_e, message?: string, staged?: boolean, includeUntracked?: boolean) =>
      wrapLogged('stash-save', ctx, message, () => {
        assertOptionalString(message, 'message');
        return stash.stashSave(
          ctx,
          message,
          optionalBoolean(staged, 'staged'),
          optionalBoolean(includeUntracked, 'includeUntracked'),
        );
      }),
  );

  ipcMain.handle('git:get-stash-top', () =>
    wrapRead(ctx, 'stash top', () => stash.getStashTop(ctx)),
  );

  ipcMain.handle('git:stash-apply', (_e, index: number) =>
    wrapLogged('stash-apply', ctx, stashDetail(index), () => {
      assertNonNegativeInteger(index, 'index');
      return noteConflicts(ctx, () => stash.stashApply(ctx, index));
    }),
  );

  ipcMain.handle('git:stash-pop', (_e, index: number) =>
    wrapLogged('stash-pop', ctx, stashDetail(index), () => {
      assertNonNegativeInteger(index, 'index');
      return noteConflicts(ctx, () => stash.stashPop(ctx, index));
    }),
  );

  ipcMain.handle('git:stash-pop-hash', (_e, sha: string) =>
    wrapLogged('stash-pop', ctx, sha, () => {
      assertCommitHash(sha, 'sha');
      return noteConflicts(ctx, () => stash.stashPopByHash(ctx, sha));
    }),
  );

  ipcMain.handle('git:stash-drop', (_e, index: number) =>
    wrapLogged('stash-drop', ctx, stashDetail(index), () => {
      assertNonNegativeInteger(index, 'index');
      return stash.stashDrop(ctx, index);
    }),
  );

  ipcMain.handle('git:get-stash-diff', (_e, index: number) =>
    wrapRead(ctx, stashDetail(index), async () => {
      assertNonNegativeInteger(index, 'index');
      return stash.getStashDiff(ctx, index);
    }),
  );
}
