import type {
  AccountsSnapshot,
  AheadBehind,
  AuthSource,
  Branch,
  Commit,
  ConcludeResult,
  ConflictState,
  DirEntry,
  DownloadedUpdate,
  FilePreview,
  GitIdentities,
  GitStatus,
  LogEntry,
  LogRetention,
  LogStats,
  ProviderAccount,
  ProvidersForHost,
  RemoteProtocol,
  RepoIdentity,
  RepoTestResult,
  ServerProbe,
  StashEntry,
  TerminalAvailability,
  TerminalSession,
  TerminalShell,
  UpdateCheckResult,
} from './types';

/**
 * What each invoke channel resolves to. The renderer's invoke takes its result type from
 * here and the main process registers its handlers against it, so the two cannot drift.
 */
export interface IpcContract {
  'account:list': AccountsSnapshot;
  'account:providers': ProvidersForHost;
  'account:auth-source': AuthSource;
  'account:identity': RepoIdentity;
  'account:sign-in': null;
  'account:sign-in-token': ProviderAccount;
  'account:probe-server': ServerProbe;
  'account:test': RepoTestResult;
  'account:open-token-help': null;
  'account:open-org-access': null;
  'account:cancel-sign-in': null;
  'account:sign-out': null;
  'account:forget-system-credential': boolean;
  'app:get-version': string;
  'shell:open-external': null;
  'window:set-titlebar-overlay': null;
  'git:open-repo': {
    root: string;
    remoteUrl: string | null;
    remoteHost: string | null;
    remoteProtocol: RemoteProtocol | null;
  };
  'git:open-dialog': string | null;
  'repo:forget': null;
  'git:get-log': Commit[];
  'git:get-head-commit': string | null;
  'git:get-branches': Branch[];
  'git:get-status': GitStatus & AheadBehind;
  'git:stage-files': null;
  'git:unstage-files': null;
  'git:discard-changes': null;
  'git:restore-to-commit': null;
  'git:commit': string;
  'git:fetch': null;
  'git:pull': string;
  'git:set-pull-rebase': null;
  'git:push': null;
  'git:switch-remote-protocol': {
    url: string | null;
    host: string | null;
    protocol: RemoteProtocol | null;
  };
  'git:push-set-upstream': null;
  'git:create-branch': null;
  'git:checkout': null;
  'git:checkout-force': null;
  'git:merge': null;
  'git:rebase': null;
  'git:apply-patch': null;
  'git:delete-branch': null;
  'git:delete-remote-branch': null;
  'git:get-commit-diff': { path: string; status: string }[];
  'git:get-file-diff': string;
  'git:get-working-diff': string;
  'git:get-staged-diff': string;
  'git:get-conflict-state': ConflictState | null;
  'git:abort-conflict': null;
  'git:conclude-conflict': ConcludeResult;
  'git:files-with-conflict-markers': string[];
  'git:resolve-with': null;
  'git:get-merge-message': string;
  'git:mark-resolved': null;
  'git:has-identity': boolean;
  'git:get-identity': GitIdentities;
  'git:set-identity': null;
  'git:read-file': string;
  'git:write-file': null;
  'git:list-dir': DirEntry[] | null;
  'git:preview-file': FilePreview;
  'git:read-committed': string | null;
  'git:get-stash-list': StashEntry[];
  'git:stash-save': null;
  'git:get-stash-top': string | null;
  'git:stash-apply': null;
  'git:stash-pop': string | null;
  'git:stash-pop-hash': string | null;
  'git:stash-drop': null;
  'git:get-stash-diff': string;
  'log:list': LogEntry[];
  'log:stats': LogStats;
  'log:clear': null;
  'log:get-retention': LogRetention;
  'log:set-retention': null;
  'log:open-folder': null;
  'log:report': string;
  'log:mark-kind': boolean;
  'term:available': TerminalAvailability;
  'term:shells': TerminalShell[];
  'term:create': TerminalSession;
  'term:write': null;
  'term:resize': null;
  'term:kill': null;
  'term:list': TerminalSession[];
  'term:buffer': string;
  'term:open-link': null;
  'app:check-for-update': UpdateCheckResult;
  'app:download-update': DownloadedUpdate;
  'app:cancel-update-download': null;
  'app:install-update': null;
}

export type IpcChannel = keyof IpcContract;
