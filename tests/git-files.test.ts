import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { execSync } from 'child_process';
import fs from 'fs';
import path from 'path';
import os from 'os';
import { GitContext } from '../electron/git/context';
import { listDir, previewFile, readCommitted } from '../electron/git/files';

let repo: string;
let git: GitContext;
const write = (file: string, data: string | Buffer) => {
  fs.mkdirSync(path.dirname(path.join(repo, file)), { recursive: true });
  fs.writeFileSync(path.join(repo, file), data);
};
const itUnix = it.skipIf(process.platform === 'win32');

beforeEach(async () => {
  repo = fs.mkdtempSync(path.join(os.tmpdir(), 'git-desktop-files-'));
  execSync('git init', { cwd: repo });
  git = new GitContext();
  await git.openRepo(repo);
});

afterEach(() => fs.rmSync(repo, { recursive: true, force: true }));

describe('listDir', () => {
  it('lists one level: folders first, names in natural order, .git left out', async () => {
    write('b10.txt', '');
    write('B2.txt', '');
    write('.gitignore', '');
    write('src/deep/a.ts', '');
    expect(await listDir(git, '')).toEqual([
      { name: 'src', isDir: true },
      { name: '.gitignore', isDir: false },
      { name: 'B2.txt', isDir: false },
      { name: 'b10.txt', isDir: false },
    ]);
    expect(await listDir(git, 'src')).toEqual([{ name: 'deep', isDir: true }]);
  });

  it('answers null for a folder that is gone', async () => {
    expect(await listDir(git, 'gone')).toBeNull();
  });

  it('refuses .git and paths outside the repository', async () => {
    await expect(listDir(git, '.git')).rejects.toThrow(/outside repository/);
    await expect(listDir(git, '..')).rejects.toThrow(/outside repository/);
  });

  itUnix('opens a linked folder inside the repository, not one outside it', async () => {
    write('src/a.ts', '');
    fs.symlinkSync(path.join(repo, 'src'), path.join(repo, 'inside'));
    fs.symlinkSync(os.tmpdir(), path.join(repo, 'outside'));
    expect(await listDir(git, '')).toContainEqual({ name: 'inside', isDir: true });
    expect(await listDir(git, 'inside')).toEqual([{ name: 'a.ts', isDir: false }]);
    await expect(listDir(git, 'outside')).rejects.toThrow(/outside repository/);
  });
});

describe('previewFile', () => {
  it('reads text, and tells binary, oversized and missing files apart', async () => {
    write('a.txt', 'привіт\n');
    write('b.png', Buffer.from([0x89, 0x50, 0, 1]));
    write('big.txt', Buffer.alloc(5 * 1024 * 1024 + 1, 'a'));
    expect(await previewFile(git, 'a.txt')).toEqual({
      kind: 'text',
      content: 'привіт\n',
      utf8: true,
    });
    expect(await previewFile(git, 'b.png')).toEqual({ kind: 'binary' });
    expect(await previewFile(git, 'big.txt')).toEqual({
      kind: 'tooLarge',
      size: 5 * 1024 * 1024 + 1,
    });
    expect(await previewFile(git, 'gone.txt')).toEqual({ kind: 'missing' });
  });

  it('marks text that is not UTF-8', async () => {
    write('latin1.txt', Buffer.from([0x63, 0x61, 0x66, 0xe9]));
    expect(await previewFile(git, 'latin1.txt')).toMatchObject({ kind: 'text', utf8: false });
  });

  it('refuses to read .git', async () => {
    await expect(previewFile(git, '.git/config')).rejects.toThrow(/outside repository/);
  });

  itUnix('does not hang on a named pipe', async () => {
    execSync('mkfifo pipe', { cwd: repo });
    expect(await previewFile(git, 'pipe')).toEqual({ kind: 'binary' });
  });
});

describe('readCommitted', () => {
  it('reads the last commit, also under the old name of a renamed file', async () => {
    write('a.txt', 'one\r\ntwo\n\n');
    write('b.txt', 'long enough to be seen as a rename\n');
    execSync('git add . && git -c user.name=T -c user.email=t@t.t commit -qm x', { cwd: repo });
    write('a.txt', 'changed');
    execSync('git mv b.txt c.txt', { cwd: repo });
    write('new.txt', 'new');
    expect(await readCommitted(git, 'a.txt')).toBe('one\r\ntwo\n\n');
    expect(await readCommitted(git, 'c.txt')).toBe('long enough to be seen as a rename\n');
    expect(await readCommitted(git, 'new.txt')).toBeNull();
  });
});
