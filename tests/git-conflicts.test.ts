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
import * as rebaseGit from '../electron/git/rebase';
import * as statusGit from '../electron/git/status';
import { parseDiff } from '../src/components/diff/parse-diff';
import { classifyGitError } from '../src/lib/git-error-mapper';

let root: string;
let repo: string;
let git: GitContext;

const sh = (cmd: string, cwd = repo) => execSync(cmd, { cwd, stdio: 'pipe' }).toString().trim();
const write = (file: string, content: string, cwd = repo) =>
  fs.writeFileSync(path.join(cwd, file), content);
const read = (file: string) => fs.readFileSync(path.join(repo, file), 'utf-8');
const textFile = (file: string) => ({ path: file, hasOurs: true, hasTheirs: true, binary: false });
// Git for Windows turns on core.autocrlf, which would rewrite the files these tests read back.
const configRepo = (cwd: string) => {
  sh('git config user.email t@t', cwd);
  sh('git config user.name T', cwd);
  sh('git config core.autocrlf false', cwd);
};

beforeEach(async () => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'git-desktop-conflicts-'));
  repo = path.join(root, 'repo');
  fs.mkdirSync(repo);
  sh('git init -q -b main');
  configRepo(repo);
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
    sh('git remote set-head origin main');
    const other = path.join(root, 'other');
    sh(`git clone -q ${origin} other`, root);
    configRepo(other);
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
      step: expect.any(String),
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

describe('a commit being cherry-picked or reverted', () => {
  const subject = 'Multiply every total in the cart & the "price" list by the tax rate';
  const stopOn = (cmd: string) => {
    try {
      sh(cmd);
    } catch {}
    return conflictsGit.getConflictState(git);
  };

  beforeEach(() => {
    sh('git checkout -qb feature');
    write('f.txt', 'one\n');
    write('msg', subject);
    sh('git commit -qF msg f.txt');
    write('f.txt', 'two\n');
    sh('git commit -qam second');
  });

  it('is named by its shortened subject and hash, not by its distance from a branch', async () => {
    const hash = sh('git rev-parse --short feature~1');
    sh('git checkout -q main');
    write('f.txt', 'main\n');
    sh('git commit -qam mainchg');

    expect(await stopOn('git cherry-pick feature~1')).toMatchObject({
      kind: 'cherry-pick',
      ours: 'main',
      theirs: `Multiply every total in the cart & the "… · ${hash}`,
    });
  });

  it('is named the same way in a revert', async () => {
    const hash = sh('git rev-parse --short HEAD~1');
    expect(await stopOn('git revert --no-edit HEAD~1')).toMatchObject({
      kind: 'revert',
      ours: 'feature',
      theirs: `Multiply every total in the cart & the "… · ${hash}`,
    });
  });
});

describe('the step an operation stopped on', () => {
  beforeEach(() => {
    divergeOnFeature();
    sh('git checkout -q feature');
    write('f.txt', 'feature again\n');
    sh('git commit -qam feat');
  });

  const resolve = async (kind: 'rebase' | 'cherry-pick', content: string) => {
    write('f.txt', content);
    sh('git add f.txt');
    await conflictsGit.concludeConflict(git, kind, []).catch(() => {});
    return conflictsGit.getConflictState(git);
  };

  it.each([
    ['rebase', 'git rebase main'],
    ['cherry-pick', 'git checkout -q main && git cherry-pick feature~2..feature'],
  ] as const)('changes with every commit of a %s, not with a refresh', async (kind, start) => {
    const steps = [sh('git rev-parse feature~1'), sh('git rev-parse feature')];
    try {
      sh(start);
    } catch {}
    const first = await conflictsGit.getConflictState(git);
    expect(first).toMatchObject({ kind, step: steps[0] });
    expect(await conflictsGit.getConflictState(git)).toEqual(first);

    const second = await resolve(kind, 'resolved\n');

    expect(second).toMatchObject({ kind, step: steps[1], files: [textFile('f.txt')] });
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
    expect(await conflictsGit.getConflictState(git)).toBeNull();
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
    expect(await conflictsGit.getConflictState(git)).toMatchObject({ kind: 'merge', files: [] });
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
    expect(await conflictsGit.getConflictState(git)).toMatchObject({ kind: 'merge', files: [] });
  });
});

