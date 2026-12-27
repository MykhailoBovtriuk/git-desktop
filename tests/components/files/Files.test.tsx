// @vitest-environment jsdom
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (k: string) => k }),
}));
const scrollToIndex = vi.hoisted(() => vi.fn());
// jsdom has no layout, so the real virtualizer renders nothing.
vi.mock('@tanstack/react-virtual', () => ({
  useVirtualizer: ({ count }: { count: number }) => ({
    getTotalSize: () => count * 16,
    getVirtualItems: () =>
      Array.from({ length: count }, (_, index) => ({ index, start: index * 16 })),
    measureElement: () => {},
    measure: () => {},
    scrollToIndex,
  }),
}));
vi.mock('../../../src/api/git-api', () => ({
  gitApi: { listDir: vi.fn(), previewFile: vi.fn(), readCommitted: vi.fn(), writeFile: vi.fn() },
}));

import { FilesPanel } from '../../../src/components/files/FilesPanel';
import { FileViewer } from '../../../src/components/files/FileViewer';
import { gitApi } from '../../../src/api/git-api';
import { changedPaths } from '../../../src/components/files/changed-paths';
import { fileKey, useFilesStore } from '../../../src/stores/files-store';
import { useRepoStore } from '../../../src/stores/repo-store';
import { useUiStore } from '../../../src/stores/ui-store';
import type { DirEntry, GitStatus } from '../../../src/types';

let tree: Record<string, DirEntry[]>;

const refresh = () =>
  act(async () => useRepoStore.setState({ status: { staged: [], unstaged: [] } }));
const show = () =>
  render(
    <>
      <FilesPanel />
      <FileViewer />
    </>,
  );
const row = (name: string) => screen.getByRole('button', { name });

beforeEach(() => {
  tree = {
    '': [
      { name: 'src', isDir: true },
      { name: 'README', isDir: false },
    ],
    src: [{ name: 'main', isDir: false }],
  };
  vi.mocked(gitApi.listDir).mockReset();
  vi.mocked(gitApi.listDir).mockImplementation(async dir => tree[dir] ?? null);
  vi.mocked(gitApi.previewFile).mockReset();
  vi.mocked(gitApi.previewFile).mockResolvedValue({
    kind: 'text',
    content: 'one\ntwo\n',
    utf8: true,
  });
  vi.mocked(gitApi.readCommitted).mockReset();
  vi.mocked(gitApi.readCommitted).mockResolvedValue('one\ntwo\n');
  vi.mocked(gitApi.writeFile).mockReset();
  vi.mocked(gitApi.writeFile).mockResolvedValue(null);
  useFilesStore.setState({
    repoPath: null,
    entries: {},
    expanded: new Set(),
    selected: null,
    revealing: null,
    loaded: null,
    edits: {},
  });
  useRepoStore.setState({
    repoPath: '/repo',
    refresh: async () => {},
    status: { staged: [], unstaged: [] },
  });
  useUiStore.setState({ toasts: [], confirmRequest: null });
});

