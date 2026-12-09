import type {
  AheadBehind,
  Commit,
  Branch,
  ConcludeResult,
  ConflictKind,
  ConflictSide,
  ConflictState,
  GitIdentities,
  GitIdentity,
  GitStatus,
  PullMode,
  RemoteProtocol,
  StashEntry,
  SwitchableProtocol,
} from '../types';
import { invoke } from './invoke';

type StatusResult = GitStatus & AheadBehind;

export const gitApi = {
  openRepo: (path: string) =>
    invoke<{
      root: string;
      remoteUrl: string | null;
      remoteHost: string | null;
      remoteProtocol: RemoteProtocol | null;
    }>('git:open-repo', path),
  openDialog: () => invoke<string | null>('git:open-dialog'),
  forgetRepo: (path: string) => invoke<null>('repo:forget', path),
  getLog: (limit: number, offset: number) => invoke<Commit[]>('git:get-log', limit, offset),
  getHeadCommit: () => invoke<string | null>('git:get-head-commit'),
  getBranches: () => invoke<Branch[]>('git:get-branches'),
  getStatus: () => invoke<StatusResult>('git:get-status'),
  stageFiles: (paths: string[]) => invoke<null>('git:stage-files', paths),
  unstageFiles: (paths: string[]) => invoke<null>('git:unstage-files', paths),
  discardChanges: (paths: string[]) => invoke<null>('git:discard-changes', paths),
  commit: (message: string) => invoke<string>('git:commit', message),
  fetch: () => invoke<null>('git:fetch'),
  pull: (mode: PullMode | null = null) => invoke<string>('git:pull', mode),
  setPullRebase: (rebase: boolean) => invoke<null>('git:set-pull-rebase', rebase),
  push: () => invoke<null>('git:push'),
  switchRemoteProtocol: (to: SwitchableProtocol) =>
    invoke<{ url: string | null; host: string | null; protocol: RemoteProtocol | null }>(
      'git:switch-remote-protocol',
      to,
    ),
  pushSetUpstream: (remote: string, branch: string) =>
    invoke<null>('git:push-set-upstream', remote, branch),
  createBranch: (name: string) => invoke<null>('git:create-branch', name),
  checkout: (branch: string) => invoke<null>('git:checkout', branch),
  checkoutForce: (branch: string) => invoke<null>('git:checkout-force', branch),
  merge: (branch: string) => invoke<{ conflicts: string[] }>('git:merge', branch),
  rebase: (branch: string) => invoke<null>('git:rebase', branch),
  isRebasing: () => invoke<boolean>('git:is-rebasing'),
  abortRebase: () => invoke<null>('git:abort-rebase'),
  continueRebase: () => invoke<null>('git:continue-rebase'),
  applyPatch: (patch: string, opts?: { cached?: boolean; reverse?: boolean }) =>
    invoke<null>('git:apply-patch', patch, opts),
  deleteBranch: (branch: string, force?: boolean) =>
    invoke<null>('git:delete-branch', branch, force),
  deleteRemoteBranch: (remote: string, branch: string) =>
    invoke<null>('git:delete-remote-branch', remote, branch),
  getCommitDiff: (hash: string) =>
    invoke<{ path: string; status: string }[]>('git:get-commit-diff', hash),
  getFileDiff: (hash: string, filePath: string, ignoreWhitespace = false) =>
    invoke<string>('git:get-file-diff', hash, filePath, ignoreWhitespace),
  getWorkingDiff: (filePath: string, ignoreWhitespace = false) =>
    invoke<string>('git:get-working-diff', filePath, ignoreWhitespace),
  getStagedDiff: (filePath: string, ignoreWhitespace = false) =>
    invoke<string>('git:get-staged-diff', filePath, ignoreWhitespace),
  getConflictState: () => invoke<ConflictState | null>('git:get-conflict-state'),
  abortConflict: (kind: ConflictKind) => invoke<null>('git:abort-conflict', kind),
  concludeConflict: (kind: ConflictKind, files: string[], dropStash: string | null) =>
    invoke<ConcludeResult>('git:conclude-conflict', kind, files, dropStash),
  filesWithConflictMarkers: (paths: string[]) =>
    invoke<string[]>('git:files-with-conflict-markers', paths),
  resolveWith: (filePath: string, side: ConflictSide) =>
    invoke<null>('git:resolve-with', filePath, side),
  isMerging: () => invoke<boolean>('git:is-merging'),
  getMergeMessage: () => invoke<string>('git:get-merge-message'),
  markResolved: (filePath: string) => invoke<null>('git:mark-resolved', filePath),
  hasIdentity: () => invoke<boolean>('git:has-identity'),
  getIdentity: () => invoke<GitIdentities>('git:get-identity'),
  setIdentity: (scope: 'global' | 'local', identity: GitIdentity) =>
    invoke<null>('git:set-identity', scope, identity),
  readFile: (p: string) => invoke<string>('git:read-file', p),
  writeFile: (p: string, c: string) => invoke<null>('git:write-file', p, c),
  getStashList: () => invoke<StashEntry[]>('git:get-stash-list'),
  stashSave: (message?: string, staged?: boolean, includeUntracked?: boolean) =>
    invoke<null>('git:stash-save', message, staged, includeUntracked),
  getStashTop: () => invoke<string | null>('git:get-stash-top'),
  stashApply: (index: number) => invoke<null>('git:stash-apply', index),
  stashPop: (index: number) => invoke<string | null>('git:stash-pop', index),
  stashPopByHash: (sha: string) => invoke<string | null>('git:stash-pop-hash', sha),
  stashDrop: (index: number) => invoke<null>('git:stash-drop', index),
  getStashDiff: (index: number) => invoke<string>('git:get-stash-diff', index),
  onGitChanged: (cb: () => void) => window.electronAPI.onGitChanged(cb),
};
