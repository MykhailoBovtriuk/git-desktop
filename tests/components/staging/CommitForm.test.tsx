// @vitest-environment jsdom
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { CommitForm } from '../../../src/components/staging/CommitForm';
import { useRepoStore } from '../../../src/stores/repo-store';
import { useUiStore } from '../../../src/stores/ui-store';
import { serveState } from '../../helpers/store';

vi.mock('react-i18next', () => ({
  // error.unknown is empty in the real footer namespace — unclassified errors
  // must fall back to the raw git message.
  useTranslation: () => ({ t: (k: string) => (k === 'error.unknown' ? '' : k) }),
}));
vi.mock('../../../src/stores/repo-store', () => ({
  useRepoStore: vi.fn(),
}));
vi.mock('../../../src/stores/ui-store', () => ({ useUiStore: vi.fn() }));
vi.mock('../../../src/api/git-api', () => ({
  gitApi: { getMergeMessage: vi.fn().mockResolvedValue("Merge branch 'feature' into dev") },
}));

function setupMocks({
  staged = ['file.ts'],
  commitImpl = vi.fn().mockResolvedValue(undefined),
  hasIdentity = true as boolean | null,
  busyCount = 0,
}: {
  staged?: string[];
  commitImpl?: ReturnType<typeof vi.fn>;
  hasIdentity?: boolean | null;
  busyCount?: number;
} = {}) {
  const mockCommit = commitImpl;
  const mockAddToast = vi.fn();

  const repoState = {
    commit: mockCommit,
    status: { staged: staged.map(p => ({ path: p })), unstaged: [] },
    conflict: null,
    remoteHost: null,
    hasIdentity,
    busyCount,
  };
  const uiState = { addToast: mockAddToast, openSettings: vi.fn() };
  serveState(useRepoStore, repoState);
  serveState(useUiStore, uiState);

  return { mockCommit, mockAddToast, uiState };
}