describe('project files', () => {
  it('opens and closes a folder, reading it only when opened', async () => {
    show();
    const src = await screen.findByRole('button', { name: 'src' });
    expect(src).toHaveAttribute('aria-expanded', 'false');
    expect(gitApi.listDir).not.toHaveBeenCalledWith('src');

    fireEvent.click(src);
    expect(await screen.findByRole('button', { name: 'main' })).toBeInTheDocument();
    fireEvent.click(row('src'));
    expect(screen.queryByRole('button', { name: 'main' })).toBeNull();
  });

  it('shows the clicked file with line numbers', async () => {
    show();
    fireEvent.click(await screen.findByRole('button', { name: 'src' }));
    fireEvent.click(await screen.findByRole('button', { name: 'main' }));
    expect(await screen.findByText('two')).toBeInTheDocument();
    expect(screen.getByText('src/main')).toBeInTheDocument();
    expect(screen.getByText('2')).toBeInTheDocument();
    expect(screen.queryByText('3')).toBeNull();
    expect(gitApi.previewFile).toHaveBeenCalledWith('src/main');
  });

  it.each(['binary', 'missing'] as const)('says why a %s file is not shown', async kind => {
    vi.mocked(gitApi.previewFile).mockResolvedValue({ kind });
    show();
    fireEvent.click(await screen.findByRole('button', { name: 'README' }));
    expect(await screen.findByText(kind)).toBeInTheDocument();
  });

  it('follows changes on disk after a refresh and closes a folder that is gone', async () => {
    show();
    fireEvent.click(await screen.findByRole('button', { name: 'src' }));
    await screen.findByRole('button', { name: 'main' });
    fireEvent.click(row('README'));
    await screen.findByText('two');

    delete tree.src;
    tree[''] = [{ name: 'README', isDir: false }];
    vi.mocked(gitApi.previewFile).mockResolvedValue({
      kind: 'text',
      content: 'changed',
      utf8: true,
    });
    await refresh();
    expect(await screen.findByText('changed')).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByRole('button', { name: 'src' })).toBeNull());
    expect(useFilesStore.getState().expanded.size).toBe(0);
  });

  it('starts over in another repository', async () => {
    show();
    fireEvent.click(await screen.findByRole('button', { name: 'README' }));
    await screen.findByText('two');
    tree = { '': [{ name: 'other', isDir: false }] };
    await act(async () => useRepoStore.setState({ repoPath: '/other' }));
    expect(await screen.findByRole('button', { name: 'other' })).toBeInTheDocument();
    expect(screen.getByText('selectHint')).toBeInTheDocument();
  });

  it('closes a folder it cannot read and says so', async () => {
    show();
    const src = await screen.findByRole('button', { name: 'src' });
    vi.mocked(gitApi.listDir).mockRejectedValueOnce(new Error('EACCES'));
    fireEvent.click(src);
    await waitFor(() => expect(useUiStore.getState().toasts[0]?.message).toBe('EACCES'));
    expect(row('src')).toHaveAttribute('aria-expanded', 'false');
  });
});

