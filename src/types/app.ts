import type { LogEntry } from './log';
import type { UpdateProgress } from './update';

export type IpcResult<T> = { data: T } | { error: string; logId?: string };

export interface ElectronAPI {
  invoke: (channel: string, ...args: unknown[]) => Promise<unknown>;
  onGitChanged: (cb: () => void) => () => void;
  onAccountChanged: (cb: () => void) => () => void;
  onUpdateProgress: (cb: (progress: UpdateProgress) => void) => () => void;
  onLogEntry: (cb: (entry: LogEntry) => void) => () => void;
  onTerminalData: (cb: (id: string, data: string) => void) => () => void;
  onTerminalExit: (cb: (id: string, exitCode: number) => void) => () => void;
  platform: string;
}

declare global {
  interface Window {
    electronAPI: ElectronAPI;
  }
}
