import { describe, it, expect, beforeEach, vi } from 'vitest';

vi.mock('../../src/api/git-api', () => ({
  gitApi: {
    openRepo: vi.fn((p: string) => Promise.resolve({ root: p, remoteHost: null })),
    openDialog: vi.fn().mockResolvedValue('/tmp/test-repo'),
    getLog: vi.fn().mockResolvedValue([]),
    getHeadCommit: vi.fn().mockResolvedValue(null),
    getBranches: vi.fn().mockResolvedValue([{ name: 'main', current: true, remote: false }]),
    getStatus: vi.fn().mockResolvedValue({ staged: [], unstaged: [] }),
    stageFiles: vi.fn().mockResolvedValue(null),
    unstageFiles: vi.fn().mockResolvedValue(null),
    discardChanges: vi.fn().mockResolvedValue(null),
    commit: vi.fn().mockResolvedValue('abc123'),
    fetch: vi.fn().mockResolvedValue(null),
    pull: vi.fn().mockResolvedValue('1 change'),
    push: vi.fn().mockResolvedValue(null),
    pushSetUpstream: vi.fn().mockResolvedValue(null),
    switchRemoteProtocol: vi.fn().mockResolvedValue({
      url: 'https://github.com/o/r.git',
      host: 'github.com',
      protocol: 'https',
    }),
    checkout: vi.fn().mockResolvedValue(null),
    checkoutForce: vi.fn().mockResolvedValue(null),
    merge: vi.fn().mockResolvedValue(null),
    getConflictState: vi.fn().mockResolvedValue(null),
    getMergeMessage: vi.fn().mockResolvedValue(''),
    rebase: vi.fn().mockResolvedValue(null),
    applyPatch: vi.fn().mockResolvedValue(null),
    createBranch: vi.fn().mockResolvedValue(null),
    deleteBranch: vi.fn().mockResolvedValue(null),
    abortConflict: vi.fn().mockResolvedValue(null),
    concludeConflict: vi.fn().mockResolvedValue(null),
    setPullRebase: vi.fn().mockResolvedValue(null),
    filesWithConflictMarkers: vi.fn().mockResolvedValue([]),
    stashPopByHash: vi.fn().mockResolvedValue(null),
    hasIdentity: vi.fn().mockResolvedValue(true),
    getStashList: vi.fn().mockResolvedValue([]),
    getStashTop: vi.fn().mockResolvedValue(null),
    stashSave: vi.fn().mockResolvedValue(null),
    stashApply: vi.fn().mockResolvedValue(null),
    stashPop: vi.fn().mockResolvedValue(null),
    stashDrop: vi.fn().mockResolvedValue(null),
    getStashDiff: vi.fn().mockResolvedValue(''),
  },
}));

const accountState = {
  phase: null as string | null,
  accounts: [] as unknown[],
  accountFor: () => null,
  authSource: null as string | null,
  refreshAuthSource: vi.fn(async (host: string | null, protocol: string | null) => {
    accountState.authSource = host ? await authSource(host, protocol) : null;
  }),
  openSignIn: vi.fn(async () => {}),
};
vi.mock('../../src/stores/account-store', () => ({
  useAccountStore: { getState: () => accountState },
}));

const authSource = vi.fn(async (_host: string, _protocol: string | null) => 'none' as string);
vi.mock('../../src/api/account-api', () => ({ accountApi: { authSource } }));

const { useRepoStore, LOG_PAGE_SIZE } = await import('../../src/stores/repo-store');
const { getLocalStorage } = await import('../../src/lib/storage');

const makeCommits = (n: number) =>
  Array.from({ length: n }, (_, i) => ({
    hash: `h${i}`,
    abbreviatedHash: `h${i}`,
    message: `c${i}`,
    author: 'a',
    date: '2024-01-01T00:00:00Z',
    parents: [],
    refs: [],
  }));

const CONFLICT_ON_OPEN = { kind: 'stash', files: ['a.ts'], ours: 'main', theirs: 'stash' };