describe('editing a file', () => {
  const editor = () => screen.findByRole<HTMLTextAreaElement>('textbox', { name: 'README' });
  const type = (box: HTMLElement, value: string) => fireEvent.change(box, { target: { value } });
  const startEditing = async () => {
    show();
    fireEvent.click(await screen.findByRole('button', { name: 'edit: README' }));
    return editor();
  };
  const onDisk = (content: string, utf8 = true) =>
    vi.mocked(gitApi.previewFile).mockResolvedValue({ kind: 'text', content, utf8 });

  it('is read only until the pencil is pressed, which then shows as active', async () => {
    show();
    fireEvent.click(await screen.findByRole('button', { name: 'README' }));
    await screen.findByText('two');
    expect(screen.queryByRole('textbox')).toBeNull();

    fireEvent.click(row('edit: README'));
    expect(await editor()).toHaveValue('one\ntwo\n');
    expect(row('stopEditing: README')).toHaveAttribute('aria-pressed', 'true');

    fireEvent.click(row('stopEditing: README'));
    await waitFor(() => expect(screen.queryByRole('textbox')).toBeNull());
  });

  it('offers no pencil on folders', async () => {
    show();
    await screen.findByRole('button', { name: 'src' });
    expect(screen.queryByRole('button', { name: 'edit: src' })).toBeNull();
  });

  it('saves with the button, keeping CRLF line endings', async () => {
    onDisk('one\r\ntwo\r\n');
    const box = await startEditing();
    expect(row('save')).toBeDisabled();
    type(box, 'one\nTWO\n');
    fireEvent.click(row('save'));
    await waitFor(() => expect(gitApi.writeFile).toHaveBeenCalledWith('README', 'one\r\nTWO\r\n'));
    // Saving ends the edit and stays on the file.
    await waitFor(() => expect(screen.queryByRole('textbox')).toBeNull());
    expect(screen.getByText('TWO')).toBeInTheDocument();
    expect(row('README')).toHaveAttribute('aria-current', 'true');
    expect(row('edit: README')).toHaveAttribute('aria-pressed', 'false');
  });

  it('saves with the shortcut', async () => {
    type(await startEditing(), 'new');
    fireEvent.keyDown(window, { key: 's', metaKey: true });
    await waitFor(() => expect(gitApi.writeFile).toHaveBeenCalledWith('README', 'new'));
  });

  const answer = (ok: boolean) => act(async () => useUiStore.getState().resolveConfirm(ok));
  const openMain = async () => {
    fireEvent.click(row('src'));
    fireEvent.click(await screen.findByRole('button', { name: 'main' }));
  };

  it('asks before leaving unsaved text for another file, and stays on a no', async () => {
    type(await startEditing(), 'draft');
    await openMain();
    expect(useUiStore.getState().confirmRequest?.title).toBe('leaveTitle');
    await answer(false);
    expect(await editor()).toHaveValue('draft');

    fireEvent.click(row('main'));
    await answer(true);
    await waitFor(() => expect(row('main')).toHaveAttribute('aria-current', 'true'));
    expect(useFilesStore.getState().edits).toEqual({});
    fireEvent.click(row('README'));
    await screen.findByText('two');
    expect(screen.queryByRole('textbox')).toBeNull();
    expect(gitApi.writeFile).not.toHaveBeenCalled();
  });

  const chooseSave = () =>
    act(async () => {
      useUiStore.getState().confirmRequest?.alternative?.onChoose();
      useUiStore.getState().resolveConfirm(false);
    });

  it('can save on the way to another file', async () => {
    type(await startEditing(), 'draft');
    await openMain();
    await chooseSave();
    expect(gitApi.writeFile).toHaveBeenCalledWith('README', 'draft');
    await waitFor(() => expect(row('main')).toHaveAttribute('aria-current', 'true'));
    expect(useFilesStore.getState().edits).toEqual({});
  });

  it('stays on the file when that save fails', async () => {
    type(await startEditing(), 'draft');
    vi.mocked(gitApi.writeFile).mockRejectedValue(new Error('EACCES'));
    fireEvent.click(row('common:cancel'));
    await chooseSave();
    expect(useUiStore.getState().toasts[0]?.message).toBe('EACCES');
    expect(await editor()).toHaveValue('draft');
  });

  it('asks the same when the pencil of another file is pressed', async () => {
    type(await startEditing(), 'draft');
    fireEvent.click(row('src'));
    fireEvent.click(await screen.findByRole('button', { name: 'edit: main' }));
    await answer(false);
    expect(await editor()).toHaveValue('draft');
    expect(Object.keys(useFilesStore.getState().edits)).toEqual([fileKey('/repo', 'README')]);

    fireEvent.click(row('edit: main'));
    await answer(true);
    expect(await screen.findByRole('textbox', { name: 'src/main' })).toBeInTheDocument();
    expect(Object.keys(useFilesStore.getState().edits)).toEqual([fileKey('/repo', 'src/main')]);
  });

  it('leaves edit mode without asking when nothing is unsaved', async () => {
    await startEditing();
    await openMain();
    await waitFor(() => expect(row('main')).toHaveAttribute('aria-current', 'true'));
    expect(useUiStore.getState().confirmRequest).toBeNull();
    expect(useFilesStore.getState().edits).toEqual({});
  });

  it('asks before dropping unsaved text', async () => {
    type(await startEditing(), 'draft');
    fireEvent.click(row('stopEditing: README'));
    await act(async () => useUiStore.getState().resolveConfirm(false));
    expect(await editor()).toHaveValue('draft');

    fireEvent.click(row('stopEditing: README'));
    await act(async () => useUiStore.getState().resolveConfirm(true));
    expect(screen.queryByRole('textbox')).toBeNull();
    expect(gitApi.writeFile).not.toHaveBeenCalled();
  });

  it('leaves edit mode from the file itself, asking only about unsaved text', async () => {
    type(await startEditing(), 'draft');
    fireEvent.click(row('common:cancel'));
    expect(useUiStore.getState().confirmRequest?.title).toBe('leaveTitle');
    await act(async () => useUiStore.getState().resolveConfirm(true));
    expect(screen.queryByRole('textbox')).toBeNull();

    fireEvent.click(row('edit: README'));
    await editor();
    fireEvent.click(row('common:cancel'));
    await waitFor(() => expect(screen.queryByRole('textbox')).toBeNull());
    expect(useUiStore.getState().confirmRequest).toBeNull();
    expect(row('README')).toHaveAttribute('aria-current', 'true');
  });

  it('asks before overwriting a file changed on disk meanwhile', async () => {
    type(await startEditing(), 'draft');
    onDisk('changed by someone else');
    fireEvent.click(row('save'));
    await waitFor(() => expect(useUiStore.getState().confirmRequest).not.toBeNull());
    await act(async () => useUiStore.getState().resolveConfirm(false));
    expect(gitApi.writeFile).not.toHaveBeenCalled();
    expect(await editor()).toHaveValue('draft');
  });

  it('keeps the text when saving fails', async () => {
    type(await startEditing(), 'draft');
    vi.mocked(gitApi.writeFile).mockRejectedValue(new Error('EACCES'));
    fireEvent.click(row('save'));
    await waitFor(() => expect(useUiStore.getState().toasts[0]?.message).toBe('EACCES'));
    expect(await editor()).toHaveValue('draft');
  });

  const confirm = () => act(async () => useUiStore.getState().resolveConfirm(true));

  it('discards unsaved text without touching the file', async () => {
    const box = await startEditing();
    expect(row('revert')).toBeDisabled();
    type(box, 'draft');
    fireEvent.click(row('revert'));
    await confirm();
    expect(await editor()).toHaveValue('one\ntwo\n');
    expect(row('revert')).toBeDisabled();
    expect(gitApi.writeFile).not.toHaveBeenCalled();
  });

  it('keeps editing when more was typed while the file was being written', async () => {
    let written = () => {};
    vi.mocked(gitApi.writeFile).mockReturnValue(new Promise(r => (written = () => r(null))));
    const box = await startEditing();
    type(box, 'first');
    fireEvent.click(row('save'));
    await waitFor(() => expect(gitApi.writeFile).toHaveBeenCalled());
    type(box, 'first and more');
    await act(async () => written());
    expect(await editor()).toHaveValue('first and more');
    expect(row('save')).toBeEnabled();
  });

  it('marks lines that differ from the last commit, unsaved ones included', async () => {
    const marked = () =>
      [...document.querySelectorAll('[data-index]')].flatMap(e =>
        e.className.includes('bg-green') ? [Number(e.getAttribute('data-index')) + 1] : [],
      );
    vi.mocked(gitApi.readCommitted).mockResolvedValue('one\n');
    const box = await startEditing();
    await waitFor(() => expect(marked()).toEqual([2]));
    type(box, 'zero\none\ntwo\n');
    expect(marked()).toEqual([1, 3]);
  });

  it('does not edit a file it cannot write back unharmed', async () => {
    onDisk('caf\uFFFD', false);
    show();
    fireEvent.click(await screen.findByRole('button', { name: 'edit: README' }));
    await waitFor(() => expect(useUiStore.getState().toasts[0]?.message).toBe('notUtf8'));
    expect(screen.queryByRole('textbox')).toBeNull();
  });
});

