export interface TerminalShell {
  id: string;
  label: string;
}

export interface TerminalSession {
  id: string;
  repoPath: string;
  shellId: string;
  title: string;
}

export interface TerminalAvailability {
  ok: boolean;
  reason?: string;
}
