// @vitest-environment jsdom
import { render, screen, fireEvent, act } from '@testing-library/react';
import { describe, expect, it, vi, beforeEach } from 'vitest';
import type { ConflictState } from '../../../src/types';

vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (k: string) => k }),
}));
vi.mock('../../../src/stores/repo-store', () => ({
  useRepoStore: vi.fn(),
}));

import { ConflictBanner } from '../../../src/components/merge/ConflictBanner';
import { MergeConflictModal } from '../../../src/components/merge/MergeConflictModal';
import { conflictKey } from '../../../src/components/merge/useConflictActions';
import { useRepoStore } from '../../../src/stores/repo-store';
import { useUiStore } from '../../../src/stores/ui-store';
import { serveState } from '../../helpers/store';

const file = (path: string) => ({ path, hasOurs: true, hasTheirs: true, binary: false });
const mergeConflict: ConflictState = {
  kind: 'merge',
  files: [file('a.txt'), file('b.txt')],
  ours: 'main',
  theirs: 'feature',
};

const repoState = {
  conflict: null as ConflictState | null,
  abortConflict: vi.fn().mockResolvedValue(undefined),
  concludeConflict: vi.fn().mockResolvedValue({ stashDropped: false, skipped: false }),
};

const Both = () => (
  <>
    <ConflictBanner />
    <MergeConflictModal />
  </>
);

beforeEach(() => {
  vi.clearAllMocks();
  repoState.conflict = mergeConflict;
  serveState(useRepoStore, repoState);
  useUiStore.setState({
    activeView: 'changes',
    deferredConflict: null,
    activeMergeFile: null,
    toasts: [],
  });
});

describe('conflict modal and banner', () => {
  it('shows the modal and no banner for a fresh conflict', () => {
    render(<Both />);
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
  });

  it('Resolve later folds the modal into a banner', () => {
    render(<Both />);
    fireEvent.click(screen.getByText('resolveLater'));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent('merge:kinds.merge.title');
    expect(screen.getByRole('status')).toHaveTextContent('conflictingFilesCount');
  });

  it('Escape puts the modal off too', () => {
    render(<Both />);
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.getByRole('status')).toBeInTheDocument();
  });

  it('stays folded while files of the same conflict get resolved', () => {
    const { rerender } = render(<Both />);
    fireEvent.click(screen.getByText('resolveLater'));
    repoState.conflict = { ...mergeConflict, files: [file('b.txt')] };
    rerender(<Both />);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('a later conflict opens the modal again', () => {
    const { rerender } = render(<Both />);
    fireEvent.click(screen.getByText('resolveLater'));
    repoState.conflict = null;
    rerender(<Both />);
    repoState.conflict = mergeConflict;
    rerender(<Both />);
    expect(screen.getByRole('dialog')).toBeInTheDocument();
  });

  it('opens again when a rebase stops on its next commit, but not for the same stop', () => {
    const stop = (step: string, files = [file('a.txt')]): ConflictState => ({
      ...mergeConflict,
      kind: 'rebase',
      files,
      step,
    });
    repoState.conflict = stop('first');
    const { rerender } = render(<Both />);
    fireEvent.click(screen.getByText('resolveLater'));

    repoState.conflict = stop('first');
    rerender(<Both />);
    act(() => useUiStore.setState({ activeView: 'history' }));
    act(() => useUiStore.setState({ activeView: 'changes' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

    repoState.conflict = stop('second');
    rerender(<Both />);
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
  });

  it('Resolve in the banner opens the editor on the first file', () => {
    useUiStore.setState({ deferredConflict: conflictKey(mergeConflict) });
    render(<ConflictBanner />);
    fireEvent.click(screen.getByText('resolveConflicts'));
    expect(useUiStore.getState().activeView).toBe('merge-editor');
    expect(useUiStore.getState().activeMergeFile).toBe('a.txt');
  });

  it.each(['merge', 'stash', 'cherry-pick', 'rebase'] as const)(
    'Abort in the banner aborts a %s by its kind',
    async kind => {
      repoState.conflict = { ...mergeConflict, kind };
      render(<Both />);
      fireEvent.click(screen.getByText('resolveLater'));
      await act(async () => {
        fireEvent.click(screen.getByText(`merge:kinds.${kind}.abort`));
      });
      expect(repoState.abortConflict).toHaveBeenCalledWith(kind);
    },
  );
});

describe('an operation waiting with every file resolved', () => {
  beforeEach(() => {
    repoState.conflict = { kind: 'cherry-pick', files: [], ours: 'main', theirs: 'feature' };
  });

  it('shows a banner, not the modal', () => {
    render(<Both />);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent('merge:allResolved');
  });

  it('Continue concludes it and says so', async () => {
    render(<ConflictBanner />);
    await act(async () => {
      fireEvent.click(screen.getByText('merge:continue'));
    });
    expect(repoState.concludeConflict).toHaveBeenCalledWith('cherry-pick', []);
    expect(useUiStore.getState().toasts[0]?.title).toBe('kinds.cherry-pick.done');
  });

  it('says a skipped step made no commit', async () => {
    repoState.concludeConflict.mockResolvedValueOnce({ stashDropped: false, skipped: true });
    render(<ConflictBanner />);
    await act(async () => {
      fireEvent.click(screen.getByText('merge:continue'));
    });
    expect(useUiStore.getState().toasts[0]?.title).toBe('skipped');
  });

  it('offers Skip, not Continue, for a step with nothing to apply', async () => {
    repoState.conflict = { kind: 'am', files: [], ours: 'main', theirs: 'patch', empty: true };
    repoState.concludeConflict.mockResolvedValueOnce({ stashDropped: false, skipped: true });
    render(<ConflictBanner />);
    expect(screen.getByRole('status')).toHaveTextContent('merge:kinds.am.empty');
    expect(screen.queryByText('merge:continue')).not.toBeInTheDocument();
    await act(async () => {
      fireEvent.click(screen.getByText('merge:skip'));
    });
    expect(repoState.concludeConflict).toHaveBeenCalledWith('am', []);
    expect(useUiStore.getState().toasts[0]?.title).toBe('stepSkipped');
  });
});

describe('a rebase or merge waiting with every file resolved', () => {
  it('renders nothing with no operation in progress', () => {
    repoState.conflict = null;
    const { container } = render(<ConflictBanner />);
    expect(container).toBeEmptyDOMElement();
  });

  it.each(['rebase', 'merge'] as const)(
    'continues a %s through the shared conclude',
    async kind => {
      repoState.conflict = { kind, files: [], ours: 'main', theirs: 'feature' };
      render(<ConflictBanner />);
      expect(screen.getByRole('status')).toHaveTextContent(`merge:kinds.${kind}.title`);
      await act(async () => {
        fireEvent.click(screen.getByText('merge:continue'));
      });
      expect(repoState.concludeConflict).toHaveBeenCalledWith(kind, []);
    },
  );

  it('says a waiting rebase is paused, not that conflicts are resolved', () => {
    repoState.conflict = { kind: 'rebase', files: [], ours: 'main', theirs: 'feature' };
    render(<ConflictBanner />);
    expect(screen.getByRole('status')).toHaveTextContent('merge:kinds.rebase.paused');
  });

  it('aborts a rebase through the shared abort', async () => {
    repoState.conflict = { kind: 'rebase', files: [], ours: 'main', theirs: 'feature' };
    render(<ConflictBanner />);
    await act(async () => {
      fireEvent.click(screen.getByText('merge:kinds.rebase.abort'));
    });
    expect(repoState.abortConflict).toHaveBeenCalledWith('rebase');
  });
});
