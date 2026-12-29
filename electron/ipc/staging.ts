import { GitContext } from '../git/context';
import * as status from '../git/status';
import { assertString, assertStringArray, optionalBoolean } from '../ipc-validators';
import { handle, wrapWrite } from './wrap';

function pathsDetail(paths: unknown): string | undefined {
  if (!Array.isArray(paths) || paths.length === 0) return undefined;
  return paths.length === 1 ? String(paths[0]) : `${paths.length} files`;
}

export function registerStagingHandlers(ctx: GitContext) {
  handle('git:stage-files', (_e, paths: unknown) =>
    wrapWrite('stage', ctx, pathsDetail(paths), async repo => {
      assertStringArray(paths, 'paths');
      return status.stageFiles(repo, paths);
    }),
  );

  handle('git:unstage-files', (_e, paths: unknown) =>
    wrapWrite('unstage', ctx, pathsDetail(paths), async repo => {
      assertStringArray(paths, 'paths');
      return status.unstageFiles(repo, paths);
    }),
  );

  handle('git:discard-changes', (_e, paths: unknown) =>
    wrapWrite('discard', ctx, pathsDetail(paths), async repo => {
      assertStringArray(paths, 'paths');
      return status.discardChanges(repo, paths);
    }),
  );

  handle('git:restore-to-commit', (_e, filePath: unknown) =>
    wrapWrite('discard', ctx, filePath, async repo => {
      assertString(filePath, 'filePath');
      return status.restoreToCommit(repo, filePath);
    }),
  );

  handle('git:commit', (_e, message: unknown) =>
    wrapWrite('commit', ctx, message, async repo => {
      assertString(message, 'message');
      return status.commit(repo, message);
    }),
  );

  handle('git:apply-patch', (_e, patch: unknown, opts: unknown) => {
    const { cached, reverse } = (opts ?? {}) as { cached?: unknown; reverse?: unknown };
    return wrapWrite(
      cached !== true ? 'discard' : reverse === true ? 'unstage' : 'stage',
      ctx,
      undefined,
      async repo => {
        assertString(patch, 'patch');
        return status.applyPatch(repo, patch, {
          cached: optionalBoolean(cached, 'cached'),
          reverse: optionalBoolean(reverse, 'reverse'),
        });
      },
    );
  });
}
