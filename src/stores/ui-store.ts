import { create } from 'zustand';
import { readSession, writeSession } from '../lib/session';
import type { ActiveView, OverlayView, Toast, ToastVariant } from '../types';

type SelectedFileArea = 'staged' | 'unstaged' | 'commit';
export type SettingsCategory =
  'general' | 'accounts' | 'git' | 'diff' | 'terminal' | 'logs' | 'updates';

export type RightPanelTab = 'logs' | 'terminal';
export type SidebarPanel = 'git' | 'files';

const OVERLAY_VIEWS = new Set<ActiveView>(['settings', 'about']);
export const isOverlayView = (view: ActiveView): boolean => OVERLAY_VIEWS.has(view);

interface ConfirmOptions {
  title: string;
  message: string;
  confirmLabel: string;
  danger?: boolean;
  /** A third way out; the request itself then resolves to false. */
  alternative?: { label: string; onChoose: () => void };
}

interface UiState {
  activeView: ActiveView;
  previousView: ActiveView;
  /** Where the Git icon returns to from the project files. */
  gitView: ActiveView;
  selectedCommit: string | null;
  selectedFile: string | null;
  selectedFileArea: SelectedFileArea | null;
  activeMergeFile: string | null;
  deferredConflict: string | null;
  toasts: Toast[];
  selectedStash: number | null;
  /**
   * The new-branch dialog. Kept here rather than in the branch dropdown because
   * the dropdown closes the moment it is opened.
   */
  newBranchOpen: boolean;
  connectionOpen: boolean;
  rightPanel: RightPanelTab | null;
  /**
   * Set the first time the terminal tab opens and never cleared: from then on
   * its view stays mounted (hidden) so switching tabs never rebuilds xterm.
   */
  terminalMounted: boolean;
  settingsCategory: SettingsCategory;
  setSettingsCategory: (category: SettingsCategory) => void;
  openSettings: (category?: SettingsCategory) => void;
  sidebarOpen: boolean;
  toggleSidebar: (panel?: SidebarPanel) => void;
  toggleRightPanel: (tab: RightPanelTab) => void;
  openRightPanel: (tab: RightPanelTab) => void;
  closeRightPanel: () => void;
  setActiveView: (view: ActiveView) => void;
  openOverlayView: (view: OverlayView) => void;
  closeOverlays: () => void;
  openNewBranch: () => void;
  closeNewBranch: () => void;
  openConnection: () => void;
  closeConnection: () => void;
  setSelectedCommit: (hash: string | null) => void;
  setSelectedFile: (path: string | null, area?: SelectedFileArea) => void;
  setActiveMergeFile: (path: string | null) => void;
  openMergeEditor: (path: string) => void;
  deferConflict: (key: string | null) => void;
  addToast: (toast: {
    variant: ToastVariant;
    title: string;
    message: string;
    action?: Toast['action'];
    details?: Toast['details'];
  }) => void;
  removeToast: (id: string) => void;
  setSelectedStash: (index: number | null) => void;
  confirmRequest: (ConfirmOptions & { resolve: (ok: boolean) => void }) | null;
  requestConfirm: (opts: ConfirmOptions) => Promise<boolean>;
  confirmDanger: (label: string, message: string, title?: string) => Promise<boolean>;
  resolveConfirm: (ok: boolean) => void;
}

const FILES_OPEN_KEY = 'git-desktop-files-open';

export const useUiStore = create<UiState>()((set, get) => ({
  activeView: readSession<boolean>(FILES_OPEN_KEY) ? 'files' : 'changes',
  previousView: 'changes',
  gitView: 'changes',
  selectedCommit: null,
  selectedFile: null,
  selectedFileArea: null,
  activeMergeFile: null,
  deferredConflict: null,
  toasts: [],
  selectedStash: null,
  newBranchOpen: false,
  connectionOpen: false,
  rightPanel: null,
  terminalMounted: false,
  settingsCategory: 'general',
  sidebarOpen: true,

  setActiveView: view => set({ activeView: view }),
  openOverlayView: view =>
    set(s =>
      isOverlayView(s.activeView)
        ? { activeView: view }
        : { activeView: view, previousView: s.activeView },
    ),
  setSettingsCategory: settingsCategory => set({ settingsCategory }),
  openSettings: category => {
    if (category) set({ settingsCategory: category });
    get().openOverlayView('settings');
  },
  closeOverlays: () =>
    set(s => (isOverlayView(s.activeView) ? { activeView: s.previousView } : {})),
  openNewBranch: () => set({ newBranchOpen: true }),
  closeNewBranch: () => set({ newBranchOpen: false }),
  openConnection: () => set({ connectionOpen: true }),
  closeConnection: () => set({ connectionOpen: false }),
  toggleSidebar: panel =>
    set(s => {
      const overlay = isOverlayView(s.activeView);
      const view = overlay ? s.previousView : s.activeView;
      const shown: SidebarPanel = view === 'files' ? 'files' : 'git';
      const target = panel ?? shown;
      if (target === shown) {
        return overlay ? { activeView: view, sidebarOpen: true } : { sidebarOpen: !s.sidebarOpen };
      }
      if (target === 'git') return { activeView: s.gitView, sidebarOpen: true };
      return {
        activeView: 'files',
        // The conflict may be over by the time the user is back.
        gitView: view === 'merge-editor' ? 'changes' : view,
        sidebarOpen: true,
      };
    }),
  toggleRightPanel: tab =>
    set(s => ({
      rightPanel: s.rightPanel === tab ? null : tab,
      terminalMounted: s.terminalMounted || tab === 'terminal',
    })),
  openRightPanel: tab =>
    set(s => ({ rightPanel: tab, terminalMounted: s.terminalMounted || tab === 'terminal' })),
  closeRightPanel: () => set({ rightPanel: null }),
  setSelectedCommit: hash => set({ selectedCommit: hash }),
  setSelectedFile: (path, area) =>
    set({ selectedFile: path, selectedFileArea: path ? (area ?? null) : null }),
  setActiveMergeFile: path => set({ activeMergeFile: path }),
  openMergeEditor: path => {
    set({ activeMergeFile: path });
    get().setActiveView('merge-editor');
  },
  deferConflict: key => set({ deferredConflict: key }),
  addToast: toast =>
    set(s => ({
      toasts: [...s.toasts, { ...toast, id: crypto.randomUUID() }],
    })),
  removeToast: id => set(s => ({ toasts: s.toasts.filter(t => t.id !== id) })),
  setSelectedStash: index => set({ selectedStash: index }),

  confirmRequest: null,
  requestConfirm: opts =>
    new Promise<boolean>(resolve => {
      get().confirmRequest?.resolve(false);
      set({ confirmRequest: { ...opts, resolve } });
    }),
  confirmDanger: (label, message, title = label) =>
    get().requestConfirm({ title, message, confirmLabel: label, danger: true }),
  resolveConfirm: ok => {
    const request = get().confirmRequest;
    if (!request) return;
    set({ confirmRequest: null });
    request.resolve(ok);
  },
}));

// The window reloads by itself in development, when the repository open in it is
// the one Vite serves: saving a file there must not throw the user back to Git.
useUiStore.subscribe((s, prev) => {
  if (s.activeView !== prev.activeView) writeSession(FILES_OPEN_KEY, s.activeView === 'files');
});