describe('CommitForm', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('sends a missing author straight to Settings › Git', () => {
    const { uiState } = setupMocks({ staged: ['file.ts'], hasIdentity: false });
    render(<CommitForm />);
    fireEvent.click(screen.getByText('noIdentityAction'));
    expect(uiState.openSettings).toHaveBeenCalledWith('git');
  });

  it('commit button is disabled when message is empty', () => {
    setupMocks({ staged: ['file.ts'] });
    render(<CommitForm />);
    expect(screen.getByRole('button', { name: 'commitButton' })).toBeDisabled();
  });

  it('does not commit while another operation is running', () => {
    const { mockCommit } = setupMocks({ busyCount: 1 });
    render(<CommitForm />);
    const textarea = screen.getByPlaceholderText('commitMessage');
    fireEvent.change(textarea, { target: { value: 'some message' } });
    expect(screen.getByRole('button', { name: 'commitButton' })).toBeDisabled();
    fireEvent.keyDown(textarea, { key: 'Enter', metaKey: true });
    expect(mockCommit).not.toHaveBeenCalled();
  });

  it('commit button is disabled when no staged files', () => {
    setupMocks({ staged: [] });
    render(<CommitForm />);
    const textarea = screen.getByPlaceholderText('commitMessage');
    fireEvent.change(textarea, { target: { value: 'some message' } });
    expect(screen.getByRole('button', { name: 'commitButton' })).toBeDisabled();
  });

  it('commit button is enabled when message is non-empty and staged files exist', () => {
    setupMocks({ staged: ['file.ts'] });
    render(<CommitForm />);
    const textarea = screen.getByPlaceholderText('commitMessage');
    fireEvent.change(textarea, { target: { value: 'my commit' } });
    expect(screen.getByRole('button', { name: 'commitButton' })).not.toBeDisabled();
  });

  it('counter starts at zero', () => {
    setupMocks();
    render(<CommitForm />);
    expect(screen.getByText('0')).toBeInTheDocument();
  });

  it('counter shows correct count after typing', () => {
    setupMocks();
    render(<CommitForm />);
    const textarea = screen.getByPlaceholderText('commitMessage');
    fireEvent.change(textarea, { target: { value: 'hello' } });
    expect(screen.getByText('5')).toBeInTheDocument();
  });

  it('counter keeps counting past any threshold and never turns into a warning', () => {
    setupMocks({ staged: ['file.ts'] });
    render(<CommitForm />);
    const textarea = screen.getByPlaceholderText('commitMessage');
    fireEvent.change(textarea, { target: { value: 'a'.repeat(500) } });

    const counter = screen.getByText('500');
    expect(counter).toHaveClass('text-subtext');
    expect(counter).not.toHaveClass('text-red');
    expect(screen.getByRole('button', { name: 'commitButton' })).not.toBeDisabled();
  });

  it('Ctrl+Enter triggers commit', async () => {
    const { mockCommit, mockAddToast } = setupMocks({ staged: ['file.ts'] });
    render(<CommitForm />);
    const textarea = screen.getByPlaceholderText('commitMessage');
    fireEvent.change(textarea, { target: { value: 'my commit' } });
    fireEvent.keyDown(textarea, { key: 'Enter', ctrlKey: true });
    await waitFor(() => expect(mockCommit).toHaveBeenCalledWith('my commit'));
    expect(mockAddToast).toHaveBeenCalledWith(expect.objectContaining({ variant: 'success' }));
  });

  it('Cmd+Enter triggers commit', async () => {
    const { mockCommit, mockAddToast } = setupMocks({ staged: ['file.ts'] });
    render(<CommitForm />);
    const textarea = screen.getByPlaceholderText('commitMessage');
    fireEvent.change(textarea, { target: { value: 'mac commit' } });
    fireEvent.keyDown(textarea, { key: 'Enter', metaKey: true });
    await waitFor(() => expect(mockCommit).toHaveBeenCalledWith('mac commit'));
    expect(mockAddToast).toHaveBeenCalledWith(expect.objectContaining({ variant: 'success' }));
  });

  it('on successful commit: clears message and calls addToast with variant success', async () => {
    const { mockCommit, mockAddToast } = setupMocks({ staged: ['file.ts'] });
    render(<CommitForm />);
    const textarea = screen.getByPlaceholderText('commitMessage');
    fireEvent.change(textarea, { target: { value: 'successful commit' } });
    fireEvent.click(screen.getByRole('button', { name: 'commitButton' }));
    await waitFor(() => expect(mockCommit).toHaveBeenCalledWith('successful commit'));
    expect(mockAddToast).toHaveBeenCalledWith(
      expect.objectContaining({ variant: 'success', title: 'committed' }),
    );
    expect((textarea as HTMLTextAreaElement).value).toBe('');
  });

  it('on failed commit: calls addToast with variant error', async () => {
    const error = new Error('commit failed');
    const { mockAddToast } = setupMocks({
      staged: ['file.ts'],
      commitImpl: vi.fn().mockRejectedValue(error),
    });
    render(<CommitForm />);
    const textarea = screen.getByPlaceholderText('commitMessage');
    fireEvent.change(textarea, { target: { value: 'bad commit' } });
    fireEvent.click(screen.getByRole('button', { name: 'commitButton' }));
    await waitFor(() =>
      expect(mockAddToast).toHaveBeenCalledWith(
        expect.objectContaining({ variant: 'error', message: 'commit failed' }),
      ),
    );
  });

  it('blocks committing when git has no identity anywhere', () => {
    setupMocks({ hasIdentity: false });
    render(<CommitForm />);
    fireEvent.change(screen.getByPlaceholderText('commitMessage'), {
      target: { value: 'my commit' },
    });
    expect(screen.getByRole('button', { name: 'commitButton' })).toBeDisabled();
    expect(screen.getByText('noIdentity')).toBeInTheDocument();
  });

  it('does not block when git does have an author', () => {
    setupMocks({ hasIdentity: true });
    render(<CommitForm />);
    fireEvent.change(screen.getByPlaceholderText('commitMessage'), {
      target: { value: 'my commit' },
    });
    expect(screen.getByRole('button', { name: 'commitButton' })).not.toBeDisabled();
    expect(screen.queryByText('noIdentity')).toBeNull();
  });

  it('does not block while the answer is still unknown', () => {
    setupMocks({ hasIdentity: null });
    render(<CommitForm />);
    fireEvent.change(screen.getByPlaceholderText('commitMessage'), {
      target: { value: 'my commit' },
    });
    expect(screen.getByRole('button', { name: 'commitButton' })).not.toBeDisabled();
  });

  describe('merge message', () => {
    const renderMerging = (merging: boolean) => {
      const repoState = {
        commit: vi.fn(),
        status: { staged: [], unstaged: [] },
        conflict: merging ? { kind: 'merge', files: [], ours: 'dev', theirs: 'feature' } : null,
        remoteHost: null,
        hasIdentity: true,
      };
      serveState(useRepoStore, repoState);
      serveState(useUiStore, { addToast: vi.fn(), openSettings: vi.fn() });
    };
    const box = () => screen.getByPlaceholderText('commitMessage') as HTMLTextAreaElement;

    it('is cleared when the merge ends without a commit', async () => {
      renderMerging(true);
      const { rerender } = render(<CommitForm />);
      await waitFor(() => expect(box().value).toBe("Merge branch 'feature' into dev"));
      renderMerging(false);
      rerender(<CommitForm />);
      expect(box().value).toBe('');
    });

    it('stays when the user has edited it', async () => {
      renderMerging(true);
      const { rerender } = render(<CommitForm />);
      await waitFor(() => expect(box().value).not.toBe(''));
      fireEvent.change(box(), { target: { value: 'my own words' } });
      renderMerging(false);
      rerender(<CommitForm />);
      expect(box().value).toBe('my own words');
    });
  });
});
