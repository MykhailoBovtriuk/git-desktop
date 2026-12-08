import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { execSync } from 'child_process';
import fs from 'fs';
import path from 'path';
import os from 'os';
import { GitContext } from '../electron/git/context';
import * as conflictsGit from '../electron/git/conflicts';
import * as mergeGit from '../electron/git/merge';
import * as stashGit from '../electron/git/stash';
import * as remoteGit from '../electron/git/remote';

let root: string;
let repo: string;
let git: GitContext;

const sh = (cmd: string, cwd = repo) => execSync(cmd, { cwd, stdio: 'pipe' }).toString().trim();
const write = (file: string, content: string, cwd = repo) =>
  fs.writeFileSync(path.join(cwd, file), content);
const read = (file: string) => fs.readFileSync(path.join(repo, file), 'utf-8');
const textFile = (file: string) => ({ path: file, hasOurs: true, hasTheirs: true, binary: false });
const identity = (cwd: string) => {
  sh('git config user.email t@t', cwd);
  sh('git config user.name T', cwd);
};

beforeEach(async () => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'git-desktop-conflicts-'));
  repo = path.join(root, 'repo');
  fs.mkdirSync(repo);
  sh('git init -q -b main');
  identity(repo);
  write('f.txt', 'base\n');
  sh('git add . && git commit -qm init');
  git = new GitContext();
  await git.openRepo(repo);
});

afterEach(() => {
  fs.rmSync(root, { recursive: true, force: true });
});

const divergeOnFeature = () => {
  sh('git checkout -qb feature');
  write('f.txt', 'feature\n');
  sh('git commit -qam feat');
  sh('git checkout -q main');
  write('f.txt', 'main\n');
  sh('git commit -qam mainchg');
};

describe('getConflictState', () => {
  it('is null when nothing is unmerged', async () => {
    expect(await conflictsGit.getConflictState(git)).toBeNull();
  });

  it('names both sides of a branch merge', async () => {
    divergeOnFeature();
    await mergeGit.merge(git, 'feature');
    expect(await conflictsGit.getConflictState(git)).toEqual({
      kind: 'merge',
      files: [textFile('f.txt')],
      ours: 'main',
      theirs: 'feature',
    });
  });

  it('reports a conflicted stash pop that git exits from without an error', async () => {
    write('f.txt', 'stashed\n');
    sh('git stash -q');
    write('f.txt', 'committed\n');
    sh('git commit -qam head');

    await stashGit.stashPop(git, 0);

    expect(await conflictsGit.getConflictState(git)).toEqual({
      kind: 'stash',
      files: [textFile('f.txt')],
      ours: 'main',
      theirs: 'stash',
    });
  });

  it('names the remote branch of a conflicted pull', async () => {
    const origin = path.join(root, 'origin.git');
    sh(`git init -q --bare -b main ${origin}`, root);
    sh(`git remote add origin ${origin} && git push -q -u origin main`);
    const other = path.join(root, 'other');
    sh(`git clone -q ${origin} other`, root);
    identity(other);
    write('f.txt', 'theirs\n', other);
    sh('git commit -qam theirs && git push -q', other);
    write('f.txt', 'mine\n');
    sh('git commit -qam mine');
    sh('git config pull.rebase false');

    await remoteGit.pull(git).catch(() => {});

    expect(await conflictsGit.getConflictState(git)).toMatchObject({
      kind: 'merge',
      ours: 'main',
      theirs: 'origin/main',
    });
  });

  it('names the base and the branch being replayed in a rebase', async () => {
    divergeOnFeature();
    try {
      sh('git rebase feature');
    } catch {}
    expect(await conflictsGit.getConflictState(git)).toEqual({
      kind: 'rebase',
      files: [textFile('f.txt')],
      ours: 'feature',
      theirs: 'main',
    });
  });

  it('tells a cherry-pick apart from a stash', async () => {
    divergeOnFeature();
    try {
      sh('git cherry-pick feature');
    } catch {}
    expect(await conflictsGit.getConflictState(git)).toMatchObject({ kind: 'cherry-pick' });
  });
});