describe('changed files', () => {
  it('marks a changed file and the folders above it, not the rest', async () => {
    useRepoStore.setState({
      status: { staged: [], unstaged: [{ path: 'src/main', status: 'M', staged: false }] },
    });
    show();
    fireEvent.click(await screen.findByRole('button', { name: 'src' }));
    await screen.findByRole('button', { name: 'main' });
    expect(screen.getAllByTitle('changedInside')).toHaveLength(1);
    expect(screen.getAllByTitle('changed')).toHaveLength(1);
  });

  const open = async (status: 'M' | 'N' | 'U') => {
    const restoreToCommit = vi.fn().mockResolvedValue(undefined);
    useRepoStore.setState({
      restoreToCommit,
      status: { staged: [], unstaged: [{ path: 'README', status, staged: false }] },
    });
    show();
    fireEvent.click(await screen.findByRole('button', { name: 'README' }));
    await screen.findByText('two');
    return restoreToCommit;
  };

  it.each([
    ['M', 'restoreMessage'],
    ['N', 'restoreNewMessage'],
  ] as const)('discards a %s file without the pencil, after asking', async (status, message) => {
    const restoreToCommit = await open(status);
    expect(screen.queryByRole('button', { name: 'save' })).toBeNull();
    fireEvent.click(row('revert'));
    expect(useUiStore.getState().confirmRequest?.message).toBe(message);
    expect(restoreToCommit).not.toHaveBeenCalled();
    await act(async () => useUiStore.getState().resolveConfirm(true));
    expect(restoreToCommit).toHaveBeenCalledWith('README');
  });

  it('offers no discard for a conflicted file', async () => {
    await open('U');
    expect(screen.queryByRole('button', { name: 'revert' })).toBeNull();
  });

  it('with the pencil on, undoes the edit first and the older changes next', async () => {
    const restoreToCommit = await open('M');
    fireEvent.click(row('edit: README'));
    const box = await screen.findByRole('textbox');
    fireEvent.change(box, { target: { value: 'draft' } });
    fireEvent.click(row('revert'));
    await act(async () => useUiStore.getState().resolveConfirm(true));
    expect(box).toHaveValue('one\ntwo\n');
    expect(restoreToCommit).not.toHaveBeenCalled();

    fireEvent.click(row('revert'));
    await act(async () => useUiStore.getState().resolveConfirm(true));
    expect(restoreToCommit).toHaveBeenCalledWith('README');
  });

  it('counts unsaved text of this repository, not deleted files', () => {
    const edit = { base: 'a', draft: 'b', original: 'a', saved: null };
    const status: GitStatus = {
      staged: [{ path: 'gone/old.ts', status: 'D', staged: true }],
      unstaged: [{ path: 'nested/repo/', status: 'N', staged: false }],
    };
    const edits = {
      [fileKey('/repo', 'a/b/c.ts')]: edit,
      [fileKey('/repo', 'idle.ts')]: { ...edit, draft: null },
      [fileKey('/other', 'x.ts')]: edit,
    };
    expect([...changedPaths(status, edits, '/repo')].sort()).toEqual([
      'a',
      'a/b',
      'a/b/c.ts',
      'nested',
      'nested/repo',
    ]);
  });
});

it('reveals a file: opens the folders above it, scrolls to it, read only', async () => {
  tree['src'] = [{ name: 'deep', isDir: true }];
  tree['src/deep'] = [{ name: 'main', isDir: false }];
  useFilesStore.getState().reveal('/repo', 'src/deep/main');
  show();
  expect(await screen.findByRole('button', { name: 'main' })).toHaveAttribute(
    'aria-current',
    'true',
  );
  expect(await screen.findByText('two')).toBeInTheDocument();
  expect(scrollToIndex).toHaveBeenCalledWith(2, { align: 'center' });
  expect(useFilesStore.getState().revealing).toBeNull();
  expect(screen.queryByRole('textbox')).toBeNull();
});
