import { GitContext } from '../git/context';
import * as stash from '../git/stash';
import {
  assertCommitHash,
  assertNonNegativeInteger,
  assertOptionalString,
  optionalBoolean,
} from '../ipc-validators';
import { handle, wrapLogged, wrapRead } from './wrap';
import { noteConflicts } from '../git/conflicts';

function stashDetail(index: unknown): string | undefined {
  return typeof index === 'number' ? `stash@{${index}}` : undefined;
}

export function registerStashHandlers(ctx: GitContext) {
  handle('git:get-stash-list', () => wrapRead(ctx, 'stashes', () => stash.getStashList(ctx)));

  handle('git:stash-save', (_e, message: unknown, staged: unknown, includeUntracked: unknown) =>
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

  handle('git:get-stash-top', () => wrapRead(ctx, 'stash top', () => stash.getStashTop(ctx)));

  handle('git:stash-apply', (_e, index: unknown) =>
    wrapLogged('stash-apply', ctx, stashDetail(index), () => {
      assertNonNegativeInteger(index, 'index');
      return noteConflicts(ctx, () => stash.stashApply(ctx, index));
    }),
  );

  handle('git:stash-pop', (_e, index: unknown) =>
    wrapLogged('stash-pop', ctx, stashDetail(index), () => {
      assertNonNegativeInteger(index, 'index');
      return noteConflicts(ctx, () => stash.stashPop(ctx, index));
    }),
  );

  handle('git:stash-pop-hash', (_e, sha: unknown) =>
    wrapLogged('stash-pop', ctx, sha, () => {
      assertCommitHash(sha, 'sha');
      return noteConflicts(ctx, () => stash.stashPopByHash(ctx, sha));
    }),
  );

  handle('git:stash-drop', (_e, index: unknown) =>
    wrapLogged('stash-drop', ctx, stashDetail(index), () => {
      assertNonNegativeInteger(index, 'index');
      return stash.stashDrop(ctx, index);
    }),
  );

  handle('git:get-stash-diff', (_e, index: unknown) =>
    wrapRead(ctx, stashDetail(index), async () => {
      assertNonNegativeInteger(index, 'index');
      return stash.getStashDiff(ctx, index);
    }),
  );
}
