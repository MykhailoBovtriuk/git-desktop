import simpleGit, { SimpleGit, type SimpleGitOptions } from 'simple-git';
import fs from 'fs/promises';
import path from 'path';
import { setTimeout } from 'timers/promises';
import { attachOutputLogger } from '../log/git-logger';
import { errorMessage } from '../../src/lib/error-message';

export const EMPTY_TREE = '4b825dc642cb6eb9a060e54bf8d69288fbee4904';

// A GUI app has no TTY: GIT_TERMINAL_PROMPT=0 and GIT_ASKPASS=echo make auth
// failures fail fast instead of hanging. Keep GIT_TERMINAL_PROMPT=0 even with
// an in-app prompt.
export function credentialSafeEnv(): NodeJS.ProcessEnv {
  return {
    ...process.env,
    GIT_TERMINAL_PROMPT: '0',
    GIT_ASKPASS: 'echo',
    // A background status otherwise rewrites the index under index.lock, and a
    // stage or commit started at that moment fails on the lock.
    GIT_OPTIONAL_LOCKS: '0',
  };
}

const LOCK_RETRY_DELAYS_MS = [100, 200, 400, 800, 1000];
const INDEX_LOCKED = /Unable to create '.*index\.lock': File exists/;

const isIndexLocked = (err: unknown) => INDEX_LOCKED.test(errorMessage(err));

export interface ExclusiveOptions {
  multiStep?: boolean;
}

export class GitContext {
  git: SimpleGit | null = null;
  repoPath: string | null = null;
  private indexLock: string | null = null;
  private readonly queues = new Map<string, Promise<unknown>>();

  createGit(dir: string, extra: Partial<SimpleGitOptions> = {}): SimpleGit {
    // simple-git's .env() replaces the child env, hence the merge over
    // process.env. Our unsafe values are hardcoded; allowUnsafeSshCommand is
    // only for removing core.sshCommand.
    return attachOutputLogger(
      simpleGit({
        baseDir: dir,
        unsafe: {
          allowUnsafeAskPass: true,
          allowUnsafeEditor: true,
          allowUnsafeSshCommand: true,
        },
        // Fires only after this long without output, so long transfers are unaffected.
        timeout: { block: 120_000 },
        ...extra,
      }).env(credentialSafeEnv()),
    );
  }

  async openRepo(dirPath: string): Promise<string> {
    const git = this.createGit(dirPath);
    const isRepo = await git.checkIsRepo();
    if (!isRepo) {
      throw new Error('Selected folder is not a Git repository');
    }
    const root = (await git.revparse(['--show-toplevel'])).trim();
    const indexLock = (await git.raw(['rev-parse', '--git-path', 'index.lock'])).trim();
    this.indexLock = path.resolve(dirPath, indexLock);
    this.repoPath = root;
    this.git = this.createGit(root);
    return root;
  }

  /**
   * Runs an operation that writes the index after the ones already asked for.
   * `fn` must use the context it is given: by the time its turn comes, this one
   * may have another repository open. Nested calls would wait for themselves.
   */
  exclusive<T>(
    fn: (repo: GitContext) => Promise<T>,
    { multiStep = false }: ExclusiveOptions = {},
  ): Promise<T> {
    const repo = new GitContext();
    repo.git = this.git;
    repo.repoPath = this.repoPath;
    repo.indexLock = this.indexLock;

    const key = this.repoPath ?? '';
    const run = () => repo.whenIndexUnlocked(() => fn(repo), multiStep);
    const result = (this.queues.get(key) ?? Promise.resolve()).then(run);
    this.queues.set(
      key,
      result.catch(() => {}),
    );
    return result;
  }

  // The lock is looked at before git runs, not only in its error: with the
  // index locked, `stash push` does nothing and reports nothing, and `merge`
  // claims there are conflicts. A multi-step operation is never repeated: it may
  // have failed halfway, and a second `stash push` would save a second entry.
  private async whenIndexUnlocked<T>(fn: () => Promise<T>, multiStep: boolean): Promise<T> {
    for (const ms of LOCK_RETRY_DELAYS_MS) {
      if (!(await this.isIndexLockHeld())) {
        try {
          return await fn();
        } catch (err) {
          if (multiStep || !isIndexLocked(err)) throw err;
        }
      }
      await setTimeout(ms);
    }
    if (multiStep && (await this.isIndexLockHeld())) {
      throw new Error(`Unable to create '${this.indexLock}': File exists.`);
    }
    return fn();
  }

  private async isIndexLockHeld(): Promise<boolean> {
    if (!this.indexLock) return false;
    return fs.access(this.indexLock).then(
      () => true,
      () => false,
    );
  }

  ensureRepo(): SimpleGit {
    if (!this.git) throw new Error('No repository opened');
    return this.git;
  }

  async resolveRepoPath(filePath: string): Promise<string> {
    if (!this.repoPath) throw new Error('No repository opened');
    if (typeof filePath !== 'string' || filePath.length === 0) {
      throw new Error('Invalid file path');
    }
    if (path.isAbsolute(filePath)) {
      throw new Error('Path is outside repository');
    }
    const repoRoot = await fs.realpath(path.resolve(this.repoPath));
    const abs = path.resolve(repoRoot, filePath);
    this.assertInsideWorkTree(abs, repoRoot);
    const real = await fs.realpath(abs).catch(async () => {
      const parent = await fs.realpath(path.dirname(abs)).catch(() => null);
      return parent === null ? null : path.join(parent, path.basename(abs));
    });
    if (real !== null) this.assertInsideWorkTree(real, repoRoot);
    return abs;
  }

  private assertInsideWorkTree(abs: string, repoRoot: string): void {
    if (abs !== repoRoot && !abs.startsWith(repoRoot + path.sep)) {
      throw new Error('Path is outside repository');
    }
    // Writes into .git (hooks, config) are code execution on the next git
    // command; reads may leak credentials from .git/config.
    const firstSegment = path.relative(repoRoot, abs).split(path.sep)[0];
    if (firstSegment.toLowerCase() === '.git') {
      throw new Error('Path is outside repository');
    }
  }

  async resolveRef(ref: string, ...flags: string[]): Promise<string | null> {
    try {
      const out = await this.ensureRepo().raw(['rev-parse', '--verify', '--quiet', ...flags, ref]);
      return out.trim() || null;
    } catch {
      return null;
    }
  }

  async hasHead(): Promise<boolean> {
    return (await this.resolveRef('HEAD')) !== null;
  }

  async hasParent(hash: string): Promise<boolean> {
    return (await this.resolveRef(`${hash}^`)) !== null;
  }

  // Not `.git/<name>`: in a worktree or submodule `.git` is a file.
  async gitPath(name: string): Promise<string> {
    const rel = (await this.ensureRepo().raw(['rev-parse', '--git-path', name])).trim();
    return path.isAbsolute(rel) ? rel : path.resolve(this.repoPath!, rel);
  }

  getRepoPath(): string | null {
    return this.repoPath;
  }
}
