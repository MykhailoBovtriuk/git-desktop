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
import { serveState } from '../../helpers/store';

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
  serveState(useRepoStore, repoState);
  serveState(useUiStore, uiState);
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
    expect(saveButton()).toBeDisabled();
    fireEvent.click(screen.getByTitle('dropCurrentBlock'));
    fireEvent.click(screen.getByTitle('dropIncomingBlock'));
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

  it('highlights the code while it is edited and after typing', async () => {
    const { conflict, ...rest } = repoState;
    serveState(useRepoStore, {
      ...rest,
      conflict: { ...conflict, files: [{ ...conflict.files[0], path: 'a.ts' }] },
    });
    serveState(useUiStore, { ...uiState, activeMergeFile: 'a.ts' });
    vi.mocked(gitApi.readFile).mockResolvedValue(TWO);
    render(<MergeEditor />);
    await screen.findByText('m1');
    fireEvent.click(screen.getByTitle('blockEdit'));
    const editor = screen.getByLabelText('blockEdit');
    fireEvent.change(editor, { target: { value: 'const a = 1;\nreturn a;' } });

    const shown = editor.previousElementSibling!;
    expect(shown.textContent!.trimEnd()).toBe('const a = 1;\nreturn a;');
    await waitFor(() => {
      const colors = [...shown.querySelectorAll('span')].map(s => s.style.color);
      expect(new Set(colors.filter(Boolean)).size).toBeGreaterThan(1);
    });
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
    expect(remove).toHaveLength(4);
    fireEvent.click(remove[2]);
    expect(await save()).toBe('m1\nm2\nf2');
    expect(uiState.confirmDanger).not.toHaveBeenCalled();
  });

  it('a removed line can be taken out from the result column too', async () => {
    vi.mocked(gitApi.readFile).mockResolvedValue(TWO);
    render(<MergeEditor />);
    await screen.findByText('m1');
    fireEvent.click(screen.getByText('blockBoth'));
    fireEvent.click(screen.getAllByTitle('removeLine')[0]);
    expect(await save()).toBe('m2\nf1\nf2');
  });

  it('takes nothing from one side of a block', async () => {
    vi.mocked(gitApi.readFile).mockResolvedValue(TWO);
    render(<MergeEditor />);
    await screen.findByText('m1');
    fireEvent.click(screen.getByTitle('useIncomingBlock'));
    expect(saveButton()).toBeDisabled();
    fireEvent.click(screen.getByTitle('dropCurrentBlock'));
    expect(await save()).toBe('f1\nf2');
    expect(uiState.confirmDanger).not.toHaveBeenCalled();
  });

  it.each([
    ['useCurrentBlock', '«', 'dropCurrentBlock'],
    ['dropCurrentBlock', '↶', 'useCurrentBlock'],
  ])('%s leaves only a way back, which restores both buttons', async (press, glyph, gone) => {
    vi.mocked(gitApi.readFile).mockResolvedValue(CONFLICTED);
    render(<MergeEditor />);
    await screen.findByText('main');
    const highlighted = () => screen.getAllByText('main')[0].parentElement!.className;
    expect(highlighted()).toContain('bg-red');

    fireEvent.click(screen.getByTitle(press));
    expect(highlighted()).not.toContain('bg-red');
    expect(screen.queryByTitle(press)).not.toBeInTheDocument();
    expect(screen.queryByTitle(gone)).not.toBeInTheDocument();
    expect(screen.getByTitle('useIncomingBlock')).toBeInTheDocument();

    const back = screen.getAllByTitle(press === 'useCurrentBlock' ? 'undoTake' : 'undoDrop');
    expect(back.map(b => b.textContent)).toEqual([glyph, glyph]);
    fireEvent.click(back[1]);
    expect(highlighted()).toContain('bg-red');
    expect(screen.getByTitle('useCurrentBlock')).toBeInTheDocument();
    expect(screen.getByTitle('dropCurrentBlock')).toBeInTheDocument();
  });

  it('swaps the order of both sides', async () => {
    vi.mocked(gitApi.readFile).mockResolvedValue(TWO);
    render(<MergeEditor />);
    await screen.findByText('m1');
    fireEvent.click(screen.getByText('blockBoth'));
    fireEvent.click(screen.getByTitle('blockSwap'));
    expect(await save()).toBe('f1\nf2\nm1\nm2');
  });

  const insertLines = () =>
    screen.queryAllByTestId(/^insert-/).map(el => el.dataset.testid!.replace('insert-', ''));
  const isBefore = (a: Element, b: Element) =>
    !!(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);

  it('hovering an arrow marks where that side goes, after what is already taken', async () => {
    vi.mocked(gitApi.readFile).mockResolvedValue(TWO);
    render(<MergeEditor />);
    await screen.findByText('m1');
    expect(insertLines()).toEqual([]);

    fireEvent.mouseEnter(screen.getByTitle('useIncomingBlock'));
    expect(insertLines()).toEqual(['theirs']);
    fireEvent.click(screen.getByTitle('useIncomingBlock'));
    expect(insertLines()).toEqual([]);

    fireEvent.mouseEnter(screen.getByTitle('useCurrentBlock'));
    expect(insertLines()).toEqual(['ours']);
    const taken = screen.getAllByTitle('removeLine');
    expect(isBefore(taken[1], screen.getByTestId('insert-ours'))).toBe(true);
    fireEvent.mouseLeave(screen.getByTitle('useCurrentBlock'));
    expect(insertLines()).toEqual([]);
  });

  it('hovering the arrow of a single line marks its place too', async () => {
    vi.mocked(gitApi.readFile).mockResolvedValue(TWO);
    render(<MergeEditor />);
    await screen.findByText('m1');
    fireEvent.mouseEnter(screen.getAllByTitle('addLine')[1]);
    expect(insertLines()).toEqual(['ours']);
  });

  it('offers both sides only away from the arrows, and marks both when hovered', async () => {
    vi.mocked(gitApi.readFile).mockResolvedValue(TWO);
    render(<MergeEditor />);
    await screen.findByText('m1');
    const both = screen.getByText('blockBoth');
    fireEvent.mouseEnter(screen.getByTitle('useCurrentBlock'));
    expect(both.parentElement).toHaveClass('invisible');
    fireEvent.mouseLeave(screen.getByTitle('useCurrentBlock'));
    expect(both.parentElement).not.toHaveClass('invisible');

    fireEvent.mouseEnter(both);
    expect(insertLines()).toEqual(['ours', 'theirs']);
    fireEvent.click(both);
    expect(insertLines()).toEqual([]);
  });

  const sideButtons = () =>
    screen.queryAllByTitle(
      /^(use|drop)(Current|Incoming)Block$|^addLine$|^dropLine$|^undoTake$|^undoDrop$/,
    );

  it('both in a block hides its arrows and crosses until the cross undoes it', async () => {
    vi.mocked(gitApi.readFile).mockResolvedValue(TWO);
    render(<MergeEditor />);
    await screen.findByText('m1');
    fireEvent.click(screen.getByTitle('useCurrentBlock'));
    const before = sideButtons().map(b => b.title);

    fireEvent.click(screen.getByText('blockBoth'));
    expect(sideButtons()).toEqual([]);
    expect(screen.queryByText('blockBoth')).not.toBeInTheDocument();
    expect(screen.getByTitle('blockEdit')).toBeInTheDocument();
    expect(saveButton()).not.toBeDisabled();

    fireEvent.click(screen.getByTitle('blockSwap'));
    expect(sideButtons()).toEqual([]);
    fireEvent.click(screen.getByTitle('undoBlockChoice'));
    expect(sideButtons().map(b => b.title)).toEqual(before);
    expect(screen.getByText('blockBoth')).toBeInTheDocument();
    expect(screen.getAllByTitle('removeLine')).toHaveLength(2);
    expect(saveButton()).toBeDisabled();
  });

  it('text typed after both is dropped together with the choice', async () => {
    vi.mocked(gitApi.readFile).mockResolvedValue(TWO);
    render(<MergeEditor />);
    await screen.findByText('m1');
    fireEvent.click(screen.getByText('blockBoth'));
    fireEvent.click(screen.getByTitle('blockEdit'));
    fireEvent.change(screen.getByLabelText('blockEdit'), { target: { value: 'typed' } });
    fireEvent.click(screen.getByTitle('discardTyped'));
    expect(sideButtons()).toEqual([]);
    fireEvent.click(screen.getByTitle('blockEdit'));
    fireEvent.click(screen.getByTitle('undoBlockChoice'));
    expect(screen.queryByLabelText('blockEdit')).not.toBeInTheDocument();
    expect(screen.getByTitle('useCurrentBlock')).toBeInTheDocument();
  });

  const BLOCKS = `${TWO}\nmid\n${TWO.replace(/m(\d)/g, 'M$1').replace(/f(\d)/g, 'F$1')}`;

  it.each([
    ['the current side', () => screen.getAllByText('useThis')[0], 'm1\nm2\nmid\nM1\nM2'],
    ['the incoming side', () => screen.getAllByText('useThis')[1], 'f1\nf2\nmid\nF1\nF2'],
    ['both', () => screen.getByText('both'), 'm1\nm2\nf1\nf2\nmid\nM1\nM2\nF1\nF2'],
  ])('%s for the whole file can be undone to what was there before', async (_, button, text) => {
    vi.mocked(gitApi.readFile).mockResolvedValue(BLOCKS);
    render(<MergeEditor />);
    await screen.findByText('m1');
    fireEvent.click(screen.getAllByText('blockBoth')[0]);
    const before = sideButtons().map(b => b.title);

    fireEvent.click(button());
    expect(sideButtons()).toEqual([]);
    expect(screen.queryByText('useThis')).not.toBeInTheDocument();
    expect(screen.queryByText('both')).not.toBeInTheDocument();
    expect(screen.getByText('reset')).toBeInTheDocument();

    fireEvent.click(screen.getByTitle('undoFileChoice'));
    expect(sideButtons().map(b => b.title)).toEqual(before);
    expect(screen.getAllByTitle('undoBlockChoice')).toHaveLength(1);
    expect(screen.getAllByText('useThis')).toHaveLength(2);

    fireEvent.click(button());
    expect(await save()).toBe(text);
  });

  it('a block taken out of the whole-file choice keeps its own result when that is undone', async () => {
    vi.mocked(gitApi.readFile).mockResolvedValue(BLOCKS);
    render(<MergeEditor />);
    await screen.findByText('m1');
    fireEvent.click(screen.getAllByText('useThis')[0]);
    fireEvent.click(screen.getAllByTitle('undoBlockChoice')[1]);
    fireEvent.click(screen.getByText('blockBoth'));

    fireEvent.click(screen.getByTitle('undoFileChoice'));
    expect(screen.queryByTitle('undoFileChoice')).not.toBeInTheDocument();
    expect(screen.getAllByTitle('undoBlockChoice')).toHaveLength(1);
    fireEvent.click(screen.getByTitle('useIncomingBlock'));
    fireEvent.click(screen.getByTitle('dropCurrentBlock'));
    expect(await save()).toBe('f1\nf2\nmid\nM1\nM2\nF1\nF2');
  });

  it('reset clears a whole-file choice together with what was before it', async () => {
    vi.mocked(gitApi.readFile).mockResolvedValue(BLOCKS);
    render(<MergeEditor />);
    await screen.findByText('m1');
    fireEvent.click(screen.getAllByText('blockBoth')[0]);
    fireEvent.click(screen.getByText('both'));
    fireEvent.click(screen.getByText('reset'));
    expect(screen.queryByTitle(/^undo/)).not.toBeInTheDocument();
    expect(screen.getAllByTitle('useCurrentBlock')).toHaveLength(2);
    expect(screen.getAllByText('blockBoth')).toHaveLength(2);
    expect(saveButton()).toBeDisabled();
  });
});
