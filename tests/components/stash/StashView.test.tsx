// @vitest-environment jsdom
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));
vi.mock('../../../src/stores/repo-store', () => ({
  useRepoStore: vi.fn(),
}));
vi.mock('../../../src/stores/ui-store', () => ({
  useUiStore: vi.fn(),
}));
vi.mock('../../../src/api/git-api', () => ({
  gitApi: { getStashDiff: vi.fn().mockResolvedValue('') },
}));
// jsdom has no layout, so the real virtualizer renders nothing.
vi.mock('@tanstack/react-virtual', () => ({
  useVirtualizer: ({ count }: { count: number }) => ({
    getTotalSize: () => count * 16,
    getVirtualItems: () =>
      Array.from({ length: count }, (_, index) => ({ index, start: index * 16 })),
    measureElement: () => {},
    measure: () => {},
  }),
}));
vi.mock('../../../src/components/stash/StashList', () => ({
  StashList: () => <div data-testid="stash-list" />,
}));
vi.mock('../../../src/components/stash/RawDiff', () => ({
  RawDiff: ({ raw }: { raw: string }) => <div data-testid="raw-diff">{raw}</div>,
}));

import { StashView } from '../../../src/components/stash/StashView';
import { useRepoStore } from '../../../src/stores/repo-store';
import { useUiStore } from '../../../src/stores/ui-store';
import { gitApi } from '../../../src/api/git-api';
import { serveState } from '../../helpers/store';

const baseRepo = {
  stashes: [],
  stashApply: vi.fn().mockResolvedValue(undefined),
  stashPop: vi.fn().mockResolvedValue(undefined),
  stashDrop: vi.fn().mockResolvedValue(undefined),
};
const baseUi = {
  selectedStash: null,
  setSelectedStash: vi.fn(),
  addToast: vi.fn(),
};

describe('StashView', () => {
  it('renders StashList panel', () => {
    vi.mocked(useRepoStore).mockReturnValue(baseRepo as any);
    vi.mocked(useUiStore).mockReturnValue(baseUi as any);
    render(<StashView />);
    expect(screen.getByTestId('stash-list')).toBeInTheDocument();
  });

  it('shows noStashesYet hint when list is empty and nothing selected', () => {
    vi.mocked(useRepoStore).mockReturnValue(baseRepo as any);
    vi.mocked(useUiStore).mockReturnValue(baseUi as any);
    render(<StashView />);
    expect(screen.getByText('noStashesYet')).toBeInTheDocument();
  });

  it('shows selectStashHint when stashes exist but none selected', () => {
    vi.mocked(useRepoStore).mockReturnValue({
      ...baseRepo,
      stashes: [{ index: 0, message: 'x', branch: 'main', date: new Date().toISOString() }],
    } as any);
    vi.mocked(useUiStore).mockReturnValue(baseUi as any);
    render(<StashView />);
    expect(screen.getByText('selectStashHint')).toBeInTheDocument();
  });
});

describe('StashView selection stability', () => {
  const stash = (msg: string, date: string) => ({ index: 0, message: msg, branch: 'main', date });

  const setup = (stashes: unknown[], selectedStash: number | null) => {
    const repoState = { ...baseRepo, stashes };
    const uiState = { selectedStash, setSelectedStash: vi.fn(), addToast: vi.fn() };
    serveState(useRepoStore, repoState);
    serveState(useUiStore, uiState);
    return { repoState, uiState };
  };

  it('remaps the selection when stashes above it are removed', () => {
    const a = stash('wip A', '2024-01-01');
    const b = stash('wip B', '2024-01-02');
    const c = stash('wip C', '2024-01-03');
    const { repoState, uiState } = setup([a, b, c], 2);

    const { rerender } = render(<StashView />);
    repoState.stashes = [b, c];
    rerender(<StashView />);

    expect(uiState.setSelectedStash).toHaveBeenCalledWith(1);
  });

  it('clears the selection when the selected stash no longer exists', () => {
    const { repoState, uiState } = setup([stash('wip A', '2024-01-01')], 0);

    const { rerender } = render(<StashView />);
    repoState.stashes = [stash('wip D', '2024-02-02')];
    rerender(<StashView />);

    expect(uiState.setSelectedStash).toHaveBeenCalledWith(null);
  });
});

describe('StashView diff', () => {
  const show = (diff: string, whole = '') => {
    vi.mocked(gitApi.getStashDiff).mockImplementation(async (_i, wholeFile) =>
      wholeFile ? whole : diff,
    );
    const stashes = [{ index: 0, message: 'wip', branch: 'main', date: '2024-01-01' }];
    serveState(useRepoStore, { ...baseRepo, stashes });
    serveState(useUiStore, { ...baseUi, selectedStash: 0 });
    render(<StashView />);
  };

  it('expands the hidden lines of a renamed file', async () => {
    const head =
      'diff --git a/old.txt b/new.txt\nsimilarity index 90%\nrename from old.txt\nrename to new.txt\n--- a/old.txt\n+++ b/new.txt\n';
    show(
      `${head}@@ -3,2 +3,2 @@\n three\n-four\n+FOUR\n`,
      `${head}@@ -1,5 +1,5 @@\n one\n two\n three\n-four\n+FOUR\n five\n`,
    );
    await waitFor(() => expect(screen.getAllByText('showLines')).toHaveLength(2));
    fireEvent.click(screen.getAllByText('showLines')[0]);
    expect(screen.getByText('one')).toBeInTheDocument();
    expect(screen.getByText('two')).toBeInTheDocument();
    expect(screen.queryByText('five')).not.toBeInTheDocument();
  });

  it('shows the raw text of a file that has no hunks', async () => {
    show('diff --git a/a.png b/a.png\nBinary files a/a.png and b/a.png differ\n');
    expect(await screen.findByTestId('raw-diff')).toHaveTextContent('Binary files');
  });
});
