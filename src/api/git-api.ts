import type {
  ConflictKind,
  ConflictSide,
  GitIdentity,
  PullMode,
  SwitchableProtocol,
} from '../types';
import { invoke } from './invoke';

export const gitApi = {
  openRepo: (path: string) => invoke('git:open-repo', path),
  openDialog: () => invoke('git:open-dialog'),
  forgetRepo: (path: string) => invoke('repo:forget', path),
  getLog: (limit: number, offset: number) => invoke('git:get-log', limit, offset),
  getHeadCommit: () => invoke('git:get-head-commit'),
  getBranches: () => invoke('git:get-branches'),
  getStatus: () => invoke('git:get-status'),
  stageFiles: (paths: string[]) => invoke('git:stage-files', paths),
  unstageFiles: (paths: string[]) => invoke('git:unstage-files', paths),
  discardChanges: (paths: string[]) => invoke('git:discard-changes', paths),
  restoreToCommit: (path: string) => invoke('git:restore-to-commit', path),
  commit: (message: string) => invoke('git:commit', message),
  fetch: () => invoke('git:fetch'),
  pull: (mode: PullMode | null = null) => invoke('git:pull', mode),
  setPullRebase: (rebase: boolean) => invoke('git:set-pull-rebase', rebase),
  push: () => invoke('git:push'),
  switchRemoteProtocol: (to: SwitchableProtocol) => invoke('git:switch-remote-protocol', to),
  pushSetUpstream: (remote: string, branch: string) =>
    invoke('git:push-set-upstream', remote, branch),
  createBranch: (name: string) => invoke('git:create-branch', name),
  checkout: (branch: string) => invoke('git:checkout', branch),
  checkoutForce: (branch: string) => invoke('git:checkout-force', branch),
  merge: (branch: string) => invoke('git:merge', branch),
  rebase: (branch: string) => invoke('git:rebase', branch),
  applyPatch: (patch: string, opts?: { cached?: boolean; reverse?: boolean }) =>
    invoke('git:apply-patch', patch, opts),
  deleteBranch: (branch: string, force?: boolean) => invoke('git:delete-branch', branch, force),
  deleteRemoteBranch: (remote: string, branch: string) =>
    invoke('git:delete-remote-branch', remote, branch),
  getCommitDiff: (hash: string) => invoke('git:get-commit-diff', hash),
  getFileDiff: (hash: string, filePath: string, ignoreWhitespace = false, wholeFile = false) =>
    invoke('git:get-file-diff', hash, filePath, ignoreWhitespace, wholeFile),
  getWorkingDiff: (filePath: string, ignoreWhitespace = false, wholeFile = false) =>
    invoke('git:get-working-diff', filePath, ignoreWhitespace, wholeFile),
  getStagedDiff: (filePath: string, ignoreWhitespace = false, wholeFile = false) =>
    invoke('git:get-staged-diff', filePath, ignoreWhitespace, wholeFile),
  getConflictState: () => invoke('git:get-conflict-state'),
  abortConflict: (kind: ConflictKind) => invoke('git:abort-conflict', kind),
  concludeConflict: (kind: ConflictKind, files: string[], dropStash: string | null) =>
    invoke('git:conclude-conflict', kind, files, dropStash),
  filesWithConflictMarkers: (paths: string[]) => invoke('git:files-with-conflict-markers', paths),
  resolveWith: (filePath: string, side: ConflictSide) => invoke('git:resolve-with', filePath, side),
  getMergeMessage: () => invoke('git:get-merge-message'),
  markResolved: (filePath: string) => invoke('git:mark-resolved', filePath),
  hasIdentity: () => invoke('git:has-identity'),
  getIdentity: () => invoke('git:get-identity'),
  setIdentity: (scope: 'global' | 'local', identity: GitIdentity) =>
    invoke('git:set-identity', scope, identity),
  readFile: (p: string) => invoke('git:read-file', p),
  writeFile: (p: string, c: string) => invoke('git:write-file', p, c),
  listDir: (dir: string) => invoke('git:list-dir', dir),
  previewFile: (p: string) => invoke('git:preview-file', p),
  readCommitted: (p: string) => invoke('git:read-committed', p),
  getStashList: () => invoke('git:get-stash-list'),
  stashSave: (message?: string, staged?: boolean, includeUntracked?: boolean) =>
    invoke('git:stash-save', message, staged, includeUntracked),
  getStashTop: () => invoke('git:get-stash-top'),
  stashApply: (index: number) => invoke('git:stash-apply', index),
  stashPop: (index: number) => invoke('git:stash-pop', index),
  stashPopByHash: (sha: string) => invoke('git:stash-pop-hash', sha),
  stashDrop: (index: number) => invoke('git:stash-drop', index),
  getStashDiff: (index: number, wholeFile = false) =>
    invoke('git:get-stash-diff', index, wholeFile),
  onGitChanged: (cb: () => void) => window.electronAPI.onGitChanged(cb),
};
