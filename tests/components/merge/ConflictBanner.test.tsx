// @vitest-environment jsdom
import { render, screen, fireEvent, act } from '@testing-library/react';
import { describe, expect, it, vi, beforeEach } from 'vitest';
import type { ConflictState } from '../../../src/types';

vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (k: string) => k }),
}));
vi.mock('../../../src/stores/repo-store', () => ({
  useRepoStore: vi.fn(),
  // useGitAction imports these; real classes keep its instanceof checks working.
  CheckoutConflictError: class CheckoutConflictError extends Error {},
  ConflictError: class ConflictError extends Error {},
  ConflictMarkersError: class ConflictMarkersError extends Error {},
  DivergentPullError: class DivergentPullError extends Error {},
}));

import { ConflictBanner } from '../../../src/components/merge/ConflictBanner';
import { MergeConflictModal } from '../../../src/components/merge/MergeConflictModal';
import { useRepoStore } from '../../../src/stores/repo-store';
import { useUiStore } from '../../../src/stores/ui-store';

const file = (path: string) => ({ path, hasOurs: true, hasTheirs: true, binary: false });
const mergeConflict: ConflictState = {
  kind: 'merge',
  files: [file('a.txt'), file('b.txt')],
  ours: 'main',
  theirs: 'feature',
};

const repoState = {
  rebasing: false,
  conflict: null as ConflictState | null,
  abortConflict: vi.fn().mockResolvedValue(undefined),
  concludeConflict: vi.fn().mockResolvedValue({ stashDropped: false, skipped: false }),
  abortRebase: vi.fn().mockResolvedValue(undefined),
  continueRebase: vi.fn().mockResolvedValue(undefined),
};

const Both = () => (
  <>
    <ConflictBanner />
    <MergeConflictModal />
  </>
);

beforeEach(() => {
  vi.clearAllMocks();
  repoState.rebasing = false;
  repoState.conflict = mergeConflict;
  vi.mocked(useRepoStore).mockImplementation(((sel: any) => sel(repoState)) as any);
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

  it('Resolve in the banner opens the editor on the first file', () => {
    useUiStore.setState({ deferredConflict: 'merge\0main\0feature' });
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
});

describe('rebase between conflicts', () => {
  beforeEach(() => {
    repoState.rebasing = true;
    repoState.conflict = null;
  });

  it('renders nothing with neither a rebase nor a put-off conflict', () => {
    repoState.rebasing = false;
    const { container } = render(<ConflictBanner />);
    expect(container).toBeEmptyDOMElement();
  });

  it('offers to continue once the conflicts are gone', () => {
    render(<ConflictBanner />);
    expect(screen.getByText('rebasing')).toBeInTheDocument();
    fireEvent.click(screen.getByText('continueRebase'));
    expect(repoState.continueRebase).toHaveBeenCalled();
  });

  it('aborts the rebase', () => {
    render(<ConflictBanner />);
    fireEvent.click(screen.getByText('abortRebase'));
    expect(repoState.abortRebase).toHaveBeenCalled();
  });
});
