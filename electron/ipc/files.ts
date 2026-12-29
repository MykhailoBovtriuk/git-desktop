import { GitContext } from '../git/context';
import * as files from '../git/files';
import { assertString } from '../ipc-validators';
import { handle, wrapLogged, wrapRead, QUIET } from './wrap';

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

  handle('git:list-dir', (_e, dir: unknown) =>
    wrapRead(ctx, `folder ${dir}`, async () => {
      if (typeof dir !== 'string') throw new Error('Invalid argument: dir must be a string');
      return files.listDir(ctx, dir);
    }),
  );

  handle('git:preview-file', (_e, p: unknown) =>
    wrapRead(ctx, `file ${p}`, async () => {
      assertString(p, 'path');
      return files.previewFile(ctx, p);
    }),
  );

  handle('git:read-committed', (_e, p: unknown) =>
    wrapRead(ctx, `committed ${p}`, async () => {
      assertString(p, 'path');
      return files.readCommitted(ctx, p);
    }),
  );
}
