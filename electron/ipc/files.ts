import { GitContext } from '../git/context';
import * as files from '../git/files';
import { assertString } from '../ipc-validators';
import { handle, wrapLogged, QUIET } from './wrap';

export function registerFileHandlers(ctx: GitContext) {
  handle('git:read-file', (_e, p: unknown) =>
    wrapLogged(
      'read-file',
      ctx,
      p,
      async () => {
        assertString(p, 'path');
        return files.readFile(ctx, p);
      },
      QUIET,
    ),
  );

  handle('git:write-file', (_e, p: unknown, c: unknown) =>
    wrapLogged('write-file', ctx, p, async () => {
      assertString(p, 'path');
      if (typeof c !== 'string') throw new Error('Invalid argument: content must be a string');
      return files.writeFile(ctx, p, c);
    }),
  );
}
