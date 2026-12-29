// @vitest-environment jsdom
import { render, screen, waitFor, fireEvent } from '@testing-library/react';
import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';

vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (k: string) => k }),
}));
vi.mock('../../../src/stores/ui-store', () => ({
  useUiStore: vi.fn(),
}));
vi.mock('../../../src/stores/repo-store', () => ({
  useRepoStore: vi.fn(),
}));
// Render every row: jsdom has no layout, so the real virtualizer renders
// nothing.
vi.mock('@tanstack/react-virtual', () => ({
  useVirtualizer: ({ count }: { count: number }) => ({
    getTotalSize: () => count * 16,
    getVirtualItems: () =>
      Array.from({ length: count }, (_, index) => ({ index, start: index * 16 })),
    measureElement: () => {},
    measure: () => {},
  }),
}));
vi.mock('../../../src/api/git-api', () => ({
  gitApi: {
    getWorkingDiff: vi.fn(),
    getStagedDiff: vi.fn(),
    getFileDiff: vi.fn(),
  },
}));

import { DiffViewer } from '../../../src/components/diff/DiffViewer';
import { useUiStore } from '../../../src/stores/ui-store';
import { useRepoStore } from '../../../src/stores/repo-store';
import { gitApi } from '../../../src/api/git-api';
import { useSettingsStore } from '../../../src/stores/settings-store';
import { serveState } from '../../helpers/store';

const stageHunk = vi.fn().mockResolvedValue(undefined);
const unstageHunk = vi.fn().mockResolvedValue(undefined);

const repoState: Record<string, any> = {
  repoPath: '/work/repo',
  conflict: null,
  epoch: 0,
  stageHunk,
  unstageHunk,
  status: {
    staged: [],
    unstaged: [{ path: 'a.txt', status: 'M', staged: false }],
  },
};

const uiState = {
  selectedFile: 'a.txt',
  selectedFileArea: 'unstaged',
  selectedCommit: null,
  activeView: 'changes',
  addToast: vi.fn(),
  openMergeEditor: vi.fn(),
};

beforeEach(() => {
  vi.clearAllMocks();
  useSettingsStore.setState({
    diffIgnoreWhitespace: false,
    diffWrapLines: false,
    diffFontSize: 12,
  });
  uiState.selectedFile = 'a.txt';
  uiState.selectedFileArea = 'unstaged';
  uiState.activeView = 'changes';
  uiState.selectedCommit = null;
  repoState.status = { staged: [], unstaged: [{ path: 'a.txt', status: 'M', staged: false }] };
  repoState.conflict = null;
  serveState(useUiStore, uiState);
  serveState(useRepoStore, repoState);
});