describe('abortConflict', () => {
  it('undoes a conflicted stash pop, keeping the stash and unrelated edits', async () => {
    write('g.txt', 'g\n');
    sh('git add g.txt && git commit -qm g');
    write('f.txt', 'stashed\n');
    sh('git stash -q');
    write('f.txt', 'committed\n');
    sh('git commit -qam head');
    write('g.txt', 'local edit\n');
    await stashGit.stashPop(git, 0);

    await conflictsGit.abortConflict(git, 'stash');

    expect(await conflictsGit.getConflictState(git)).toBeNull();
    expect(read('f.txt')).toBe('committed\n');
    expect(read('g.txt')).toBe('local edit\n');
    expect(sh('git stash list')).toContain('stash@{0}');
  });

  it('aborts a merge', async () => {
    divergeOnFeature();
    await mergeGit.merge(git, 'feature');
    await conflictsGit.abortConflict(git, 'merge');
    expect(await mergeGit.isMerging(git)).toBe(false);
    expect(read('f.txt')).toBe('main\n');
  });
});

describe('concludeConflict', () => {
  it('commits a resolved merge', async () => {
    divergeOnFeature();
    await mergeGit.merge(git, 'feature');
    write('f.txt', 'resolved\n');
    await mergeGit.markResolved(git, 'f.txt');

    await conflictsGit.concludeConflict(git, 'merge', ['f.txt']);

    expect(sh('git log -1 --format=%P').split(' ')).toHaveLength(2);
  });

  it('leaves a resolved stash change unstaged and uncommitted', async () => {
    write('f.txt', 'stashed\n');
    sh('git stash -q');
    write('f.txt', 'committed\n');
    sh('git commit -qam head');
    const head = sh('git rev-parse HEAD');
    await stashGit.stashPop(git, 0);
    write('f.txt', 'resolved\n');
    await mergeGit.markResolved(git, 'f.txt');

    await conflictsGit.concludeConflict(git, 'stash', ['f.txt']);

    expect(sh('git rev-parse HEAD')).toBe(head);
    expect(sh('git status --porcelain')).toBe('M f.txt');
  });
});

describe('conflicts that are not editable text', () => {
  const conflictOn = (file: string, ours: () => void, theirs: () => void) => {
    sh('git checkout -qb feature');
    theirs();
    sh(`git add -A && git commit -qm theirs`);
    sh('git checkout -q main');
    ours();
    sh(`git add -A && git commit -qm ours`);
    return mergeGit.merge(git, 'feature');
  };

  it('marks a binary file and keeps either side byte for byte', async () => {
    const bin = (b: number) => Buffer.from([0xff, 0x00, b]);
    fs.writeFileSync(path.join(repo, 'b.dat'), bin(1));
    sh('git add b.dat && git commit -qm bin');
    await conflictOn(
      'b.dat',
      () => fs.writeFileSync(path.join(repo, 'b.dat'), bin(2)),
      () => fs.writeFileSync(path.join(repo, 'b.dat'), bin(3)),
    );

    const state = await conflictsGit.getConflictState(git);
    expect(state?.files).toEqual([{ path: 'b.dat', hasOurs: true, hasTheirs: true, binary: true }]);

    await conflictsGit.resolveWith(git, 'b.dat', 'theirs');

    expect(fs.readFileSync(path.join(repo, 'b.dat')).equals(bin(3))).toBe(true);
    expect(await conflictsGit.getConflictState(git)).toBeNull();
  });

  it('treats text that is not UTF-8 as a whole-file choice', async () => {
    write('l.txt', 'base\n');
    sh('git add l.txt && git commit -qm latin');
    await conflictOn(
      'l.txt',
      () => fs.writeFileSync(path.join(repo, 'l.txt'), Buffer.from('caf\xe9 ours\n', 'latin1')),
      () => fs.writeFileSync(path.join(repo, 'l.txt'), Buffer.from('caf\xe9 theirs\n', 'latin1')),
    );
    expect((await conflictsGit.getConflictState(git))?.files[0].binary).toBe(true);
  });

  it('reports which side deleted a file and resolves by deleting it', async () => {
    await conflictOn(
      'f.txt',
      () => write('f.txt', 'changed\n'),
      () => fs.rmSync(path.join(repo, 'f.txt')),
    );

    expect((await conflictsGit.getConflictState(git))?.files).toEqual([
      { path: 'f.txt', hasOurs: true, hasTheirs: false, binary: false },
    ]);

    await conflictsGit.resolveWith(git, 'f.txt', 'theirs');

    expect(fs.existsSync(path.join(repo, 'f.txt'))).toBe(false);
    expect(await conflictsGit.getConflictState(git)).toBeNull();
  });
});

