import { GitContext } from '../git/context';
import * as history from '../git/history';
import * as status from '../git/status';
import { assertString, assertCommitHash, optionalBoolean } from '../ipc-validators';

import { handle, wrapRead } from './wrap';

const ignoreWhitespace = (value: unknown) => optionalBoolean(value, 'ignoreWhitespace');
const wholeFile = (value: unknown) => optionalBoolean(value, 'wholeFile');

export function registerDiffHandlers(ctx: GitContext) {
  handle('git:get-commit-diff', (_e, hash: unknown) =>
    wrapRead(ctx, `commit ${String(hash).slice(0, 7)}`, async () => {
      assertCommitHash(hash, 'hash');
      return history.getCommitDiff(ctx, hash);
    }),
  );

  handle('git:get-file-diff', (_e, hash: unknown, filePath: unknown, ws: unknown, whole: unknown) =>
    wrapRead(ctx, `diff ${String(hash).slice(0, 7)} ${filePath}`, async () => {
      assertCommitHash(hash, 'hash');
      assertString(filePath, 'filePath');
      return history.getFileDiff(ctx, hash, filePath, ignoreWhitespace(ws), wholeFile(whole));
    }),
  );

  handle('git:get-working-diff', (_e, filePath: unknown, ws: unknown, whole: unknown) =>
    wrapRead(ctx, `diff ${filePath}`, async () => {
      assertString(filePath, 'filePath');
      return status.getWorkingDiff(ctx, filePath, ignoreWhitespace(ws), wholeFile(whole));
    }),
  );

  handle('git:get-staged-diff', (_e, filePath: unknown, ws: unknown, whole: unknown) =>
    wrapRead(ctx, `staged diff ${filePath}`, async () => {
      assertString(filePath, 'filePath');
      return status.getStagedDiff(ctx, filePath, ignoreWhitespace(ws), wholeFile(whole));
    }),
  );
}
