import { invoke } from './invoke';
import type { GitErrorKind } from '../lib/git-error-mapper';
import type { LogEntry, LogRetention, ReportableOp } from '../types';

export const logApi = {
  list: (repoPath: string | null, before?: number, limit?: number) =>
    invoke('log:list', repoPath, before, limit),
  stats: (repoPath: string | null) => invoke('log:stats', repoPath),
  clear: (repoPath: string | null) => invoke('log:clear', repoPath),
  getRetention: () => invoke('log:get-retention'),
  setRetention: (retention: LogRetention) => invoke('log:set-retention', retention),
  openFolder: (repoPath: string | null) => invoke('log:open-folder', repoPath),
  // Never rejects: reporting a failure must not become one.
  report: (op: ReportableOp, message: string, stack?: string): Promise<string | null> =>
    invoke('log:report', op, message, stack).catch(() => null),
  markKind: (id: string, kind: GitErrorKind): Promise<boolean | null> =>
    invoke('log:mark-kind', id, kind).catch(() => null),
  onEntry: (cb: (entry: LogEntry) => void): (() => void) => window.electronAPI.onLogEntry(cb),
};
