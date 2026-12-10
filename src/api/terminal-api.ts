import { invoke } from './invoke';

type DataListener = (data: string) => void;
const dataListeners = new Map<string, Set<DataListener>>();
let dataUnsubscribe: (() => void) | null = null;

export const terminalApi = {
  available: () => invoke('term:available'),
  shells: () => invoke('term:shells'),
  create: (repoPath: string, shellId: string | null, cols: number, rows: number) =>
    invoke('term:create', repoPath, shellId, cols, rows),
  write: (id: string, data: string) => invoke('term:write', id, data),
  resize: (id: string, cols: number, rows: number) => invoke('term:resize', id, cols, rows),
  kill: (id: string) => invoke('term:kill', id),
  list: (repoPath: string) => invoke('term:list', repoPath),
  buffer: (id: string) => invoke('term:buffer', id),
  openLink: (url: string) => invoke('term:open-link', url),
  onSessionData: (id: string, listener: DataListener): (() => void) => {
    dataUnsubscribe ??= window.electronAPI.onTerminalData((sessionId, data) =>
      dataListeners.get(sessionId)?.forEach(fn => fn(data)),
    );
    let set = dataListeners.get(id);
    if (!set) dataListeners.set(id, (set = new Set()));
    set.add(listener);
    return () => {
      set.delete(listener);
      if (set.size === 0) dataListeners.delete(id);
    };
  },
  onExit: (cb: (id: string, exitCode: number) => void) => window.electronAPI.onTerminalExit(cb),
};
