import { useEffect, useState } from 'react';
import { gitApi } from '../../api/git-api';
import { fileKey } from '../../stores/files-store';
import { useRepoStore } from '../../stores/repo-store';

/** The file in the last commit: null when it is not there, undefined until known. */
export function useCommittedText(path: string | null): string | null | undefined {
  const repoPath = useRepoStore(s => s.repoPath);
  // Replaced on every refresh, so a new commit is noticed.
  const status = useRepoStore(s => s.status);
  const [committed, setCommitted] = useState<{ key: string; text: string | null }>();
  const key = path === null ? null : fileKey(repoPath, path);

  useEffect(() => {
    if (path === null || key === null) return;
    let stale = false;
    gitApi.readCommitted(path).then(
      text => !stale && setCommitted({ key, text }),
      () => !stale && setCommitted(undefined),
    );
    return () => {
      stale = true;
    };
  }, [path, key, status]);

  return committed?.key === key ? committed?.text : undefined;
}