describe('repo-store', () => {
  beforeEach(() => {
    useRepoStore.setState({
      repoPath: null,
      recentRepos: [],
      commits: [],
      branches: [],
      currentBranch: '',
      status: { staged: [], unstaged: [] },
      aheadBehind: { ahead: 0, behind: 0, upstream: null },
      conflict: null,
      parkedStash: null,
      poppedStash: null,
      divergentPull: false,
      hasMoreCommits: false,
      loadingMoreCommits: false,
      lastRefreshError: null,
    } as any);
    vi.clearAllMocks();
  });

  it('openRepo sets repoPath and adds to recentRepos', async () => {
    await useRepoStore.getState().openRepo('/tmp/test-repo');
    expect(useRepoStore.getState().repoPath).toBe('/tmp/test-repo');
    expect(useRepoStore.getState().recentRepos).toContain('/tmp/test-repo');
  });

  it('openRepo does not duplicate recentRepos', async () => {
    await useRepoStore.getState().openRepo('/tmp/test-repo');
    await useRepoStore.getState().openRepo('/tmp/test-repo');
    expect(useRepoStore.getState().recentRepos.length).toBe(1);
  });

  it('openDialog opens dialog and sets repo', async () => {
    await useRepoStore.getState().openDialog();
    expect(useRepoStore.getState().repoPath).toBe('/tmp/test-repo');
  });

  it('loadBranches sets branches and currentBranch', async () => {
    await useRepoStore.getState().loadBranches();
    expect(useRepoStore.getState().branches).toHaveLength(1);
    expect(useRepoStore.getState().currentBranch).toBe('main');
  });

  const CONFLICT = { kind: 'merge', files: ['src/foo.ts'], ours: 'main', theirs: 'feature' };

  it('merge that stops on conflicts loads them and throws ConflictError', async () => {
    const { gitApi } = await import('../../src/api/git-api');
    const { ConflictError } = await import('../../src/lib/repo-errors');
    vi.mocked(gitApi.merge).mockResolvedValueOnce(null);
    vi.mocked(gitApi.getConflictState).mockResolvedValueOnce(CONFLICT as any);
    await expect(useRepoStore.getState().merge('feature')).rejects.toBeInstanceOf(ConflictError);
    expect(useRepoStore.getState().conflict).toEqual(CONFLICT);
  });

  it('an operation left waiting with no files is not reported as a conflict', async () => {
    const { gitApi } = await import('../../src/api/git-api');
    const waiting = { kind: 'rebase', files: [], ours: 'main', theirs: 'feature' };
    vi.mocked(gitApi.stashPop).mockResolvedValueOnce(null as any);
    vi.mocked(gitApi.getConflictState).mockResolvedValueOnce(waiting as any);
    await expect(useRepoStore.getState().stashPop(0)).resolves.not.toThrow();
    expect(useRepoStore.getState().conflict).toEqual(waiting);
  });

  it('a stash pop git reports as a success still surfaces its conflicts', async () => {
    const { gitApi } = await import('../../src/api/git-api');
    const { ConflictError } = await import('../../src/lib/repo-errors');
    const stashConflict = { ...CONFLICT, kind: 'stash', theirs: 'stash' };
    vi.mocked(gitApi.getConflictState).mockResolvedValueOnce(stashConflict as any);
    await expect(useRepoStore.getState().stashPop(0)).rejects.toBeInstanceOf(ConflictError);
    expect(useRepoStore.getState().conflict).toEqual(stashConflict);
  });

  it('a pull that stops on a merge conflict throws ConflictError, not its summary', async () => {
    const { gitApi } = await import('../../src/api/git-api');
    const { ConflictError } = await import('../../src/lib/repo-errors');
    vi.mocked(gitApi.pull).mockResolvedValueOnce('Already up to date');
    vi.mocked(gitApi.getConflictState).mockResolvedValueOnce(CONFLICT as any);
    await expect(useRepoStore.getState().pull()).rejects.toBeInstanceOf(ConflictError);
  });

  it('a failed pull that left conflicts throws ConflictError instead of the git error', async () => {
    const { gitApi } = await import('../../src/api/git-api');
    const { ConflictError } = await import('../../src/lib/repo-errors');
    vi.mocked(gitApi.pull).mockRejectedValueOnce(new Error('could not apply abc123'));
    vi.mocked(gitApi.getConflictState).mockResolvedValueOnce({
      ...CONFLICT,
      kind: 'rebase',
    } as any);
    await expect(useRepoStore.getState().pull()).rejects.toBeInstanceOf(ConflictError);
  });

  it('a failure without conflicts keeps its own error', async () => {
    const { gitApi } = await import('../../src/api/git-api');
    vi.mocked(gitApi.pull).mockRejectedValueOnce(new Error('Could not resolve host'));
    await expect(useRepoStore.getState().pull()).rejects.toThrow('Could not resolve host');
  });

  it('an operation only waiting to continue does not hide the error', async () => {
    const { gitApi } = await import('../../src/api/git-api');
    vi.mocked(gitApi.concludeConflict).mockRejectedValueOnce(new Error('git refused'));
    vi.mocked(gitApi.getConflictState).mockResolvedValueOnce({
      ...CONFLICT,
      kind: 'cherry-pick',
      files: [],
    } as any);
    await expect(useRepoStore.getState().concludeConflict('cherry-pick', [])).rejects.toThrow(
      'git refused',
    );
  });

  it('a pull on diverged branches asks how to combine them instead of failing', async () => {
    const { gitApi } = await import('../../src/api/git-api');
    const { DivergentPullError } = await import('../../src/lib/repo-errors');
    vi.mocked(gitApi.pull).mockRejectedValueOnce(
      new Error('fatal: Need to specify how to reconcile divergent branches.'),
    );
    await expect(useRepoStore.getState().pull()).rejects.toBeInstanceOf(DivergentPullError);
    expect(useRepoStore.getState().divergentPull).toBe(true);
  });

  it('pullWith pulls with the chosen mode and can remember it', async () => {
    const { gitApi } = await import('../../src/api/git-api');
    useRepoStore.setState({ divergentPull: true });
    await useRepoStore.getState().pullWith('rebase', true);
    expect(gitApi.setPullRebase).toHaveBeenCalledWith(true);
    expect(gitApi.pull).toHaveBeenCalledWith('rebase');
    expect(useRepoStore.getState().divergentPull).toBe(false);
  });

  it('stageFiles keeps files with conflict markers out and reports them', async () => {
    const { gitApi } = await import('../../src/api/git-api');
    const { ConflictMarkersError } = await import('../../src/lib/repo-errors');
    useRepoStore.setState({ conflict: CONFLICT as any });
    vi.mocked(gitApi.filesWithConflictMarkers).mockResolvedValueOnce(['src/foo.ts']);

    const err = await useRepoStore
      .getState()
      .stageFiles(['src/foo.ts', 'ok.ts'])
      .catch(e => e);

    expect(err).toBeInstanceOf(ConflictMarkersError);
    expect(err.files).toEqual(['src/foo.ts']);
    expect(gitApi.stageFiles).toHaveBeenCalledWith(['ok.ts']);
  });

  it('withStashedChanges brings the changes back after the operation', async () => {
    const { gitApi } = await import('../../src/api/git-api');
    vi.mocked(gitApi.getStashTop).mockResolvedValueOnce(null).mockResolvedValueOnce('parked1');
    const op = vi.fn().mockResolvedValue('done');

    expect(await useRepoStore.getState().withStashedChanges('pull', op)).toBe('done');
    expect(gitApi.stashPopByHash).toHaveBeenCalledWith('parked1');
    expect(useRepoStore.getState().parkedStash).toBeNull();
  });

  it('withStashedChanges keeps the changes parked while the operation is stopped on conflicts', async () => {
    const { gitApi } = await import('../../src/api/git-api');
    const { ConflictError } = await import('../../src/lib/repo-errors');
    vi.mocked(gitApi.getStashTop).mockResolvedValueOnce(null).mockResolvedValueOnce('parked1');
    const op = vi.fn().mockRejectedValue(new ConflictError());

    await expect(useRepoStore.getState().withStashedChanges('pull', op)).rejects.toBeInstanceOf(
      ConflictError,
    );
    expect(gitApi.stashPopByHash).not.toHaveBeenCalled();
    expect(useRepoStore.getState().parkedStash).toBe('parked1');

    await useRepoStore.getState().abortConflict('merge');
    expect(gitApi.stashPopByHash).toHaveBeenCalledWith('parked1');
  });

  it('drops the stash a conflicted pop kept once its conflicts are concluded', async () => {
    const { gitApi } = await import('../../src/api/git-api');
    vi.mocked(gitApi.stashPop).mockResolvedValueOnce('abc1234');
    vi.mocked(gitApi.getConflictState).mockResolvedValueOnce({
      ...CONFLICT,
      kind: 'stash',
    } as any);
    await useRepoStore
      .getState()
      .stashPop(0)
      .catch(() => {});
    const result = { stashDropped: true, skipped: false };
    vi.mocked(gitApi.concludeConflict).mockResolvedValueOnce(result);

    expect(await useRepoStore.getState().concludeConflict('stash', ['src/foo.ts'])).toEqual(result);
    expect(gitApi.concludeConflict).toHaveBeenCalledWith('stash', ['src/foo.ts'], 'abc1234');
    expect(useRepoStore.getState().poppedStash).toBeNull();
  });

  it('keeps the stash when a conflicted pop is aborted', async () => {
    const { gitApi } = await import('../../src/api/git-api');
    useRepoStore.setState({ poppedStash: 'abc1234' });
    await useRepoStore.getState().abortConflict('stash');
    expect(useRepoStore.getState().poppedStash).toBeNull();
    expect(gitApi.stashDrop).not.toHaveBeenCalled();
  });

  it('abortConflict aborts by kind and reloads the state', async () => {
    const { gitApi } = await import('../../src/api/git-api');
    useRepoStore.setState({ conflict: CONFLICT as any });
    await useRepoStore.getState().abortConflict('stash');
    expect(gitApi.abortConflict).toHaveBeenCalledWith('stash');
    expect(useRepoStore.getState().conflict).toBeNull();
  });

  it('loadStatus keeps the operation the repository reports, files or not', async () => {
    const { gitApi } = await import('../../src/api/git-api');
    const pending = { kind: 'rebase', files: [], ours: 'main', theirs: 'feature' };
    (gitApi.getConflictState as any).mockResolvedValueOnce(pending);
    useRepoStore.setState({ repoPath: '/tmp/test-repo' } as any);
    await useRepoStore.getState().loadStatus();
    expect(useRepoStore.getState().conflict).toEqual(pending);
  });

  it('recentRepos is capped at 10 entries', async () => {
    for (let i = 0; i < 11; i++) {
      await useRepoStore.getState().openRepo(`/tmp/repo-${i}`);
    }
    expect(useRepoStore.getState().recentRepos.length).toBeLessThanOrEqual(10);
  });

  it('most recently opened repo appears first in recentRepos', async () => {
    await useRepoStore.getState().openRepo('/tmp/repo-first');
    await useRepoStore.getState().openRepo('/tmp/repo-second');
    expect(useRepoStore.getState().recentRepos[0]).toBe('/tmp/repo-second');
  });

  it('loadStashes populates stashes array', async () => {
    const { gitApi } = await import('../../src/api/git-api');
    (gitApi.getStashList as any).mockResolvedValue([
      { index: 0, message: 'WIP on main: x', branch: 'main', date: '2024-01-01T00:00:00Z' },
    ]);
    await useRepoStore.getState().openRepo('/tmp/test-repo');
    await useRepoStore.getState().loadStashes();
    expect(useRepoStore.getState().stashes).toHaveLength(1);
  });

  it('loadStashes returns silently when no repoPath', async () => {
    useRepoStore.setState({ repoPath: null, stashes: [] } as any);
    await useRepoStore.getState().loadStashes();
    expect(useRepoStore.getState().stashes).toHaveLength(0);
  });

  it('loadStashes lets the error bubble so refresh() can report it', async () => {
    const { gitApi } = await import('../../src/api/git-api');
    await useRepoStore.getState().openRepo('/tmp/test-repo');
    (gitApi.getStashList as any).mockRejectedValueOnce(new Error('boom'));
    await expect(useRepoStore.getState().loadStashes()).rejects.toThrow('boom');
    (gitApi.getStashList as any).mockRejectedValueOnce(new Error('boom'));
    await useRepoStore.getState().refresh();
    expect(useRepoStore.getState().lastRefreshError).toContain('boom');
  });

  it('stashSave calls gitApi.stashSave', async () => {
    const { gitApi } = await import('../../src/api/git-api');
    await useRepoStore.getState().openRepo('/tmp/test-repo');
    await useRepoStore.getState().stashSave('my work');
    expect(gitApi.stashSave).toHaveBeenCalledWith('my work', undefined);
  });

  it('stageHunk applies its patch to the index (cached)', async () => {
    const { gitApi } = await import('../../src/api/git-api');
    useRepoStore.setState({ repoPath: '/tmp/test-repo' } as any);
    await useRepoStore.getState().stageHunk('PATCH');
    expect(gitApi.applyPatch).toHaveBeenCalledWith('PATCH', { cached: true });
  });

  it('unstageHunk applies its patch in reverse', async () => {
    const { gitApi } = await import('../../src/api/git-api');
    useRepoStore.setState({ repoPath: '/tmp/test-repo' } as any);
    await useRepoStore.getState().unstageHunk('PATCH');
    expect(gitApi.applyPatch).toHaveBeenCalledWith('PATCH', { cached: true, reverse: true });
  });

  it('stashApply calls gitApi.stashApply with index', async () => {
    const { gitApi } = await import('../../src/api/git-api');
    await useRepoStore.getState().openRepo('/tmp/test-repo');
    await useRepoStore.getState().stashApply(3);
    expect(gitApi.stashApply).toHaveBeenCalledWith(3);
  });

  it('stashPop calls gitApi.stashPop with index', async () => {
    const { gitApi } = await import('../../src/api/git-api');
    await useRepoStore.getState().openRepo('/tmp/test-repo');
    await useRepoStore.getState().stashPop(0);
    expect(gitApi.stashPop).toHaveBeenCalledWith(0);
  });

  it('stashDrop calls gitApi.stashDrop with index', async () => {
    const { gitApi } = await import('../../src/api/git-api');
    await useRepoStore.getState().openRepo('/tmp/test-repo');
    await useRepoStore.getState().stashDrop(1);
    expect(gitApi.stashDrop).toHaveBeenCalledWith(1);
  });

  it('checkout passes a local branch name as-is', async () => {
    const { gitApi } = await import('../../src/api/git-api');
    useRepoStore.setState({
      repoPath: '/tmp/test-repo',
      branches: [{ name: 'feature', current: false, remote: false }],
    } as any);
    await useRepoStore.getState().checkout('feature');
    expect(gitApi.checkout).toHaveBeenCalledWith('feature');
  });

  it('checkout strips the remote prefix so HEAD is not detached', async () => {
    const { gitApi } = await import('../../src/api/git-api');
    useRepoStore.setState({
      repoPath: '/tmp/test-repo',
      branches: [{ name: 'origin/dev', current: false, remote: true }],
    } as any);
    await useRepoStore.getState().checkout('origin/dev');
    expect(gitApi.checkout).toHaveBeenCalledWith('dev');
  });

  it('checkout sets checkoutConflict and throws when local changes block it', async () => {
    const { gitApi } = await import('../../src/api/git-api');
    const { CheckoutConflictError } = await import('../../src/lib/repo-errors');
    useRepoStore.setState({ repoPath: '/tmp/test-repo', branches: [] } as any);
    (gitApi.checkout as any).mockRejectedValueOnce(
      new Error('Your local changes to the following files would be overwritten by checkout: a.ts'),
    );
    await expect(useRepoStore.getState().checkout('feature')).rejects.toBeInstanceOf(
      CheckoutConflictError,
    );
    expect(useRepoStore.getState().checkoutConflict).toEqual({ branch: 'feature' });
  });

  it('checkout rethrows non-conflict errors without setting checkoutConflict', async () => {
    const { gitApi } = await import('../../src/api/git-api');
    useRepoStore.setState({
      repoPath: '/tmp/test-repo',
      branches: [],
      checkoutConflict: null,
    } as any);
    (gitApi.checkout as any).mockRejectedValueOnce(new Error('some other failure'));
    await expect(useRepoStore.getState().checkout('feature')).rejects.toThrow('some other failure');
    expect(useRepoStore.getState().checkoutConflict).toBeNull();
  });

  it('stashAndCheckout stashes then switches', async () => {
    const { gitApi } = await import('../../src/api/git-api');
    useRepoStore.setState({
      repoPath: '/tmp/test-repo',
      checkoutConflict: { branch: 'feature' },
    } as any);
    await useRepoStore.getState().stashAndCheckout();
    expect(gitApi.stashSave).toHaveBeenCalled();
    expect(gitApi.checkout).toHaveBeenCalledWith('feature');
    expect(useRepoStore.getState().checkoutConflict).toBeNull();
  });

  it('migrateCheckout stashes, switches, then pops', async () => {
    const { gitApi } = await import('../../src/api/git-api');
    useRepoStore.setState({
      repoPath: '/tmp/test-repo',
      checkoutConflict: { branch: 'feature' },
    } as any);
    (gitApi.getStashTop as any).mockResolvedValueOnce(null).mockResolvedValueOnce('newstashsha');
    await useRepoStore.getState().migrateCheckout();
    expect(gitApi.stashSave).toHaveBeenCalled();
    expect(gitApi.checkout).toHaveBeenCalledWith('feature');
    expect(gitApi.stashPop).toHaveBeenCalledWith(0);
    expect(useRepoStore.getState().checkoutConflict).toBeNull();
  });

  it('forceCheckout discards changes and switches', async () => {
    const { gitApi } = await import('../../src/api/git-api');
    useRepoStore.setState({
      repoPath: '/tmp/test-repo',
      checkoutConflict: { branch: 'feature' },
    } as any);
    await useRepoStore.getState().forceCheckout();
    expect(gitApi.checkoutForce).toHaveBeenCalledWith('feature');
    expect(useRepoStore.getState().checkoutConflict).toBeNull();
  });

  it('cancelCheckout clears the conflict', () => {
    useRepoStore.setState({ checkoutConflict: { branch: 'feature' } } as any);
    useRepoStore.getState().cancelCheckout();
    expect(useRepoStore.getState().checkoutConflict).toBeNull();
  });

  it('refresh keeps successful segments when one loader fails', async () => {
    const { gitApi } = await import('../../src/api/git-api');
    useRepoStore.setState({ repoPath: '/tmp/test-repo' } as any);
    (gitApi.getLog as any).mockRejectedValueOnce(new Error('log boom'));
    (gitApi.getBranches as any).mockResolvedValueOnce([
      { name: 'dev', current: true, remote: false },
    ]);

    await expect(useRepoStore.getState().refresh()).resolves.toBeUndefined();

    expect(useRepoStore.getState().currentBranch).toBe('dev');
    expect(useRepoStore.getState().lastRefreshError).toContain('log boom');
  });

  it('refresh clears lastRefreshError when every loader succeeds', async () => {
    useRepoStore.setState({ repoPath: '/tmp/test-repo', lastRefreshError: 'stale' } as any);
    await useRepoStore.getState().refresh();
    expect(useRepoStore.getState().lastRefreshError).toBeNull();
  });

  it('runOperation counts as busy while running and clears it after', async () => {
    let observed = -1;
    await useRepoStore.getState().runOperation(async () => {
      observed = useRepoStore.getState().busyCount;
    });
    expect(observed).toBe(1);
    expect(useRepoStore.getState().busyCount).toBe(0);
  });

  it.each(['stageFiles', 'unstageFiles', 'discardChanges'] as const)(
    '%s counts as busy until the status is reloaded',
    async action => {
      const { gitApi } = await import('../../src/api/git-api');
      const seen: number[] = [];
      const observe = async () => {
        seen.push(useRepoStore.getState().busyCount);
        return null;
      };
      vi.mocked(gitApi[action]).mockImplementationOnce(observe as never);
      await useRepoStore.getState()[action](['a.ts']);
      expect(seen).toEqual([1]);
      expect(useRepoStore.getState().busyCount).toBe(0);
    },
  );

  it('runOperation clears busy even when the operation throws', async () => {
    await expect(
      useRepoStore.getState().runOperation(async () => {
        throw new Error('nope');
      }),
    ).rejects.toThrow('nope');
    expect(useRepoStore.getState().busyCount).toBe(0);
  });

  it('runOperation returns the operation result', async () => {
    const result = await useRepoStore.getState().runOperation(async () => '42 files');
    expect(result).toBe('42 files');
  });

  it('loadLog caps to a page and flags hasMoreCommits when a full page+1 is returned', async () => {
    const { gitApi } = await import('../../src/api/git-api');
    (gitApi.getLog as any).mockResolvedValueOnce(makeCommits(LOG_PAGE_SIZE + 1));
    await useRepoStore.getState().loadLog();
    expect(useRepoStore.getState().commits).toHaveLength(LOG_PAGE_SIZE);
    expect(useRepoStore.getState().hasMoreCommits).toBe(true);
  });

  it('loadLog clears hasMoreCommits when fewer than a page is returned', async () => {
    const { gitApi } = await import('../../src/api/git-api');
    (gitApi.getLog as any).mockResolvedValueOnce(makeCommits(3));
    await useRepoStore.getState().loadLog();
    expect(useRepoStore.getState().commits).toHaveLength(3);
    expect(useRepoStore.getState().hasMoreCommits).toBe(false);
  });

  it('loadMoreCommits appends the next page and requests it at the current offset', async () => {
    const { gitApi } = await import('../../src/api/git-api');
    useRepoStore.setState({ commits: makeCommits(LOG_PAGE_SIZE), hasMoreCommits: true } as any);
    const nextPage = [200, 201].map(i => ({
      hash: `h${i}`,
      abbreviatedHash: `h${i}`,
      message: `c${i}`,
      author: 'a',
      date: '2024-01-01T00:00:00Z',
      parents: [],
      refs: [],
    }));
    (gitApi.getLog as any).mockResolvedValueOnce(nextPage);
    await useRepoStore.getState().loadMoreCommits();
    expect(gitApi.getLog).toHaveBeenCalledWith(LOG_PAGE_SIZE + 1, LOG_PAGE_SIZE);
    expect(useRepoStore.getState().commits).toHaveLength(LOG_PAGE_SIZE + 2);
    expect(useRepoStore.getState().hasMoreCommits).toBe(false);
  });

  it('loadMoreCommits drops commits already present (dedupe on append)', async () => {
    const { gitApi } = await import('../../src/api/git-api');
    const existing = makeCommits(5);
    useRepoStore.setState({ commits: existing, hasMoreCommits: true } as any);
    const dupOfLast = { ...existing[4] };
    const h5 = { ...makeCommits(6)[5] };
    const h6 = { ...makeCommits(7)[6] };
    (gitApi.getLog as any).mockResolvedValueOnce([dupOfLast, h5, h6]);

    await useRepoStore.getState().loadMoreCommits();

    const hashes = useRepoStore.getState().commits.map((c: any) => c.hash);
    expect(hashes).toEqual(['h0', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6']);
    expect(new Set(hashes).size).toBe(hashes.length);
  });

  it('loadMoreCommits is a no-op when there are no more commits', async () => {
    const { gitApi } = await import('../../src/api/git-api');
    useRepoStore.setState({ commits: makeCommits(5), hasMoreCommits: false } as any);
    await useRepoStore.getState().loadMoreCommits();
    expect(gitApi.getLog).not.toHaveBeenCalled();
    expect(useRepoStore.getState().commits).toHaveLength(5);
  });

  it('publishBranch pushes the current branch upstream to origin', async () => {
    const { gitApi } = await import('../../src/api/git-api');
    useRepoStore.setState({ repoPath: '/tmp/test-repo', currentBranch: 'feature' } as any);
    await useRepoStore.getState().publishBranch();
    expect(gitApi.pushSetUpstream).toHaveBeenCalledWith('origin', 'feature');
  });

  it('publishBranch throws when there is no current branch', async () => {
    useRepoStore.setState({ repoPath: '/tmp/test-repo', currentBranch: '' } as any);
    await expect(useRepoStore.getState().publishBranch()).rejects.toThrow();
  });
});

const deferred = <T>() => {
  let resolve!: (v: T) => void;
  let reject!: (e: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
};

describe('repo-store race conditions', () => {
  beforeEach(() => {
    useRepoStore.setState({
      repoPath: null,
      commits: [],
      branches: [],
      currentBranch: '',
      status: { staged: [], unstaged: [] },
      conflict: null,
      checkoutConflict: null,
      hasMoreCommits: false,
      loadingMoreCommits: false,
      busyCount: 0,
    } as any);
    vi.clearAllMocks();
  });

  it('discards log results that arrive after the repo was switched', async () => {
    const { gitApi } = await import('../../src/api/git-api');
    const slow = deferred<unknown[]>();
    (gitApi.getLog as any)
      .mockImplementationOnce(() => slow.promise)
      .mockResolvedValueOnce(makeCommits(1));
    const first = useRepoStore.getState().openRepo('/a');
    await useRepoStore.getState().openRepo('/b');
    slow.resolve(makeCommits(5));
    await first;
    expect(useRepoStore.getState().commits).toHaveLength(1);
  });

  it('discards a refresh snapshot that started before a mutation', async () => {
    const { gitApi } = await import('../../src/api/git-api');
    const slow = deferred<unknown>();
    (gitApi.getStatus as any).mockImplementationOnce(() => slow.promise);
    const stale = useRepoStore.getState().loadStatus();
    await useRepoStore.getState().runOperation(async () => {});
    slow.resolve({
      staged: [{ path: 'ghost.txt', status: 'M', staged: true }],
      unstaged: [],
      ahead: 0,
      behind: 0,
    });
    await stale;
    expect(useRepoStore.getState().status.staged).toHaveLength(0);
  });

  it('shows the second of two overlapping stages once the first one ends', async () => {
    const { gitApi } = await import('../../src/api/git-api');
    const staged = (...paths: string[]) => ({
      staged: paths.map(path => ({ path, status: 'M', staged: true })),
      unstaged: [],
      ahead: 0,
      behind: 0,
    });
    const afterFirst = deferred<unknown>();
    const afterSecond = deferred<unknown>();
    (gitApi.getStatus as any)
      .mockImplementationOnce(() => afterFirst.promise)
      .mockImplementationOnce(() => afterSecond.promise)
      .mockResolvedValueOnce(staged('a', 'b'));
    const first = useRepoStore.getState().stageFiles(['a']);
    const second = useRepoStore.getState().stageFiles(['b']);
    await vi.waitFor(() => expect(gitApi.getStatus).toHaveBeenCalledTimes(2));
    afterFirst.resolve(staged('a'));
    await first;
    afterSecond.resolve(staged('a', 'b'));
    await second;
    expect(useRepoStore.getState().status.staged.map(f => f.path)).toEqual(['a', 'b']);
  });

  it('stays busy until every concurrent operation finishes', async () => {
    const g1 = deferred<void>();
    const g2 = deferred<void>();
    const op1 = useRepoStore.getState().runOperation(() => g1.promise);
    const op2 = useRepoStore.getState().runOperation(() => g2.promise);
    g2.resolve();
    await op2;
    expect(useRepoStore.getState().busyCount).toBe(1);
    g1.resolve();
    await op1;
    expect(useRepoStore.getState().busyCount).toBe(0);
  });

  it('discards a "load more" page when the log was reloaded meanwhile', async () => {
    const { gitApi } = await import('../../src/api/git-api');
    useRepoStore.setState({ commits: makeCommits(LOG_PAGE_SIZE), hasMoreCommits: true } as any);
    const slow = deferred<unknown[]>();
    (gitApi.getLog as any)
      .mockImplementationOnce(() => slow.promise)
      .mockResolvedValueOnce(makeCommits(3));
    const more = useRepoStore.getState().loadMoreCommits();
    await useRepoStore.getState().loadLog();
    slow.resolve(makeCommits(10));
    await more;
    expect(useRepoStore.getState().commits).toHaveLength(3);
  });

  it('coalesces concurrent refreshes into one round of loaders', async () => {
    const { gitApi } = await import('../../src/api/git-api');
    useRepoStore.setState({ repoPath: '/tmp/test-repo' } as any);
    await Promise.all([useRepoStore.getState().refresh(), useRepoStore.getState().refresh()]);
    expect(gitApi.getLog).toHaveBeenCalledTimes(1);
  });
});

describe('repo-store state consistency', () => {
  beforeEach(() => {
    useRepoStore.setState({
      repoPath: '/tmp/test-repo',
      commits: [],
      branches: [],
      currentBranch: '',
      conflict: null,
      checkoutConflict: null,
      busyCount: 0,
    } as any);
    vi.clearAllMocks();
  });

  it('fetch reloads branches and log (new remote branches must appear)', async () => {
    const { gitApi } = await import('../../src/api/git-api');
    await useRepoStore.getState().fetch();
    expect(gitApi.getBranches).toHaveBeenCalled();
    expect(gitApi.getLog).toHaveBeenCalled();
  });

  it('push reloads the log (remote ref badges must move)', async () => {
    const { gitApi } = await import('../../src/api/git-api');
    await useRepoStore.getState().push();
    expect(gitApi.getLog).toHaveBeenCalled();
  });

  it('migrateCheckout refreshes even when the stash pop conflicts', async () => {
    const { gitApi } = await import('../../src/api/git-api');
    useRepoStore.setState({ checkoutConflict: { branch: 'feature' } } as any);
    (gitApi.getStashTop as any).mockResolvedValueOnce(null).mockResolvedValueOnce('sha');
    (gitApi.stashPop as any).mockRejectedValueOnce(
      new Error('CONFLICT (content): merge conflict in a.ts'),
    );
    await expect(useRepoStore.getState().migrateCheckout()).rejects.toThrow(/CONFLICT/);
    expect(gitApi.getLog).toHaveBeenCalled();
    expect(gitApi.getBranches).toHaveBeenCalled();
  });

  it('openRepo picks up conflicts left in the repository', async () => {
    const { gitApi } = await import('../../src/api/git-api');
    vi.mocked(gitApi.getConflictState).mockResolvedValueOnce(CONFLICT_ON_OPEN as any);
    await useRepoStore.getState().openRepo('/tmp/test-repo');
    expect(useRepoStore.getState().conflict).toEqual(CONFLICT_ON_OPEN);
  });

  it('openRepo leaves conflict null when there is none', async () => {
    await useRepoStore.getState().openRepo('/tmp/test-repo');
    expect(useRepoStore.getState().conflict).toBeNull();
  });
});

describe('creating a branch', () => {
  beforeEach(async () => {
    const { gitApi } = await import('../../src/api/git-api');
    (gitApi.createBranch as any).mockClear();
    (gitApi.stashSave as any).mockClear();
    await useRepoStore.getState().openRepo('/tmp/r');
    useRepoStore.setState({ currentBranch: 'main' });
  });

  it('leaves the working tree alone when the changes come along', async () => {
    const { gitApi } = await import('../../src/api/git-api');
    await useRepoStore.getState().createBranch('feature/login', 'bring');

    expect(gitApi.stashSave).not.toHaveBeenCalled();
    expect(gitApi.createBranch).toHaveBeenCalledWith('feature/login');
  });

  it('stashes against the branch being left, before switching', async () => {
    const { gitApi } = await import('../../src/api/git-api');
    const calls: string[] = [];
    (gitApi.stashSave as any).mockImplementation(() => {
      calls.push('stash');
      return Promise.resolve(null);
    });
    (gitApi.createBranch as any).mockImplementation(() => {
      calls.push('create');
      return Promise.resolve(null);
    });

    await useRepoStore.getState().createBranch('feature/login', 'leave');

    expect(calls).toEqual(['stash', 'create']);
    expect(gitApi.stashSave).toHaveBeenCalledWith('WIP on main', false, true);
  });
});

describe('opening a repository', () => {
  beforeEach(async () => {
    const { gitApi } = await import('../../src/api/git-api');
    (gitApi.openRepo as any).mockResolvedValue({
      root: '/tmp/r',
      remoteHost: 'github.com',
      remoteProtocol: 'https',
    });
    accountState.phase = null;
    accountState.openSignIn.mockClear();
    accountState.refreshAuthSource.mockClear();
    accountState.authSource = null;
    authSource.mockClear();
    authSource.mockResolvedValue('none');
  });

  it('learns what authenticates the remote without asking to sign in', async () => {
    await useRepoStore.getState().openRepo('/tmp/r');
    await new Promise(r => setTimeout(r, 0));

    expect(accountState.refreshAuthSource).toHaveBeenCalledWith('github.com', 'https', '/tmp/r');
    expect(accountState.authSource).toBe('none');
    expect(accountState.openSignIn).not.toHaveBeenCalled();
  });

  it('clears the auth source for a repository with no remote', async () => {
    const { gitApi } = await import('../../src/api/git-api');
    (gitApi.openRepo as any).mockResolvedValue({
      root: '/tmp/r',
      remoteHost: null,
      remoteProtocol: null,
    });
    accountState.authSource = 'account';
    await useRepoStore.getState().openRepo('/tmp/r');
    await new Promise(r => setTimeout(r, 0));

    expect(accountState.authSource).toBeNull();
    expect(accountState.openSignIn).not.toHaveBeenCalled();
  });
});

describe('restoring saved repositories', () => {
  beforeEach(() => {
    useRepoStore.setState({ repoPath: null, recentRepos: [] } as any);
    vi.clearAllMocks();
  });

  const restore = async (saved: unknown) => {
    getLocalStorage().setItem('git-desktop-repo', JSON.stringify({ state: saved, version: 0 }));
    await useRepoStore.persist.rehydrate();
  };

  it('keeps only paths from a recent list written by an older build', async () => {
    await restore({
      repoPath: null,
      recentRepos: ['/tmp/a', { path: '/tmp/b' }, null, 42, '/tmp/c'],
    });

    expect(useRepoStore.getState().recentRepos).toEqual(['/tmp/a', '/tmp/c']);
  });

  it('does not try to reopen a saved repository that is not a path', async () => {
    const { gitApi } = await import('../../src/api/git-api');
    await restore({ repoPath: { path: '/tmp/a' }, recentRepos: [] });
    await new Promise(r => setTimeout(r, 0));

    expect(useRepoStore.getState().repoPath).toBeNull();
    expect(gitApi.openRepo).not.toHaveBeenCalled();
  });
});

describe('switching the remote protocol', () => {
  beforeEach(() => {
    useRepoStore.setState({ repoPath: '/tmp/r', remoteHost: 'github.com', remoteProtocol: 'ssh' });
    accountState.phase = null;
    accountState.openSignIn.mockClear();
    accountState.authSource = 'ssh';
    authSource.mockClear();
  });

  it('moves the remote over and learns what now authenticates it', async () => {
    authSource.mockResolvedValue('none');
    await useRepoStore.getState().switchRemoteProtocol('https');

    expect(useRepoStore.getState().remoteUrl).toBe('https://github.com/o/r.git');
    expect(useRepoStore.getState().remoteProtocol).toBe('https');
    expect(authSource).toHaveBeenCalledWith('github.com', 'https');
    expect(accountState.authSource).toBe('none');
    expect(accountState.openSignIn).not.toHaveBeenCalled();
  });

  it('does not ask to sign in after moving to ssh', async () => {
    useRepoStore.setState({ remoteProtocol: 'https' });
    const { gitApi } = await import('../../src/api/git-api');
    (gitApi.switchRemoteProtocol as any).mockResolvedValueOnce({
      url: 'git@github.com:o/r.git',
      host: 'github.com',
      protocol: 'ssh',
    });
    authSource.mockResolvedValue('ssh');
    await useRepoStore.getState().switchRemoteProtocol('ssh');

    expect(gitApi.switchRemoteProtocol).toHaveBeenCalledWith('ssh');
    expect(useRepoStore.getState().remoteProtocol).toBe('ssh');
    expect(accountState.openSignIn).not.toHaveBeenCalled();
  });

  it('leaves the remote state alone when the switch fails', async () => {
    const { gitApi } = await import('../../src/api/git-api');
    (gitApi.switchRemoteProtocol as any).mockRejectedValueOnce(new Error('not ssh'));

    await expect(useRepoStore.getState().switchRemoteProtocol('https')).rejects.toThrow('not ssh');
    expect(useRepoStore.getState().remoteProtocol).toBe('ssh');
    expect(accountState.openSignIn).not.toHaveBeenCalled();
  });
});
