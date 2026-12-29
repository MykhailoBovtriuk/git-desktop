import { create } from 'zustand';
import { gitApi } from '../api/git-api';
import { errorMessage } from '../lib/error-message';
import { fromEditorText, toEditorText } from '../lib/editor-text';
import { readSession, writeSession } from '../lib/session';
import type { DirEntry, FilePreview } from '../types';

export type LoadedFile = FilePreview | { kind: 'error'; message: string };

export interface FileEdit {
  /** The file as it was when typing started; null until then. */
  base: string | null;
  draft: string | null;
}

export const fileKey = (repoPath: string | null, path: string) => `${repoPath}\0${path}`;

const UNTOUCHED: FileEdit = { base: null, draft: null };

export const editsIn = (
  edits: Record<string, FileEdit>,
  repoPath: string | null,
): [path: string, edit: FileEdit][] => {
  const prefix = fileKey(repoPath, '');
  return Object.entries(edits)
    .filter(([key]) => key.startsWith(prefix))
    .map(([key, edit]) => [key.slice(prefix.length), edit]);
};

interface FilesState {
  repoPath: string | null;
  /** Folder contents by repository path; '' is the root. */
  entries: Record<string, DirEntry[]>;
  expanded: ReadonlySet<string>;
  selected: string | null;
  /** A file opened from elsewhere that the tree has yet to scroll to. */
  revealing: string | null;
  loaded: { key: string; file: LoadedFile } | null;
  /** Files in edit mode by fileKey, so switching repositories loses nothing. */
  edits: Record<string, FileEdit>;
  sync: (repoPath: string) => Promise<void>;
  toggleDir: (dir: string) => Promise<void>;
  select: (path: string) => void;
  reveal: (repoPath: string, path: string) => void;
  revealed: () => void;
  loadFile: (path: string) => Promise<LoadedFile>;
  startEdit: (path: string) => void;
  stopEdit: (path: string) => void;
  type: (path: string, content: string, text: string) => void;
  save: (path: string, confirmOverwrite: () => Promise<boolean>) => Promise<boolean>;
  revert: (path: string) => void;
}

const without = (set: ReadonlySet<string>, item: string) => {
  const next = new Set(set);
  next.delete(item);
  return next;
};

const SESSION_KEY = 'git-desktop-files';

interface FilesSession {
  repoPath: string | null;
  expanded: string[];
  selected: string | null;
}

export const useFilesStore = create<FilesState>()((set, get) => {
  // A read that began before a newer one, or before a save, holds old content.
  let reads = 0;
  const session = readSession<FilesSession>(SESSION_KEY);
  const setEdit = (key: string, edit: FileEdit) =>
    set(s => ({ edits: { ...s.edits, [key]: edit } }));

  const dropEdit = (key: string) =>
    set(s => {
      const { [key]: _gone, ...edits } = s.edits;
      return { edits };
    });

  const loadDir = async (dir: string) => {
    const { repoPath } = get();
    const close = () => set(s => ({ expanded: without(s.expanded, dir) }));
    try {
      const list = await gitApi.listDir(dir);
      if (get().repoPath !== repoPath) return;
      if (list) set(s => ({ entries: { ...s.entries, [dir]: list } }));
      else close();
    } catch (err) {
      if (get().repoPath === repoPath) close();
      throw err;
    }
  };

  return {
    repoPath: session?.repoPath ?? null,
    entries: {},
    expanded: new Set(session?.expanded),
    selected: session?.selected ?? null,
    revealing: null,
    loaded: null,
    edits: {},

    sync: async repoPath => {
      if (get().repoPath !== repoPath) {
        set({ repoPath, entries: {}, expanded: new Set(), selected: null });
      }
      await Promise.allSettled([...get().expanded].map(loadDir));
      if (get().repoPath === repoPath) await loadDir('');
    },

    toggleDir: async dir => {
      if (get().expanded.has(dir)) {
        set(s => ({ expanded: without(s.expanded, dir) }));
        return;
      }
      set(s => ({ expanded: new Set(s.expanded).add(dir) }));
      await loadDir(dir);
    },

    select: path => set({ selected: path }),

    reveal: (repoPath, path) =>
      set(s => {
        const same = s.repoPath === repoPath;
        const parts = path.split('/').slice(0, -1);
        const folders = parts.map((_, i) => parts.slice(0, i + 1).join('/'));
        return {
          repoPath,
          entries: same ? s.entries : {},
          expanded: new Set([...(same ? s.expanded : []), ...folders]),
          selected: path,
          revealing: path,
        };
      }),

    revealed: () => set({ revealing: null }),

    loadFile: async path => {
      const key = fileKey(get().repoPath, path);
      const read = ++reads;
      const file = await gitApi
        .previewFile(path)
        .catch((err: unknown): LoadedFile => ({ kind: 'error', message: errorMessage(err) }));
      if (read === reads) set({ loaded: { key, file } });
      return file;
    },

    startEdit: path => setEdit(fileKey(get().repoPath, path), UNTOUCHED),

    stopEdit: path => dropEdit(fileKey(get().repoPath, path)),

    type: (path, content, text) => {
      const key = fileKey(get().repoPath, path);
      const base = get().edits[key]?.base ?? content;
      setEdit(key, text === toEditorText(base) ? UNTOUCHED : { base, draft: text });
    },

    save: async (path, confirmOverwrite) => {
      const { repoPath } = get();
      const key = fileKey(repoPath, path);
      const { base, draft } = get().edits[key] ?? {};
      if (base == null || draft == null) return false;
      const onDisk = await gitApi.previewFile(path);
      const untouched = onDisk.kind === 'text' && onDisk.content === base;
      if (!untouched && !(await confirmOverwrite())) return false;
      if (get().repoPath !== repoPath) return false;

      const content = fromEditorText(draft, base);
      await gitApi.writeFile(path, content);
      if (get().loaded?.key === key) {
        reads++;
        set({ loaded: { key, file: { kind: 'text', content, utf8: true } } });
      }
      const now = get().edits[key];
      if (now?.draft === draft) dropEdit(key);
      // Typed while the file was being written.
      else if (now) setEdit(key, { base: content, draft: now.draft });
      return true;
    },

    revert: path => setEdit(fileKey(get().repoPath, path), UNTOUCHED),
  };
});

useFilesStore.subscribe(({ repoPath, expanded, selected }, prev) => {
  if (repoPath === prev.repoPath && expanded === prev.expanded && selected === prev.selected)
    return;
  writeSession(SESSION_KEY, { repoPath, expanded: [...expanded], selected } satisfies FilesSession);
});