describe('DiffViewer', () => {
  it('shows an error message when the diff fails to load', async () => {
    vi.mocked(gitApi.getWorkingDiff).mockRejectedValue(new Error('boom'));
    render(<DiffViewer />);
    await waitFor(() => expect(screen.getByText('loadFailed')).toBeInTheDocument());
  });

  it('does not show the error message when the diff loads successfully', async () => {
    vi.mocked(gitApi.getWorkingDiff).mockResolvedValue('');
    render(<DiffViewer />);
    await waitFor(() => expect(screen.getByText('noDiffToDisplay')).toBeInTheDocument());
    expect(screen.queryByText('loadFailed')).not.toBeInTheDocument();
  });

  describe('partially staged file', () => {
    beforeEach(() => {
      repoState.status = {
        staged: [{ path: 'a.txt', status: 'M', staged: true }] as any,
        unstaged: [{ path: 'a.txt', status: 'M', staged: false }],
      };
    });

    it('clicking in the unstaged list shows the working diff', async () => {
      uiState.selectedFileArea = 'unstaged';
      vi.mocked(gitApi.getWorkingDiff).mockResolvedValue('');
      render(<DiffViewer />);
      await waitFor(() =>
        expect(gitApi.getWorkingDiff).toHaveBeenCalledWith('a.txt', false, false),
      );
      expect(gitApi.getStagedDiff).not.toHaveBeenCalled();
    });

    it('clicking in the staged list shows the staged diff', async () => {
      uiState.selectedFileArea = 'staged';
      vi.mocked(gitApi.getStagedDiff).mockResolvedValue('');
      render(<DiffViewer />);
      await waitFor(() => expect(gitApi.getStagedDiff).toHaveBeenCalledWith('a.txt', false, false));
      expect(gitApi.getWorkingDiff).not.toHaveBeenCalled();
    });
  });

  describe('copy full path', () => {
    const RAW =
      'diff --git a/a.txt b/a.txt\n--- a/a.txt\n+++ b/a.txt\n@@ -1,1 +1,1 @@\n-old\n+new\n';
    const writeText = vi.fn();

    beforeEach(() => {
      writeText.mockResolvedValue(undefined);
      vi.stubGlobal('navigator', { ...navigator, clipboard: { writeText } });
      vi.mocked(gitApi.getWorkingDiff).mockResolvedValue(RAW);
      vi.mocked(gitApi.getStagedDiff).mockResolvedValue(RAW);
    });
    afterEach(() => vi.unstubAllGlobals());

    it.each(['unstaged', 'staged'])('copies the absolute path of the %s file', async area => {
      uiState.selectedFileArea = area;
      render(<DiffViewer />);

      fireEvent.click(await screen.findByTitle('staging:copyPath'));

      expect(writeText).toHaveBeenCalledWith('/work/repo/a.txt');
      expect(await screen.findByTitle('staging:copied')).toBeInTheDocument();
    });

    it('reports a clipboard failure instead of marking the path as copied', async () => {
      writeText.mockRejectedValue(new Error('denied'));
      render(<DiffViewer />);

      fireEvent.click(await screen.findByTitle('staging:copyPath'));

      await waitFor(() =>
        expect(uiState.addToast).toHaveBeenCalledWith({
          variant: 'error',
          title: 'staging:copyPath',
          message: 'staging:copyFailed',
        }),
      );
      expect(screen.queryByTitle('staging:copied')).not.toBeInTheDocument();
    });

    it('is not offered for a file of a commit, which may be gone from disk', async () => {
      uiState.activeView = 'history';
      uiState.selectedCommit = 'abc123' as any;
      vi.mocked(gitApi.getFileDiff).mockResolvedValue(RAW);
      render(<DiffViewer />);

      expect(await screen.findByText('+1')).toBeInTheDocument();
      expect(screen.queryByTitle('staging:copyPath')).not.toBeInTheDocument();
    });
  });

  describe('hunk staging', () => {
    const RAW =
      'diff --git a/a.txt b/a.txt\nindex 1111111..2222222 100644\n--- a/a.txt\n+++ b/a.txt\n@@ -1,1 +1,1 @@\n-old\n+new\n';

    it('offers "Stage hunk" for an unstaged file and stages the sliced patch', async () => {
      uiState.selectedFileArea = 'unstaged';
      vi.mocked(gitApi.getWorkingDiff).mockResolvedValue(RAW);
      render(<DiffViewer />);

      const btn = await screen.findByText('stageHunk');
      fireEvent.click(btn);

      await waitFor(() => expect(stageHunk).toHaveBeenCalledTimes(1));
      const patch = stageHunk.mock.calls[0][0] as string;
      expect(patch).toContain('--- a/a.txt');
      expect(patch).toContain('+new');
      expect(unstageHunk).not.toHaveBeenCalled();
    });

    it('offers "Unstage hunk" for a staged file and reverses the sliced patch', async () => {
      uiState.selectedFileArea = 'staged';
      repoState.status = {
        staged: [{ path: 'a.txt', status: 'M', staged: true }] as any,
        unstaged: [],
      };
      vi.mocked(gitApi.getStagedDiff).mockResolvedValue(RAW);
      render(<DiffViewer />);

      const btn = await screen.findByText('unstageHunk');
      fireEvent.click(btn);

      await waitFor(() => expect(unstageHunk).toHaveBeenCalledTimes(1));
      expect(stageHunk).not.toHaveBeenCalled();
    });

    it('hides hunk actions when viewing a historical commit', async () => {
      uiState.activeView = 'history';
      uiState.selectedCommit = 'abc1234' as any;
      vi.mocked(gitApi.getFileDiff).mockResolvedValue(RAW);
      render(<DiffViewer />);

      await waitFor(() => expect(screen.getByText(/@@ -1,1/)).toBeInTheDocument());
      expect(screen.queryByText('stageHunk')).not.toBeInTheDocument();
      expect(screen.queryByText('unstageHunk')).not.toBeInTheDocument();
      uiState.activeView = 'changes';
      uiState.selectedCommit = null;
    });
  });

  it('preserves indentation with whitespace-pre on diff line content', async () => {
    vi.mocked(gitApi.getWorkingDiff).mockResolvedValue(
      'diff --git a/a.txt b/a.txt\nindex abc..def 100644\n--- a/a.txt\n+++ b/a.txt\n@@ -1,1 +1,1 @@\n+    indented',
    );
    render(<DiffViewer />);
    const line = await screen.findByText(/indented/);
    expect(line.closest('.whitespace-pre')).not.toBeNull();
  });

  describe('file with an unresolved conflict', () => {
    const RAW =
      'diff --git a/a.txt b/a.txt\n--- a/a.txt\n+++ b/a.txt\n@@ -1,1 +1,5 @@\n+<<<<<<< HEAD\n mine\n+=======\n+theirs\n+>>>>>>> feature\n';
    const file = { path: 'a.txt', hasOurs: true, hasTheirs: true, binary: false };
    const conflictOn = (over = {}) => {
      repoState.status = { staged: [], unstaged: [{ path: 'a.txt', status: 'U', staged: false }] };
      repoState.conflict = {
        kind: 'merge',
        ours: 'main',
        theirs: 'feature',
        files: [
          { ...file, path: 'first.txt' },
          { ...file, ...over },
        ],
      };
    };

    it('shows the markers and a button that opens this very file, without hunk staging', async () => {
      conflictOn();
      vi.mocked(gitApi.getWorkingDiff).mockResolvedValue(RAW);
      render(<DiffViewer />);
      expect(await screen.findByText('<<<<<<< HEAD')).toBeInTheDocument();
      expect(screen.getByText('unresolvedConflict')).toBeInTheDocument();
      expect(screen.queryByText('stageHunk')).not.toBeInTheDocument();
      fireEvent.click(screen.getByRole('button', { name: 'resolveConflict' }));
      expect(uiState.openMergeEditor).toHaveBeenCalledWith('a.txt');
    });

    it.each([
      ['binary', { binary: true }],
      ['deletedTheirs', { hasTheirs: false }],
      ['deletedOurs', { hasOurs: false }],
    ])('explains a conflict with no text to show: %s', async (reason, over) => {
      conflictOn(over);
      vi.mocked(gitApi.getWorkingDiff).mockResolvedValue('');
      render(<DiffViewer />);
      expect(await screen.findByText(`merge:wholeFile.${reason}`)).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'resolveConflict' })).toBeInTheDocument();
      expect(screen.getByText('noDiffToDisplay')).toBeInTheDocument();
    });

    it('leaves the same file in history alone', async () => {
      conflictOn();
      uiState.activeView = 'history';
      uiState.selectedCommit = 'abc1234' as any;
      vi.mocked(gitApi.getFileDiff).mockResolvedValue(RAW);
      render(<DiffViewer />);
      expect(await screen.findByText('<<<<<<< HEAD')).toBeInTheDocument();
      expect(screen.queryByText('resolveConflict')).not.toBeInTheDocument();
    });
  });

  describe('view settings', () => {
    const RAW =
      'diff --git a/a.txt b/a.txt\nindex 1111111..2222222 100644\n--- a/a.txt\n+++ b/a.txt\n@@ -1,1 +1,1 @@\n-old\n+new\n';

    it('asks git to ignore whitespace and turns hunk staging off in Changes', async () => {
      useSettingsStore.setState({ diffIgnoreWhitespace: true });
      vi.mocked(gitApi.getWorkingDiff).mockResolvedValue(RAW);
      render(<DiffViewer />);
      expect(await screen.findByText('whitespaceHidden')).toBeInTheDocument();
      expect(gitApi.getWorkingDiff).toHaveBeenCalledWith('a.txt', true, false);
      expect(screen.queryByText('stageHunk')).not.toBeInTheDocument();
    });

    it('ignores whitespace in history without any staging note', async () => {
      useSettingsStore.setState({ diffIgnoreWhitespace: true });
      uiState.activeView = 'history';
      uiState.selectedCommit = 'abc1234' as any;
      vi.mocked(gitApi.getFileDiff).mockResolvedValue(RAW);
      render(<DiffViewer />);
      await waitFor(() =>
        expect(gitApi.getFileDiff).toHaveBeenCalledWith('abc1234', 'a.txt', true, false),
      );
      expect(screen.queryByText('whitespaceHidden')).not.toBeInTheDocument();
    });

    it('uses the chosen font size and wraps long lines when asked', async () => {
      useSettingsStore.setState({ diffFontSize: 14, diffWrapLines: true });
      vi.mocked(gitApi.getWorkingDiff).mockResolvedValue(RAW);
      const { container } = render(<DiffViewer />);
      await screen.findByText('stageHunk');
      const pane = container.querySelector('.font-mono') as HTMLElement;
      expect(pane.style.fontSize).toBe('14px');
      expect(pane.style.lineHeight).toBe('19px');
      expect(container.querySelector('.whitespace-pre-wrap')).not.toBeNull();
      expect(container.querySelector('.whitespace-pre')).toBeNull();
    });
  });

  describe('hidden lines', () => {
    const change = (n: number) => `-old ${n}\n+new ${n}\n`;
    const same = (from: number, to: number) =>
      Array.from({ length: to - from + 1 }, (_, i) => ` same ${from + i}\n`).join('');
    const HEAD = 'diff --git a/a.txt b/a.txt\n--- a/a.txt\n+++ b/a.txt\n';
    const RAW =
      HEAD +
      `@@ -7,7 +7,7 @@\n${same(7, 9)}${change(10)}${same(11, 13)}` +
      `@@ -37,7 +37,7 @@\n${same(37, 39)}${change(40)}${same(41, 43)}`;
    const WHOLE =
      HEAD +
      `@@ -1,50 +1,50 @@\n${same(1, 9)}${change(10)}${same(11, 39)}${change(40)}${same(41, 50)}`;

    const serve = (load: typeof gitApi.getWorkingDiff) =>
      vi.mocked(load).mockImplementation(async (_path, _ws, whole) => (whole ? WHOLE : RAW));
    const gaps = () => screen.getAllByRole('button', { name: /^(show|hide)Lines$/ });
    const readyGaps = async () => {
      await waitFor(() => expect(gaps()).toHaveLength(3));
      return gaps();
    };

    it('expands only the clicked gap, with its line numbers, and collapses it again', async () => {
      serve(gitApi.getWorkingDiff);
      render(<DiffViewer />);
      const [, middle] = await readyGaps();

      fireEvent.click(middle);
      expect(screen.getByText('same 14')).toBeInTheDocument();
      expect(screen.getByText('same 36')).toBeInTheDocument();
      expect(screen.getAllByText('25')).toHaveLength(2);
      expect(screen.queryByText('same 6')).not.toBeInTheDocument();
      expect(screen.queryByText('same 44')).not.toBeInTheDocument();
      expect(screen.getByText('new 10')).toHaveClass('text-green');

      fireEvent.click(screen.getByRole('button', { name: 'hideLines' }));
      expect(screen.queryByText('same 14')).not.toBeInTheDocument();
    });

    it('expands the lines above the first hunk and below the last one', async () => {
      serve(gitApi.getWorkingDiff);
      render(<DiffViewer />);
      const [first, , last] = await readyGaps();
      fireEvent.click(first);
      fireEvent.click(last);
      expect(screen.getByText('same 1')).toBeInTheDocument();
      expect(screen.getByText('same 50')).toBeInTheDocument();
      expect(screen.queryByText('same 14')).not.toBeInTheDocument();
    });

    it('stages the right hunk while a gap is open', async () => {
      serve(gitApi.getWorkingDiff);
      render(<DiffViewer />);
      fireEvent.click((await readyGaps())[0]);
      fireEvent.click(screen.getAllByText('stageHunk')[1]);
      await waitFor(() => expect(stageHunk).toHaveBeenCalledTimes(1));
      expect(stageHunk.mock.calls[0][0]).toContain('+new 40');
      expect(stageHunk.mock.calls[0][0]).not.toContain('+new 10');
    });

    it('closes the gaps when another file is selected', async () => {
      repoState.status.unstaged.push({ path: 'b.txt', status: 'M', staged: false });
      serve(gitApi.getWorkingDiff);
      const { rerender } = render(<DiffViewer />);
      fireEvent.click((await readyGaps())[1]);
      uiState.selectedFile = 'b.txt';
      rerender(<DiffViewer />);
      await readyGaps();
      expect(screen.queryByText('same 14')).not.toBeInTheDocument();
    });

    it('reads the whole file from the staged diff and from the commit', async () => {
      repoState.status = {
        staged: [{ path: 'a.txt', status: 'M', staged: true }] as any,
        unstaged: [],
      };
      uiState.selectedFileArea = 'staged';
      serve(gitApi.getStagedDiff);
      const { unmount } = render(<DiffViewer />);
      await readyGaps();
      expect(gitApi.getStagedDiff).toHaveBeenCalledWith('a.txt', false, true);
      unmount();

      uiState.activeView = 'history';
      uiState.selectedCommit = 'abc1234' as any;
      vi.mocked(gitApi.getFileDiff).mockImplementation(async (_h, _p, _ws, whole) =>
        whole ? WHOLE : RAW,
      );
      render(<DiffViewer />);
      await readyGaps();
      expect(gitApi.getFileDiff).toHaveBeenCalledWith('abc1234', 'a.txt', false, true);
    });

    it('keeps the diff on screen with the gaps disabled when the whole file fails to load', async () => {
      vi.mocked(gitApi.getWorkingDiff).mockImplementation(async (_p, _ws, whole) => {
        if (whole) throw new Error('boom');
        return RAW;
      });
      render(<DiffViewer />);
      expect(await screen.findByText('new 10')).toBeInTheDocument();
      for (const gap of gaps()) expect(gap).toBeDisabled();
      expect(screen.queryByText('loadFailed')).not.toBeInTheDocument();
    });

    it('does not ask for the whole file of an added one', async () => {
      vi.mocked(gitApi.getWorkingDiff).mockResolvedValue(
        'diff --git a/a.txt b/a.txt\n--- /dev/null\n+++ b/a.txt\n@@ -0,0 +1,1 @@\n+only\n',
      );
      render(<DiffViewer />);
      expect(await screen.findByText('only')).toBeInTheDocument();
      expect(gitApi.getWorkingDiff).toHaveBeenCalledTimes(1);
      expect(screen.queryByRole('button', { name: 'showLines' })).not.toBeInTheDocument();
    });
  });
});