describe('getWorkingDiff of an unmerged file', () => {
  const diffOf = async (file: string, whole = false) =>
    parseDiff(await statusGit.getWorkingDiff(git, file, false, whole));

  beforeEach(() => {
    sh('git config merge.conflictStyle merge');
  });

  it('shows the text with its conflict markers against HEAD', async () => {
    divergeOnFeature();
    await mergeGit.merge(git, 'feature');

    const [diff] = await diffOf('f.txt');

    expect(diff.hunks[0].lines.map(l => [l.type, l.content])).toEqual([
      ['add', '<<<<<<< HEAD'],
      ['context', 'main'],
      ['add', '======='],
      ['add', 'feature'],
      ['add', '>>>>>>> feature'],
    ]);
  });

  it('carries the whole file as context when asked', async () => {
    const text = (mid: string) =>
      Array.from({ length: 41 }, (_, i) => (i === 20 ? mid : `line ${i + 1}`)).join('\n') + '\n';
    write('long.txt', text('base'));
    sh('git add . && git commit -qm long');
    sh('git checkout -qb feature');
    write('long.txt', text('feature'));
    sh('git commit -qam feat && git checkout -q main');
    write('long.txt', text('main'));
    sh('git commit -qam mainchg');
    await mergeGit.merge(git, 'feature');

    expect((await diffOf('long.txt'))[0].hunks[0]).toMatchObject({ oldStart: 18, oldCount: 7 });
    expect((await diffOf('long.txt', true))[0].hunks[0]).toMatchObject({
      oldStart: 1,
      oldCount: 41,
      newCount: 45,
    });
  });

  it('shows a file added on both sides, and one deleted here', async () => {
    sh('git checkout -qb feature');
    write('new.txt', 'feature\n');
    write('f.txt', 'changed\n');
    sh('git add . && git commit -qm feat && git checkout -q main');
    write('new.txt', 'main\n');
    sh('git rm -q f.txt && git add . && git commit -qm mainchg');
    await mergeGit.merge(git, 'feature');

    expect((await diffOf('new.txt'))[0]).toMatchObject({ additions: 4, deletions: 0 });
    expect((await diffOf('f.txt'))[0]).toMatchObject({ status: 'A', additions: 1 });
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

    const { stashDropped } = await conflictsGit.concludeConflict(git, 'stash', ['f.txt'], kept);

    expect(stashDropped).toBe(true);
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
    sh('git remote set-head origin main');
    const other = path.join(root, 'other');
    sh(`git clone -q ${origin} other`, root);
    configRepo(other);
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

describe('what git says when an operation cannot start', () => {
  const ENV = [
    'HOME',
    'USERPROFILE',
    'XDG_CONFIG_HOME',
    'GIT_CONFIG_GLOBAL',
    'GIT_CONFIG_NOSYSTEM',
  ];
  let saved: Record<string, string | undefined>;
  let other: string;

  // A pull.rebase or pull.ff in ~/.gitconfig, or in the system config Git for Windows writes,
  // would change what git prints. simple-git refuses GIT_CONFIG_GLOBAL, so an empty home stands
  // in for it, and the repository is opened again because GitContext copies the environment.
  beforeEach(async () => {
    saved = Object.fromEntries(ENV.map(k => [k, process.env[k]]));
    const home = path.join(root, 'home');
    fs.mkdirSync(home);
    process.env.HOME = home;
    process.env.USERPROFILE = home;
    process.env.XDG_CONFIG_HOME = path.join(home, '.config');
    process.env.GIT_CONFIG_NOSYSTEM = '1';
    delete process.env.GIT_CONFIG_GLOBAL;
    git = new GitContext();
    await git.openRepo(repo);
    const origin = path.join(root, 'origin.git');
    sh(`git init -q --bare -b main ${origin}`, root);
    sh(`git remote add origin ${origin} && git push -q -u origin main`);
    sh('git remote set-head origin main');
    other = path.join(root, 'other');
    sh(`git clone -q ${origin} other`, root);
    configRepo(other);
  });

  afterEach(() => {
    for (const k of ENV) {
      if (saved[k] === undefined) delete process.env[k];
      else process.env[k] = saved[k];
    }
  });

  const theyPush = (file: string, content: string) => {
    write(file, content, other);
    sh(`git add ${file} && git commit -qm theirs && git push -q`, other);
  };
  const iCommit = (file: string, content: string) => {
    write(file, content);
    sh(`git add ${file} && git commit -qm mine`);
  };
  const kindOf = async (op: () => Promise<unknown>) => {
    const err = await op().then(
      () => null,
      (e: unknown) => e,
    );
    expect(err).not.toBeNull();
    return classifyGitError(err).kind;
  };

  it('a pull on diverged branches with no pull.rebase is divergent', async () => {
    theyPush('g.txt', 'theirs\n');
    iCommit('h.txt', 'mine\n');
    expect(await kindOf(() => remoteGit.pull(git))).toBe('divergent');
    expect(sh('git log -1 --format=%s')).toBe('mine');
  });

  it('a pull on diverged branches with pull.ff=only is divergent', async () => {
    sh('git config pull.ff only');
    theyPush('g.txt', 'theirs\n');
    iCommit('h.txt', 'mine\n');
    expect(await kindOf(() => remoteGit.pull(git))).toBe('divergent');
  });

  it('a push behind the remote is rejected with a Pull action, not a conflict', async () => {
    theyPush('g.txt', 'theirs\n');
    iCommit('h.txt', 'mine\n');
    const err = await remoteGit.push(git).then(
      () => null,
      (e: unknown) => e,
    );
    expect(classifyGitError(err)).toEqual({ kind: 'pushRejected', action: 'pull' });
  });

  it('a pull that would overwrite a local edit is blocked by uncommitted changes', async () => {
    theyPush('f.txt', 'theirs\n');
    write('f.txt', 'dirty\n');
    expect(await kindOf(() => remoteGit.pull(git, 'merge'))).toBe('uncommitted');
    expect(read('f.txt')).toBe('dirty\n');
  });

  it('a rebasing pull with any unstaged edit is blocked by uncommitted changes', async () => {
    theyPush('g.txt', 'theirs\n');
    write('f.txt', 'dirty\n');
    expect(await kindOf(() => remoteGit.pull(git, 'rebase'))).toBe('uncommitted');
  });

  it('a merge that would overwrite a local edit is blocked by uncommitted changes', async () => {
    sh('git checkout -qb feature');
    iCommit('f.txt', 'feature\n');
    sh('git checkout -q main');
    write('f.txt', 'dirty\n');
    expect(await kindOf(() => mergeGit.merge(git, 'feature'))).toBe('uncommitted');
  });

  it('a stash pop over a local edit of the same file is blocked by uncommitted changes', async () => {
    write('f.txt', 'stashed\n');
    sh('git stash -q');
    write('f.txt', 'dirty\n');
    expect(await kindOf(() => stashGit.stashPop(git, 0))).toBe('uncommitted');
    expect(sh('git stash list')).not.toBe('');
  });

  it('a rebasing pull that stops on a conflict leaves a rebase to resolve', async () => {
    theyPush('f.txt', 'theirs\n');
    iCommit('f.txt', 'mine\n');
    await remoteGit.pull(git, 'rebase').catch(() => {});
    expect(await conflictsGit.getConflictState(git)).toEqual({
      kind: 'rebase',
      files: [textFile('f.txt')],
      ours: 'origin/main',
      theirs: 'main',
      step: expect.any(String),
    });
  });
});

describe('stash apply that stops on conflicts', () => {
  it('reports the conflict and keeps the stash', async () => {
    write('f.txt', 'stashed\n');
    sh('git stash -q');
    write('f.txt', 'committed\n');
    sh('git commit -qam head');

    await stashGit.stashApply(git, 0).catch(() => {});

    expect(await conflictsGit.getConflictState(git)).toMatchObject({
      kind: 'stash',
      files: [textFile('f.txt')],
    });
    expect(sh('git stash list')).not.toBe('');
  });
});

describe('an operation still waiting once every file is resolved', () => {
  const pickIntoConflict = () => {
    divergeOnFeature();
    try {
      sh('git cherry-pick feature');
    } catch {}
  };

  it('stays visible for a cherry-pick, with no files left', async () => {
    pickIntoConflict();
    write('f.txt', 'resolved\n');
    sh('git add f.txt');
    expect(await conflictsGit.getConflictState(git)).toEqual({
      kind: 'cherry-pick',
      files: [],
      ours: 'main',
      theirs: `feat · ${sh('git rev-parse --short CHERRY_PICK_HEAD')}`,
      step: expect.any(String),
    });
  });

  it('stays visible for a merge, and concluding it commits', async () => {
    divergeOnFeature();
    await mergeGit.merge(git, 'feature');
    write('f.txt', 'resolved\n');
    sh('git add f.txt');
    expect(await conflictsGit.getConflictState(git)).toEqual({
      kind: 'merge',
      files: [],
      ours: 'main',
      theirs: 'feature',
    });
    await conflictsGit.concludeConflict(git, 'merge', []);
    expect(await conflictsGit.getConflictState(git)).toBeNull();
    expect(sh('git log -1 --format=%P').split(' ')).toHaveLength(2);
  });

  it('reports a rebase step resolved to match HEAD as skipped', async () => {
    divergeOnFeature();
    sh('git checkout -q feature');
    await rebaseGit.rebase(git, 'main').catch(() => {});
    sh('git checkout --ours f.txt && git add f.txt');
    expect((await conflictsGit.concludeConflict(git, 'rebase', [])).skipped).toBe(true);
    expect(await conflictsGit.getConflictState(git)).toBeNull();
  });

  it('a rebase stopped to edit a commit is waiting, not empty', async () => {
    sh('git commit -q --allow-empty -m extra');
    sh('git -c sequence.editor="sed -i.bak s/^pick/edit/" rebase -q -i HEAD~1');
    expect(await conflictsGit.getConflictState(git)).toEqual({
      kind: 'rebase',
      files: [],
      ours: expect.any(String),
      theirs: expect.any(String),
      step: expect.any(String),
    });

    expect((await conflictsGit.concludeConflict(git, 'rebase', [])).skipped).toBe(false);
    expect(sh('git log -1 --format=%s')).toBe('extra');
  });

  it('stays visible for a rebase, and concluding it finishes the rebase', async () => {
    divergeOnFeature();
    sh('git checkout -q feature');
    await rebaseGit.rebase(git, 'main').catch(() => {});
    write('f.txt', 'resolved\n');
    sh('git add f.txt');
    expect(await conflictsGit.getConflictState(git)).toEqual({
      kind: 'rebase',
      files: [],
      ours: 'main',
      theirs: 'feature',
      step: expect.any(String),
    });
    await conflictsGit.concludeConflict(git, 'rebase', []);
    expect(await conflictsGit.getConflictState(git)).toBeNull();
    expect(read('f.txt')).toBe('resolved\n');
  });

  it('skips a cherry-pick whose resolution matches HEAD instead of getting stuck', async () => {
    pickIntoConflict();
    sh('git checkout --ours f.txt && git add f.txt');
    const head = sh('git rev-parse HEAD');
    expect(await conflictsGit.getConflictState(git)).toMatchObject({ files: [], empty: true });

    expect(await conflictsGit.concludeConflict(git, 'cherry-pick', ['f.txt'])).toEqual({
      stashDropped: false,
      skipped: true,
    });
    expect(sh('git rev-parse HEAD')).toBe(head);
    expect(await conflictsGit.getConflictState(git)).toBeNull();
  });

  it('skips a revert whose resolution matches HEAD and leaves no REVERT_HEAD', async () => {
    write('f.txt', 'one\n');
    sh('git commit -qam one');
    write('f.txt', 'two\n');
    sh('git commit -qam two');
    try {
      sh('git revert --no-edit HEAD~1');
    } catch {}
    sh('git checkout --ours f.txt && git add f.txt');

    const result = await conflictsGit.concludeConflict(git, 'revert', ['f.txt']);

    expect(result.skipped).toBe(true);
    expect(sh('git log -1 --format=%s')).toBe('two');
    expect(fs.existsSync(path.join(repo, '.git', 'REVERT_HEAD'))).toBe(false);
  });

  it('continues a cherry-pick with a real change and reports no skip', async () => {
    pickIntoConflict();
    write('f.txt', 'both\n');
    sh('git add f.txt');
    expect((await conflictsGit.concludeConflict(git, 'cherry-pick', ['f.txt'])).skipped).toBe(
      false,
    );
    expect(sh('git log -1 --format=%s')).toBe('feat');
  });
});

describe('git am that stops on a conflict', () => {
  const amIntoConflict = () => {
    sh('git checkout -qb feature');
    write('f.txt', 'feature\n');
    sh('git commit -qam feat');
    sh(`git format-patch -q -1 -o ${root}/patches`);
    sh('git checkout -q main');
    write('f.txt', 'main\n');
    sh('git commit -qam mainchg');
    try {
      const [patch] = fs.readdirSync(path.join(root, 'patches'));
      sh(`git am -q -3 "${path.join(root, 'patches', patch)}"`);
    } catch {}
  };

  it('is told apart from a rebase', async () => {
    amIntoConflict();
    expect(await conflictsGit.getConflictState(git)).toMatchObject({
      kind: 'am',
      ours: 'main',
      theirs: 'patch',
    });
  });

  it('is empty when the patch did not apply, and concluding skips it', async () => {
    amIntoConflict();
    sh('git am --abort');
    try {
      const [patch] = fs.readdirSync(path.join(root, 'patches'));
      sh(`git am -q "${path.join(root, 'patches', patch)}"`);
    } catch {}
    expect(await conflictsGit.getConflictState(git)).toEqual({
      kind: 'am',
      files: [],
      ours: 'main',
      theirs: 'patch',
      step: expect.any(String),
      empty: true,
    });
    expect((await conflictsGit.concludeConflict(git, 'am', [])).skipped).toBe(true);
    expect(await conflictsGit.getConflictState(git)).toBeNull();
    expect(read('f.txt')).toBe('main\n');
  });

  it('aborts through git am', async () => {
    amIntoConflict();
    await conflictsGit.abortConflict(git, 'am');
    expect(await conflictsGit.getConflictState(git)).toBeNull();
    expect(read('f.txt')).toBe('main\n');
  });
});

describe('errors that name the conflict or the files in the way', () => {
  it('a merge blocked by an untracked file is untracked, not uncommitted', async () => {
    sh('git checkout -qb feature');
    write('u.txt', 'feature\n');
    sh('git add u.txt && git commit -qm addu');
    sh('git checkout -q main');
    write('u.txt', 'local\n');
    const err = await mergeGit.merge(git, 'feature').then(
      () => null,
      (e: unknown) => e,
    );
    expect(classifyGitError(err).kind).toBe('untracked');
  });

  it('a commit with unmerged files is a conflict with a Resolve action', async () => {
    divergeOnFeature();
    await mergeGit.merge(git, 'feature');
    const err = await statusGit.commit(git, 'x').then(
      () => null,
      (e: unknown) => e,
    );
    expect(classifyGitError(err)).toEqual({ kind: 'conflict', action: 'resolveConflicts' });
  });
});
