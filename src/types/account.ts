import type { GitErrorKind } from '../lib/git-error-mapper';

export type ProviderId =
  | 'github'
  | 'github-enterprise'
  | 'gitlab'
  | 'gitlab-self'
  | 'azure-devops'
  | 'azure-devops-server';

/**
 * A signed-in account as the renderer sees it; tokens never leave the main
 * process.
 */
export interface ProviderAccount {
  id: string;
  repoPath: string;
  providerId: ProviderId;
  host: string;
  displayName: string;
  login: string;
  name: string | null;
  email: string;
  /** Fetched and inlined by the main process: the CSP forbids remote images. */
  avatarDataUrl: string | null;
}

export type AccountGroup = 'github' | 'github-enterprise' | 'gitlab' | 'gitlab-self' | 'other';

export interface ProviderOption {
  id: ProviderId;
  displayName: string;
  group: AccountGroup;
  defaultHost: string | null;
  configured: boolean;
  needsHost: boolean;
  needsClientId: boolean;
  needsClientSecret: boolean;
}

export type ServerProbe = 'ok' | 'mismatch' | 'unreachable';

export interface CredentialHelperEntry {
  url: string | null;
  helper: string;
  scope: 'system' | 'global' | 'local';
  cli: 'gh' | 'glab' | 'gcm' | null;
}

export interface AccountsSnapshot {
  accounts: ProviderAccount[];
  persistent: boolean;
  error: string | null;
  errorLogId?: string | null;
}

export interface ProvidersForHost {
  host: string | null;
  providerId: ProviderId | null;
  options: ProviderOption[];
}

export type AuthSource = 'account' | 'ssh' | 'system' | 'gcm' | 'none';

export type SshCheckReason = 'ok' | 'host-key' | 'key-rejected' | 'unreachable' | 'unknown';

export interface SshCheck {
  ok: boolean;
  login: string | null;
  reason: SshCheckReason;
}

export interface RepoIdentity {
  source: AuthSource;
  host: string | null;
  login: string | null;
  name: string | null;
  avatarDataUrl: string | null;
  ssh: SshCheck | null;
  helpers: CredentialHelperEntry[];
  /** What the service said about a stored credential; null when it was not asked. */
  profile: 'ok' | 'rejected' | 'unavailable' | null;
}

export type RepoTestStep = 'who' | 'read' | 'write';
export type RepoTestSkip = 'detached' | 'no-commits';

export interface RepoTestStepResult {
  step: RepoTestStep;
  ok: boolean;
  skipped?: RepoTestSkip;
  /** The write step passed auth, but the branch is behind the remote. */
  behind?: boolean;
  reasonKind?: GitErrorKind;
  sshReason?: SshCheckReason;
  message: string;
  logId: string | null;
}

export interface RepoTestResult {
  host: string | null;
  login: string | null;
  ok: boolean;
  steps: RepoTestStepResult[];
  at: number;
}

export type SignInPhase = 'choose' | 'existing' | 'browser' | 'waiting' | 'token' | 'error';
