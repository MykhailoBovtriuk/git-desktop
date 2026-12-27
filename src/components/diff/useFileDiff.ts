import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useShallow } from 'zustand/react/shallow';
import { useUiStore } from '../../stores/ui-store';
import { useRepoStore } from '../../stores/repo-store';
import { useSettingsStore } from '../../stores/settings-store';
import { gitApi } from '../../api/git-api';
import { useGitAction } from '../../hooks/use-git-action';
import { parseDiff } from './parse-diff';
import { buildHunkPatch } from '../../lib/build-patch';
import { mayHaveGaps } from './diff-gaps';
import { useOpenGaps } from './useOpenGaps';
import type { FileDiff } from '../../types';
import { absolutePathIn } from '../../lib/absolute-path';
import { errorMessage } from '../../lib/error-message';

export function useFileDiff() {
  const { t } = useTranslation('diff');
  const runGitAction = useGitAction();
  const { stageHunk, unstageHunk } = useRepoStore(
    useShallow(s => ({ stageHunk: s.stageHunk, unstageHunk: s.unstageHunk })),
  );
  const epoch = useRepoStore(s => s.epoch);
  const repoPath = useRepoStore(s => s.repoPath);
  const { selectedFile, selectedFileArea, selectedCommit, activeView } = useUiStore(
    useShallow(s => ({
      selectedFile: s.selectedFile,
      selectedFileArea: s.selectedFileArea,
      selectedCommit: s.selectedCommit,
      activeView: s.activeView,
    })),
  );
  const stagedInStatus = useRepoStore(
    s => !!selectedFile && s.status.staged.some(f => f.path === selectedFile),
  );
  const isStaged = selectedFileArea ? selectedFileArea === 'staged' : stagedInStatus;
  const inChanges = useRepoStore(
    s =>
      !!selectedFile &&
      (s.status.staged.some(f => f.path === selectedFile) ||
        s.status.unstaged.some(f => f.path === selectedFile)),
  );
  const useCommitContext = (activeView === 'history' || activeView === 'graph') && !!selectedCommit;
  const hasSelection = !!selectedFile && (useCommitContext || inChanges);
  const conflicted = useRepoStore(
    s =>
      !useCommitContext &&
      !isStaged &&
      s.status.unstaged.some(f => f.path === selectedFile && f.status === 'U'),
  );
  const [diffs, setDiffs] = useState<FileDiff[]>([]);
  const [wholeDiffs, setWholeDiffs] = useState<FileDiff[]>([]);
  const [raw, setRaw] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const ignoreWhitespace = useSettingsStore(s => s.diffIgnoreWhitespace);
  // A hunk is staged by applying the diff on screen as a patch; with
  // whitespace left out it no longer matches the file, so staging waits.
  const stageable = inChanges && !useCommitContext && !conflicted;
  const whitespaceBlocksStaging = stageable && ignoreWhitespace;
  const showHunkActions = stageable && !ignoreWhitespace;

  const { openGaps, toggleGap } = useOpenGaps(
    [selectedFile, useCommitContext ? selectedCommit : isStaged].join('\0'),
  );

  const handleHunk = (globalHunkIndex: number) =>
    runGitAction(
      async () => {
        const patch = buildHunkPatch(raw, globalHunkIndex);
        await (isStaged ? unstageHunk(patch) : stageHunk(patch));
      },
      { title: isStaged ? t('unstageHunk') : t('stageHunk') },
    );

  useEffect(() => {
    setWholeDiffs([]);
    if (!hasSelection) {
      setDiffs([]);
      setRaw('');
      setError(null);
      return;
    }

    let cancelled = false;
    setLoading(true);
    setError(null);
    const load = (wholeFile: boolean) => {
      if (useCommitContext && selectedCommit) {
        return gitApi.getFileDiff(selectedCommit, selectedFile, ignoreWhitespace, wholeFile);
      }
      return isStaged
        ? gitApi.getStagedDiff(selectedFile, ignoreWhitespace, wholeFile)
        : gitApi.getWorkingDiff(selectedFile, ignoreWhitespace, wholeFile);
    };
    (async () => {
      let parsed: FileDiff[] = [];
      try {
        const rawText = await load(false);
        if (!cancelled) {
          parsed = parseDiff(rawText);
          setRaw(rawText);
          setDiffs(parsed);
        }
      } catch (err) {
        if (!cancelled) {
          setDiffs([]);
          setRaw('');
          setError(errorMessage(err));
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
      if (!parsed.some(mayHaveGaps)) return;
      try {
        const whole = await load(true);
        if (!cancelled) setWholeDiffs(parseDiff(whole));
      } catch {
        // The diff itself is on screen; its gaps just stay closed.
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [
    selectedFile,
    selectedCommit,
    isStaged,
    useCommitContext,
    hasSelection,
    epoch,
    ignoreWhitespace,
  ]);

  return {
    selectedFile,
    absolutePath:
      selectedFile && !useCommitContext ? absolutePathIn(repoPath, selectedFile) : undefined,
    diffs,
    wholeDiffs,
    openGaps,
    toggleGap,
    loading,
    error,
    hasSelection,
    conflicted,
    isStaged,
    showHunkActions,
    whitespaceBlocksStaging,
    handleHunk,
  };
}