describe('stash pop that stops on conflicts', () => {
  const popIntoConflict = async () => {
    write('f.txt', 'stashed\n');
    sh('git stash -q');
    write('f.txt', 'committed\n');
    sh('git commit -qam head');
    return stashGit.stashPop(git, 0);
  };

  it('returns the kept entry, and concluding drops exactly that one', async () => {
    write('other.txt', 'x\n');
    sh('git add other.txt && git stash -q');
    const kept = await popIntoConflict();
    expect(kept).toBe(sh('git rev-parse stash@{0}'));
    write('f.txt', 'resolved\n');
    await mergeGit.markResolved(git, 'f.txt');

    const dropped = await conflictsGit.concludeConflict(git, 'stash', ['f.txt'], kept);

    expect(dropped).toBe(true);
    expect(sh('git stash list --format=%H').split('\n')).toEqual([sh('git rev-parse stash@{0}')]);
    expect(sh('git stash list --format=%H')).not.toContain(kept);
  });

  it('returns null for a clean pop, which git already dropped', async () => {
    write('f.txt', 'stashed\n');
    sh('git stash -q');
    expect(await stashGit.stashPop(git, 0)).toBeNull();
  });
});

describe('pull on diverged branches', () => {
  const diverge = () => {
    const origin = path.join(root, 'origin.git');
    sh(`git init -q --bare -b main ${origin}`, root);
    sh(`git remote add origin ${origin} && git push -q -u origin main`);
    const other = path.join(root, 'other');
    sh(`git clone -q ${origin} other`, root);
    identity(other);
    write('g.txt', 'theirs\n', other);
    sh('git add g.txt && git commit -qm theirs && git push -q', other);
    write('h.txt', 'mine\n');
    sh('git add h.txt && git commit -qm mine');
  };

  it('merges or rebases as asked, whatever pull.rebase says', async () => {
    diverge();
    sh('git config pull.rebase true');
    await remoteGit.pull(git, 'merge').catch(() => {});
    expect(sh('git log -1 --format=%P').split(' ')).toHaveLength(2);
  });

  it('rebases as asked into a straight history', async () => {
    diverge();
    await remoteGit.pull(git, 'rebase').catch(() => {});
    expect(sh('git log --format=%s')).toBe('mine\ntheirs\ninit');
  });

  it('remembers the choice in the repository config', async () => {
    await remoteGit.setPullRebase(git, true);
    expect(sh('git config --local pull.rebase')).toBe('true');
  });
});

describe('filesWithConflictMarkers', () => {
  it('names only unmerged files that still hold markers', async () => {
    divergeOnFeature();
    write('clean.txt', '<<<<<<< not a conflict, not unmerged\n>>>>>>> x\n');
    await mergeGit.merge(git, 'feature');
    expect(await conflictsGit.filesWithConflictMarkers(git, ['f.txt', 'clean.txt'])).toEqual([
      'f.txt',
    ]);

    write('f.txt', 'resolved\n');
    expect(await conflictsGit.filesWithConflictMarkers(git, ['f.txt'])).toEqual([]);
  });
});
