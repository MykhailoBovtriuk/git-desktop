// @vitest-environment jsdom
import { render, screen, waitFor, fireEvent } from '@testing-library/react';
import { describe, expect, it, vi, beforeEach } from 'vitest';

vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (k: string) => k }),
}));
vi.mock('../../../src/stores/ui-store', () => ({
  useUiStore: vi.fn(),
}));
vi.mock('../../../src/stores/repo-store', () => ({
  useRepoStore: vi.fn(),
}));
vi.mock('../../../src/api/git-api', () => ({
  gitApi: {
    readFile: vi.fn(),
    writeFile: vi.fn(),
    markResolved: vi.fn(),
    resolveWith: vi.fn(),
  },
}));

import { MergeEditor } from '../../../src/components/merge/MergeEditor';
import { useUiStore } from '../../../src/stores/ui-store';
import { useRepoStore } from '../../../src/stores/repo-store';
import { gitApi } from '../../../src/api/git-api';

const repoState = {
  conflict: {
    kind: 'merge',
    files: [{ path: 'a.txt', hasOurs: true, hasTheirs: true, binary: false }],
    ours: 'main',
    theirs: 'feature',
  } as any,
  abortConflict: vi.fn(),
  refresh: vi.fn(),
  concludeConflict: vi.fn().mockResolvedValue({ stashDropped: false, skipped: false }),
};

const uiState = {
  activeMergeFile: 'a.txt',
  setActiveMergeFile: vi.fn(),
  setActiveView: vi.fn(),
  addToast: vi.fn(),
  confirmDanger: vi.fn().mockResolvedValue(true),
};

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(useRepoStore).mockImplementation(((sel: any) => sel(repoState)) as any);
  vi.mocked(useUiStore).mockImplementation(((sel: any) => sel(uiState)) as any);
  (useUiStore as unknown as { getState: () => unknown }).getState = () => uiState;
  (useRepoStore as unknown as { getState: () => unknown }).getState = () => repoState;
});

const saveButton = () => screen.getByText('saveMarkResolved').closest('button')!;
const CONFLICTED = '<<<<<<< HEAD\nmain\n=======\nfeature\n>>>>>>> feature';
const pickCurrentForAll = () => fireEvent.click(screen.getAllByText('useThis')[0]);

describe('MergeEditor save guard', () => {
  it('disables Save while the file content is still loading', async () => {
    vi.mocked(gitApi.readFile).mockReturnValue(new Promise(() => {}));
    render(<MergeEditor />);

    expect(saveButton()).toBeDisabled();
    fireEvent.click(saveButton());
    expect(gitApi.writeFile).not.toHaveBeenCalled();
    expect(gitApi.markResolved).not.toHaveBeenCalled();
  });

  it('keeps Save disabled when the file failed to load', async () => {
    vi.mocked(gitApi.readFile).mockRejectedValue(new Error('read boom'));
    render(<MergeEditor />);

    await waitFor(() => expect(uiState.addToast).toHaveBeenCalled());
    expect(saveButton()).toBeDisabled();
    fireEvent.click(saveButton());
    expect(gitApi.writeFile).not.toHaveBeenCalled();
  });

  it('enables Save once every conflict block has a side', async () => {
    vi.mocked(gitApi.readFile).mockResolvedValue(CONFLICTED);
    render(<MergeEditor />);
    await screen.findByText('main');
    expect(saveButton()).toBeDisabled();

    pickCurrentForAll();

    expect(saveButton()).not.toBeDisabled();
  });

  it('ignores a second click while saving is in flight', async () => {
    vi.mocked(gitApi.readFile).mockResolvedValue(CONFLICTED);
    vi.mocked(gitApi.writeFile).mockReturnValue(new Promise(() => {}));
    render(<MergeEditor />);
    await screen.findByText('main');
    pickCurrentForAll();

    fireEvent.click(saveButton());
    fireEvent.click(saveButton());

    expect(gitApi.writeFile).toHaveBeenCalledTimes(1);
  });
});

