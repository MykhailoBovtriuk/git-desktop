import { GitContext } from '../git/context';
import * as stash from '../git/stash';
import {
  assertCommitHash,
  assertNonNegativeInteger,
  assertOptionalString,
  optionalBoolean,
} from '../ipc-validators';
import { handle, wrapRead, wrapWrite } from './wrap';
import { noteConflicts } from '../git/conflicts';

function stashDetail(index: unknown): string | undefined {
  return typeof index === 'number' ? `stash@{${index}}` : undefined;
}

export function registerStashHandlers(ctx: GitContext) {
  handle('git:get-stash-list', () => wrapRead(ctx, 'stashes', () => stash.getStashList(ctx)));

  handle('git:stash-save', (_e, message: unknown, staged: unknown, includeUntracked: unknown) =>
    wrapWrite(
      'stash-save',
      ctx,
      message,
      async repo => {
        assertOptionalString(message, 'message');
        return stash.stashSave(
          repo,
          message,
          optionalBoolean(staged, 'staged'),
          optionalBoolean(includeUntracked, 'includeUntracked'),
        );
      },
      { multiStep: true },
    ),
  );

  handle('git:get-stash-top', () => wrapRead(ctx, 'stash top', () => stash.getStashTop(ctx)));

  handle('git:stash-apply', (_e, index: unknown) =>
    wrapWrite(
      'stash-apply',
      ctx,
      stashDetail(index),
      async repo => {
        assertNonNegativeInteger(index, 'index');
        return noteConflicts(repo, () => stash.stashApply(repo, index));
      },
      { multiStep: true },
    ),
  );

  handle('git:stash-pop', (_e, index: unknown) =>
    wrapWrite(
      'stash-pop',
      ctx,
      stashDetail(index),
      async repo => {
        assertNonNegativeInteger(index, 'index');
        return noteConflicts(repo, () => stash.stashPop(repo, index));
      },
      { multiStep: true },
    ),
  );

  handle('git:stash-pop-hash', (_e, sha: unknown) =>
    wrapWrite(
      'stash-pop',
      ctx,
      sha,
      async repo => {
        assertCommitHash(sha, 'sha');
        return noteConflicts(repo, () => stash.stashPopByHash(repo, sha));
      },
      { multiStep: true },
    ),
  );

  handle('git:stash-drop', (_e, index: unknown) =>
    wrapWrite('stash-drop', ctx, stashDetail(index), async repo => {
      assertNonNegativeInteger(index, 'index');
      return stash.stashDrop(repo, index);
    }),
  );

  handle('git:get-stash-diff', (_e, index: unknown, wholeFile: unknown) =>
    wrapRead(ctx, stashDetail(index), async () => {
      assertNonNegativeInteger(index, 'index');
      return stash.getStashDiff(ctx, index, optionalBoolean(wholeFile, 'wholeFile'));
    }),
  );
}
