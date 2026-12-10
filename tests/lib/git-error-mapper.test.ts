import { describe, it, expect } from 'vitest';
import { classifyGitError } from '../../src/lib/git-error-mapper';

describe('classifyGitError', () => {
  it('classifies HTTPS authentication failure as auth with a sign-in action', () => {
    const r = classifyGitError("fatal: Authentication failed for 'https://github.com/x/y.git'");
    expect(r.kind).toBe('auth');
    expect(r.action).toBe('signIn');
  });

  it('classifies a missing username prompt as auth', () => {
    expect(classifyGitError('fatal: could not read Username for https://github.com').kind).toBe(
      'auth',
    );
  });

  it('classifies an SSH permission denial as a key problem, with no sign-in offered', () => {
    const r = classifyGitError('git@github.com: Permission denied (publickey).');
    expect(r.kind).toBe('sshKey');
    expect(r.action).toBeUndefined();
  });

  it('treats an HTTP 403 as auth even though it mentions "unable to access"', () => {
    const r = classifyGitError(
      "fatal: unable to access 'https://x/': The requested URL returned error: 403",
    );
    expect(r.kind).toBe('auth');
  });

  it('classifies a missing upstream as noUpstream with a publish-branch action', () => {
    const r = classifyGitError('fatal: The current branch feature has no upstream branch.');
    expect(r.kind).toBe('noUpstream');
    expect(r.action).toBe('publishBranch');
  });

  it('classifies "no tracking information" as noUpstream', () => {
    expect(classifyGitError('There is no tracking information for the current branch.').kind).toBe(
      'noUpstream',
    );
  });

  it('classifies a merge conflict as conflict', () => {
    expect(classifyGitError('CONFLICT (content): Merge conflict in src/a.ts').kind).toBe(
      'conflict',
    );
    expect(classifyGitError('Automatic merge failed; fix conflicts and then commit.').kind).toBe(
      'conflict',
    );
  });

  it('does not take a path or branch named "conflict" for a conflict', () => {
    expect(
      classifyGitError("error: failed to push some refs to '/work/conflict-tests/origin.git'").kind,
    ).not.toBe('conflict');
  });

  it('tells untracked files in the way apart from uncommitted changes', () => {
    expect(
      classifyGitError(
        'error: The following untracked working tree files would be overwritten by merge:\n\tu.txt',
      ).kind,
    ).toBe('untracked');
  });

  it('offers to resolve when a commit meets unmerged files', () => {
    expect(
      classifyGitError(
        'error: Committing is not possible because you have unmerged files.\nfatal: Exiting because of an unresolved conflict.',
      ),
    ).toEqual({ kind: 'conflict', action: 'resolveConflicts' });
  });

  it('classifies a pull on diverged branches as divergent', () => {
    expect(
      classifyGitError('fatal: Need to specify how to reconcile divergent branches.').kind,
    ).toBe('divergent');
  });

  it('classifies a push rejected for missing remote commits, with a pull action', () => {
    expect(classifyGitError(' ! [rejected]        dev -> dev (fetch first)')).toEqual({
      kind: 'pushRejected',
      action: 'pull',
    });
    expect(classifyGitError(' ! [rejected]        dev -> dev (non-fast-forward)').kind).toBe(
      'pushRejected',
    );
  });

  it('classifies a rebase pull blocked by unstaged changes as uncommitted', () => {
    expect(
      classifyGitError('error: cannot pull with rebase: You have unstaged changes.').kind,
    ).toBe('uncommitted');
  });

  it('classifies uncommitted-changes-would-be-overwritten as uncommitted', () => {
    expect(
      classifyGitError(
        'Your local changes to the following files would be overwritten by checkout:',
      ).kind,
    ).toBe('uncommitted');
  });

  it('classifies "not a git repository" as notRepo', () => {
    expect(classifyGitError('fatal: not a git repository (or any parent up to /): .git').kind).toBe(
      'notRepo',
    );
  });

  it('classifies an unreachable host as network', () => {
    expect(
      classifyGitError("fatal: unable to access 'https://x/': Could not resolve host: github.com")
        .kind,
    ).toBe('network');
  });

  it('classifies a failing pre-commit hook as hook', () => {
    expect(classifyGitError('pre-commit hook failed (exit code 1)').kind).toBe('hook');
  });

  it('accepts an Error instance', () => {
    expect(classifyGitError(new Error('Authentication failed')).kind).toBe('auth');
  });

  it('falls back to unknown for unrecognized errors', () => {
    const r = classifyGitError('something totally unexpected happened');
    expect(r.kind).toBe('unknown');
    expect(r.action).toBeUndefined();
  });

  it('treats a locked signing key as a key problem', () => {
    const r = classifyGitError(
      'error: Enter passphrase for "/home/j/.ssh/id_ed25519": Load key: incorrect passphrase supplied to decrypt private key?\nfatal: failed to write commit object',
    );
    expect(r.kind).toBe('sshKey');
    expect(r.action).toBeUndefined();
  });

  it('does not mistake unrelated failures for auth problems', () => {
    expect(classifyGitError('fatal: pathspec did not match any files').kind).not.toBe('auth');
    expect(classifyGitError('error: your local changes would be overwritten').kind).not.toBe(
      'auth',
    );
  });

  it('treats a missing signing key as a key problem', () => {
    const r = classifyGitError(
      "error: Couldn't load public key /home/j/.ssh/id_ed25519.pub: No such file or directory?\nfatal: failed to write commit object",
    );
    expect(r.kind).toBe('sshKey');
    expect(r.action).toBeUndefined();
  });

  it('treats a missing ssh identity file as a key problem', () => {
    const r = classifyGitError(
      'Warning: Identity file /home/j/.ssh/id_ed25519 not accessible: No such file or directory.',
    );
    expect(r.kind).toBe('sshKey');
  });

  it('still offers sign-in for an https credential failure', () => {
    const r = classifyGitError(
      "fatal: Authentication failed for 'https://github.com/owner/repo.git/'",
    );
    expect(r.kind).toBe('auth');
    expect(r.action).toBe('signIn');
  });

  describe('organization access on github.com', () => {
    const forbidden =
      "remote: Permission to org/r.git denied to octocat.\nfatal: unable to access 'https://github.com/org/r.git/': The requested URL returned error: 403";
    const notFound =
      "remote: Repository not found.\nfatal: repository 'https://github.com/org/r.git/' not found";
    const app = { host: 'github.com', authSource: 'account' as const };

    it('reads a 403 for an app account as org access, offering no sign-in', () => {
      expect(classifyGitError(forbidden, app)).toEqual({
        kind: 'orgAccess',
        action: 'requestOrgAccess',
      });
    });

    it('reads "Repository not found" for an app account as org access', () => {
      expect(classifyGitError(notFound, app).kind).toBe('orgAccess');
    });

    it('keeps the old classification without context', () => {
      expect(classifyGitError(forbidden).kind).toBe('auth');
      expect(classifyGitError(notFound).kind).toBe('unknown');
    });

    it('leaves logins that are not the app account alone', () => {
      expect(classifyGitError(forbidden, { host: 'github.com', authSource: 'system' }).kind).toBe(
        'auth',
      );
    });

    it('leaves other hosts alone', () => {
      expect(classifyGitError(forbidden, { host: 'gitlab.com', authSource: 'account' }).kind).toBe(
        'auth',
      );
    });

    it('still reports a failed login as auth', () => {
      expect(classifyGitError("fatal: Authentication failed for 'x'", app).kind).toBe('auth');
    });
  });
});
