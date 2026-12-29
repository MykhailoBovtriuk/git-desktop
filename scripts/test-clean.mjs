// Runs the tests that drive real git under a home whose git config is set the way users and
// Git for Windows often set it, so a test that silently depends on git defaults fails here
// instead of on one CI runner. A script rather than an npm one-liner so it runs on Windows.
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const home = fs.mkdtempSync(path.join(os.tmpdir(), 'git-desktop-clean-home-'));
fs.writeFileSync(
  path.join(home, '.gitconfig'),
  '[pull]\n\trebase = false\n[core]\n\tautocrlf = true\n[init]\n\tdefaultBranch = master\n[merge]\n\tconflictStyle = diff3\n',
);
const env = {
  ...process.env,
  HOME: home,
  USERPROFILE: home,
  XDG_CONFIG_HOME: path.join(home, '.config'),
  GIT_CONFIG_NOSYSTEM: '1',
};
delete env.GIT_CONFIG_GLOBAL;

const result = spawnSync(
  'npx',
  [
    'vitest',
    'run',
    'tests/git-conflicts.test.ts',
    'tests/git-exclusive.test.ts',
    'tests/git-files.test.ts',
    'tests/git-operations.test.ts',
    'tests/log/git-logger.test.ts',
    ...process.argv.slice(2),
  ],
  { stdio: 'inherit', env, shell: process.platform === 'win32' },
);
fs.rmSync(home, { recursive: true, force: true });
process.exit(result.status ?? 1);
