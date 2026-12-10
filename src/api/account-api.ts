import type { ProviderId, RemoteProtocol } from '../types';
import { invoke } from './invoke';

export const accountApi = {
  list: () => invoke('account:list'),
  providersFor: (host: string | null) => invoke('account:providers', host),
  authSource: (host: string, protocol: RemoteProtocol | null, repoPath: string | null) =>
    invoke('account:auth-source', host, protocol, repoPath),
  identity: (repoPath: string) => invoke('account:identity', repoPath),
  signIn: (
    providerId: ProviderId,
    host: string,
    repoPath: string,
    clientId?: string,
    clientSecret?: string,
  ) => invoke('account:sign-in', providerId, host, repoPath, clientId, clientSecret),
  signInWithToken: (providerId: ProviderId, host: string, token: string, repoPath: string) =>
    invoke('account:sign-in-token', providerId, host, token, repoPath),
  probeServer: (providerId: ProviderId, host: string, repoPath: string | null) =>
    invoke('account:probe-server', providerId, host, repoPath),
  test: (repoPath: string) => invoke('account:test', repoPath),
  openTokenHelp: (providerId: ProviderId, host: string) =>
    invoke('account:open-token-help', providerId, host),
  openOrgAccess: (repoPath: string | null) => invoke('account:open-org-access', repoPath),
  cancelSignIn: () => invoke('account:cancel-sign-in'),
  signOut: (repoPath: string) => invoke('account:sign-out', repoPath),
  forgetSystemCredential: (host: string, repoPath: string | null) =>
    invoke('account:forget-system-credential', host, repoPath),
  onAccountChanged: (cb: () => void) => window.electronAPI.onAccountChanged(cb),
};
