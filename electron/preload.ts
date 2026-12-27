import { contextBridge, ipcRenderer, type IpcRendererEvent } from 'electron';
import type { ElectronAPI, LogEntry, UpdateProgress } from '../src/types';
import type { IpcChannel } from '../src/ipc-contract';

const ALLOWED_CHANNELS: ReadonlySet<string> = new Set<IpcChannel>([
  'git:open-repo',
  'git:open-dialog',
  'git:get-log',
  'git:get-head-commit',
  'git:get-branches',
  'git:get-status',
  'git:stage-files',
  'git:unstage-files',
  'git:discard-changes',
  'git:restore-to-commit',
  'git:commit',
  'git:fetch',
  'git:pull',
  'git:set-pull-rebase',
  'git:push',
  'git:push-set-upstream',
  'git:switch-remote-protocol',
  'git:create-branch',
  'git:checkout',
  'git:checkout-force',
  'git:merge',
  'git:rebase',
  'git:apply-patch',
  'git:delete-branch',
  'git:delete-remote-branch',
  'git:get-commit-diff',
  'git:get-file-diff',
  'git:get-working-diff',
  'git:get-staged-diff',
  'git:get-conflict-state',
  'git:abort-conflict',
  'git:conclude-conflict',
  'git:get-merge-message',
  'git:mark-resolved',
  'git:resolve-with',
  'git:files-with-conflict-markers',
  'git:get-stash-list',
  'git:stash-save',
  'git:stash-apply',
  'git:stash-pop',
  'git:stash-pop-hash',
  'git:stash-drop',
  'git:get-stash-diff',
  'git:get-stash-top',
  'git:has-identity',
  'git:get-identity',
  'git:set-identity',
  'git:read-file',
  'git:write-file',
  'git:list-dir',
  'git:preview-file',
  'git:read-committed',
  'account:list',
  'account:providers',
  'account:auth-source',
  'account:identity',
  'account:sign-in',
  'account:sign-in-token',
  'account:probe-server',
  'account:test',
  'account:open-token-help',
  'account:open-org-access',
  'account:cancel-sign-in',
  'account:sign-out',
  'account:forget-system-credential',
  'app:get-version',
  'app:check-for-update',
  'app:download-update',
  'app:cancel-update-download',
  'app:install-update',
  'log:list',
  'log:stats',
  'log:clear',
  'log:get-retention',
  'log:set-retention',
  'log:open-folder',
  'log:report',
  'log:mark-kind',
  'repo:forget',
  'term:available',
  'term:shells',
  'term:create',
  'term:write',
  'term:resize',
  'term:kill',
  'term:list',
  'term:buffer',
  'term:open-link',
  'shell:open-external',
  'window:set-titlebar-overlay',
]);

function subscribe<Args extends unknown[]>(channel: string) {
  return (cb: (...args: Args) => void) => {
    const listener = (_e: IpcRendererEvent, ...args: unknown[]) => cb(...(args as Args));
    ipcRenderer.on(channel, listener);
    return () => {
      ipcRenderer.removeListener(channel, listener);
    };
  };
}

contextBridge.exposeInMainWorld('electronAPI', {
  invoke: (channel: string, ...args: unknown[]) => {
    if (!ALLOWED_CHANNELS.has(channel)) {
      throw new Error(`Blocked IPC channel: ${channel}`);
    }
    return ipcRenderer.invoke(channel, ...args);
  },
  onGitChanged: subscribe<[]>('repo:changed'),
  onAccountChanged: subscribe<[]>('account:changed'),
  onUpdateProgress: subscribe<[UpdateProgress]>('app:update-progress'),
  onLogEntry: subscribe<[LogEntry]>('log:entry'),
  onTerminalData: subscribe<[id: string, data: string]>('term:data'),
  onTerminalExit: subscribe<[id: string, exitCode: number]>('term:exit'),
  platform: process.platform,
} satisfies ElectronAPI);
