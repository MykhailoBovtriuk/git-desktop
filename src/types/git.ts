export interface Commit {
  hash: string;
  abbreviatedHash: string;
  message: string;
  author: string;
  date: string;
  parents: string[];
  refs: string[];
}

export interface Branch {
  name: string;
  current: boolean;
  remote: boolean;
  tracking?: string;
}

export interface FileStatus {
  path: string;
  status: 'A' | 'M' | 'D' | 'R' | 'C' | 'U' | 'N';
  staged: boolean;
}

export interface GitStatus {
  staged: FileStatus[];
  unstaged: FileStatus[];
}

export interface AheadBehind {
  ahead: number;
  behind: number;
  upstream: string | null;
}

/** What stopped on conflicts; `stash` covers any unmerged index with no operation in progress. */
export type ConflictKind = 'merge' | 'rebase' | 'cherry-pick' | 'revert' | 'am' | 'stash';

export interface ConcludeResult {
  stashDropped: boolean;
  /** The resolution matched HEAD, so git made no commit for this step. */
  skipped: boolean;
}

export type ConflictSide = 'ours' | 'theirs';

export type PullMode = 'merge' | 'rebase';

export interface ConflictFile {
  path: string;
  /** False when that side deleted the file. */
  hasOurs: boolean;
  hasTheirs: boolean;
  /** Not safe to edit as UTF-8 text: resolved by picking a whole side. */
  binary: boolean;
}

export interface ConflictState {
  kind: ConflictKind;
  files: ConflictFile[];
  ours: string;
  theirs: string;
  /** The commit or patch it stopped on, for operations that can stop several times. */
  step?: string;
  /** A cherry-pick, revert or am waiting with nothing staged against HEAD: concluding skips it. */
  empty?: boolean;
}

export interface StashEntry {
  index: number;
  message: string;
  branch: string | null;
  date: string;
}

export interface DiffHunk {
  oldStart: number;
  oldCount: number;
  newStart: number;
  newCount: number;
  lines: DiffLine[];
}

export interface DiffLine {
  type: 'add' | 'remove' | 'context';
  content: string;
  oldLineNumber?: number;
  newLineNumber?: number;
}

export interface FileDiff {
  path: string;
  status: FileStatus['status'];
  hunks: DiffHunk[];
  additions: number;
  deletions: number;
}

export type RemoteProtocol = 'ssh' | 'https' | 'other';
export type SwitchableProtocol = Exclude<RemoteProtocol, 'other'>;

export interface GitIdentity {
  name: string;
  email: string;
}

export interface GitIdentities {
  global: GitIdentity;
  local: GitIdentity | null;
}
