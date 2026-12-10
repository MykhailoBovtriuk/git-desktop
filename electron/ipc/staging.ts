import { GitContext } from '../git/context';
import * as status from '../git/status';
import { assertString, assertStringArray, optionalBoolean } from '../ipc-validators';
import { handle, wrapLogged } from './wrap';

function pathsDetail(paths: unknown): string | undefined {
  if (!Array.isArray(paths) || paths.length === 0) return undefined;
  return paths.length === 1 ? String(paths[0]) : `${paths.length} files`;
}

export function registerStagingHandlers(ctx: GitContext) {
  handle('git:stage-files', (_e, paths: unknown) =>
    wrapLogged('stage', ctx, pathsDetail(paths), () => {
      assertStringArray(paths, 'paths');
      return status.stageFiles(ctx, paths);
    }),
  );

  handle('git:unstage-files', (_e, paths: unknown) =>
    wrapLogged('unstage', ctx, pathsDetail(paths), () => {
      assertStringArray(paths, 'paths');
      return status.unstageFiles(ctx, paths);
    }),
  );

  handle('git:discard-changes', (_e, paths: unknown) =>
    wrapLogged('discard', ctx, pathsDetail(paths), () => {
      assertStringArray(paths, 'paths');
      return status.discardChanges(ctx, paths);
    }),
  );

  handle('git:commit', (_e, message: unknown) =>
    wrapLogged('commit', ctx, message, () => {
      assertString(message, 'message');
      return status.commit(ctx, message);
    }),
  );

  handle('git:apply-patch', (_e, patch: unknown, opts: unknown) => {
    const { cached, reverse } = (opts ?? {}) as { cached?: unknown; reverse?: unknown };
    return wrapLogged(
      cached !== true ? 'discard' : reverse === true ? 'unstage' : 'stage',
      ctx,
      undefined,
      async () => {
        assertString(patch, 'patch');
        return status.applyPatch(ctx, patch, {
          cached: optionalBoolean(cached, 'cached'),
          reverse: optionalBoolean(reverse, 'reverse'),
        });
      },
    );
  });
}