describe('MergeEditor whole-file conflicts', () => {
  const withFile = (file: object) => {
    repoState.conflict = { ...repoState.conflict, files: [{ path: 'a.txt', ...file }] };
  };

  beforeEach(() => {
    withFile({ hasOurs: true, hasTheirs: true, binary: false });
  });

  it('offers whole versions of a binary file without reading it as text', async () => {
    withFile({ hasOurs: true, hasTheirs: true, binary: true });
    vi.mocked(gitApi.resolveWith).mockResolvedValue(null);
    render(<MergeEditor />);

    expect(screen.getByText('wholeFile.binary')).toBeInTheDocument();
    expect(gitApi.readFile).not.toHaveBeenCalled();
    fireEvent.click(screen.getAllByText('wholeFile.keepVersion')[1]);

    await waitFor(() => expect(gitApi.resolveWith).toHaveBeenCalledWith('a.txt', 'theirs'));
    expect(gitApi.writeFile).not.toHaveBeenCalled();
  });

  it('offers deleting a file the other side deleted', () => {
    withFile({ hasOurs: true, hasTheirs: false, binary: false });
    render(<MergeEditor />);

    expect(screen.getByText('wholeFile.deletedTheirs')).toBeInTheDocument();
    expect(screen.getByText('wholeFile.keepVersion')).toBeInTheDocument();
    expect(screen.getByText('wholeFile.deleteFile')).toBeInTheDocument();
  });

  it('falls back to whole versions when the file has no conflict markers', async () => {
    vi.mocked(gitApi.readFile).mockResolvedValue('no markers here');
    render(<MergeEditor />);

    expect(await screen.findByText('wholeFile.noMarkers')).toBeInTheDocument();
    expect(saveButton()).toBeDisabled();
  });

  it('has no auto-commit toggle for a stash, which has nothing to commit', () => {
    repoState.conflict = { ...repoState.conflict, kind: 'stash' };
    vi.mocked(gitApi.readFile).mockReturnValue(new Promise(() => {}));
    render(<MergeEditor />);

    expect(screen.queryByText('kinds.stash.autoConclude')).not.toBeInTheDocument();
    repoState.conflict = { ...repoState.conflict, kind: 'merge' };
  });
});

describe('MergeEditor mixing lines', () => {
  const TWO = '<<<<<<< HEAD\nm1\nm2\n=======\nf1\nf2\n>>>>>>> feature';
  const save = async () => {
    fireEvent.click(saveButton());
    await waitFor(() => expect(gitApi.writeFile).toHaveBeenCalled());
    return vi.mocked(gitApi.writeFile).mock.calls[0][1];
  };

  it('saves one line from each side when they are clicked', async () => {
    vi.mocked(gitApi.readFile).mockResolvedValue(TWO);
    render(<MergeEditor />);
    await screen.findByText('m1');
    const add = screen.getAllByTitle('addLine');
    fireEvent.click(add[1]);
    fireEvent.click(add[2]);
    expect(await save()).toBe('m2\nf1');
  });

  it('saves text typed into the result', async () => {
    vi.mocked(gitApi.readFile).mockResolvedValue(TWO);
    render(<MergeEditor />);
    await screen.findByText('m1');
    fireEvent.click(screen.getByTitle('blockEdit'));
    fireEvent.change(screen.getByLabelText('blockEdit'), { target: { value: 'm1 and f1' } });
    expect(await save()).toBe('m1 and f1');
    expect(uiState.confirmDanger).not.toHaveBeenCalled();
  });

  it('asks before auto-committing a block that keeps both sides as they are', async () => {
    vi.mocked(gitApi.readFile).mockResolvedValue(TWO);
    uiState.confirmDanger.mockResolvedValueOnce(false);
    render(<MergeEditor />);
    await screen.findByText('m1');
    fireEvent.click(screen.getByText('blockBoth'));
    fireEvent.click(saveButton());
    await waitFor(() => expect(uiState.confirmDanger).toHaveBeenCalled());
    expect(gitApi.writeFile).not.toHaveBeenCalled();
  });

  it('keeps both sides but drops a line removed from the result', async () => {
    vi.mocked(gitApi.readFile).mockResolvedValue(TWO);
    render(<MergeEditor />);
    await screen.findByText('m1');
    fireEvent.click(screen.getByText('blockBoth'));
    const remove = screen.getAllByTitle('removeLine');
    expect(remove).toHaveLength(8);
    fireEvent.click(remove[6]);
    expect(await save()).toBe('m1\nm2\nf2');
    expect(uiState.confirmDanger).not.toHaveBeenCalled();
  });

  it('a removed line can be taken out from the result column too', async () => {
    vi.mocked(gitApi.readFile).mockResolvedValue(TWO);
    render(<MergeEditor />);
    await screen.findByText('m1');
    fireEvent.click(screen.getByText('blockBoth'));
    fireEvent.click(screen.getAllByTitle('removeLine')[2]);
    expect(await save()).toBe('m2\nf1\nf2');
  });

  it('takes nothing from one side of a block', async () => {
    vi.mocked(gitApi.readFile).mockResolvedValue(TWO);
    render(<MergeEditor />);
    await screen.findByText('m1');
    fireEvent.click(screen.getByText('blockBoth'));
    fireEvent.click(screen.getByTitle('dropCurrentBlock'));
    expect(await save()).toBe('f1\nf2');
    expect(uiState.confirmDanger).not.toHaveBeenCalled();
  });

  it('swaps the order of both sides', async () => {
    vi.mocked(gitApi.readFile).mockResolvedValue(TWO);
    render(<MergeEditor />);
    await screen.findByText('m1');
    fireEvent.click(screen.getByText('blockBoth'));
    fireEvent.click(screen.getByTitle('blockSwap'));
    expect(await save()).toBe('f1\nf2\nm1\nm2');
  });
});
