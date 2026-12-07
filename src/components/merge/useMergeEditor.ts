import { useState, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { useShallow } from 'zustand/react/shallow';
import { useRepoStore } from '../../stores/repo-store';
import { useUiStore } from '../../stores/ui-store';
import { gitApi } from '../../api/git-api';
import { useBusy } from '../../hooks/use-busy';
import { useGitAction } from '../../hooks/use-git-action';
import { parseConflicts, rebuild, type Choice, type Segment } from '../../lib/merge-conflicts';
import { getLocalStorage } from '../../lib/storage';
import { showErrorToast } from '../../stores/error-toast';
import type { ConflictFile, ConflictSide } from '../../types';

export type WholeFileReason =
  'binary' | 'deletedOurs' | 'deletedTheirs' | 'deletedBoth' | 'noMarkers';

function wholeFileReason(file: ConflictFile, segs: Segment[] | undefined): WholeFileReason | null {
  if (!file.hasOurs && !file.hasTheirs) return 'deletedBoth';
  if (!file.hasOurs) return 'deletedOurs';
  if (!file.hasTheirs) return 'deletedTheirs';
  if (file.binary) return 'binary';
  if (segs && !segs.some(s => s.type === 'conflict')) return 'noMarkers';
  return null;
}

export function useMergeEditor() {
  const { t } = useTranslation('merge');
  const { conflict, abortConflict, refresh, concludeConflict } = useRepoStore(
    useShallow(s => ({
      conflict: s.conflict,
      abortConflict: s.abortConflict,
      refresh: s.refresh,
      concludeConflict: s.concludeConflict,
    })),
  );
  // The live state empties as files get marked resolved; the editor works
  // through the files it was opened with.
  const [session] = useState(conflict);
  const { activeMergeFile, setActiveMergeFile, setActiveView, addToast, confirmDanger } =
    useUiStore(
      useShallow(s => ({
        activeMergeFile: s.activeMergeFile,
        setActiveMergeFile: s.setActiveMergeFile,
        setActiveView: s.setActiveView,
        addToast: s.addToast,
        confirmDanger: s.confirmDanger,
      })),
    );
  const [segsByFile, setSegsByFile] = useState<Record<string, Segment[]>>({});
  const [resolved, setResolved] = useState<Set<string>>(new Set());
  const [saving, track] = useBusy();
  const runAction = useGitAction();
  const [autoCommit, setAutoCommit] = useState(
    () => getLocalStorage().getItem('merge-auto-commit') !== 'false',
  );

  const toggleAutoCommit = () => {
    const next = !autoCommit;
    setAutoCommit(next);
    getLocalStorage().setItem('merge-auto-commit', String(next));
  };

  const files = session?.files.map(f => f.path) ?? [];
  const activeFile = session?.files.find(f => f.path === activeMergeFile) ?? null;
  const textual = !!activeFile && activeFile.hasOurs && activeFile.hasTheirs && !activeFile.binary;

  useEffect(() => {
    if (!activeMergeFile || !textual || segsByFile[activeMergeFile]) return;
    gitApi
      .readFile(activeMergeFile)
      .then(content => setSegsByFile(m => ({ ...m, [activeMergeFile]: parseConflicts(content) })))
      .catch(err => showErrorToast(t('loadFailed'), err));
  }, [activeMergeFile, textual, segsByFile, t]);

  const loadedSegs = activeMergeFile ? segsByFile[activeMergeFile] : undefined;
  const segs = loadedSegs ?? [];
  const remaining = segs.filter(s => s.type === 'conflict' && s.choice === null).length;
  const wholeFile = activeFile ? wholeFileReason(activeFile, loadedSegs) : null;
  const kindKey = `kinds.${session?.kind ?? 'merge'}`;
  const names = { ours: session?.ours ?? '', theirs: session?.theirs ?? '' };

  const setChoice = (idx: number, choice: Choice) => {
    if (!activeMergeFile) return;
    setSegsByFile(m => ({
      ...m,
      [activeMergeFile]: m[activeMergeFile].map((s, i) =>
        i === idx && s.type === 'conflict' ? { ...s, choice } : s,
      ),
    }));
  };

  const setAll = (choice: Choice) => {
    if (!activeMergeFile) return;
    setSegsByFile(m => ({
      ...m,
      [activeMergeFile]: m[activeMergeFile].map(s =>
        s.type === 'conflict' ? { ...s, choice } : s,
      ),
    }));
  };

  const conclude = async () => {
    if (!session) return;
    if (session.kind !== 'stash' && !autoCommit) {
      await refresh();
      setActiveView('changes');
      addToast({
        variant: 'info',
        title: t('conflictsResolved'),
        message: t(`${kindKey}.finishHint`, names),
      });
      return;
    }
    let stashDropped = false;
    const concluded = await runAction(
      async () => {
        stashDropped = await concludeConflict(session.kind, files);
      },
      { title: t('common:error') },
    );
    if (!concluded) {
      // A rebase can stop again on its next commit: show the new conflicts.
      if (useRepoStore.getState().conflict) setActiveView('changes');
      return;
    }
    setActiveView('changes');
    addToast({
      variant: 'success',
      title: t(`${kindKey}.done`),
      message: stashDropped ? t('stashDropped') : t(`${kindKey}.doneMessage`, names),
    });
  };

  const resolveFile = (file: string, apply: () => Promise<void>) =>
    track(async () => {
      const ok = await runAction(apply, { title: t('common:error') });
      if (!ok) return;
      const next = new Set(resolved);
      next.add(file);
      setResolved(next);
      const rem = files.filter(f => !next.has(f));
      if (rem.length > 0) {
        setActiveMergeFile(rem[0]);
        return;
      }
      setActiveMergeFile(null);
      await conclude();
    });

  const handleMarkResolved = async () => {
    if (!session || !activeMergeFile || loadedSegs === undefined || remaining > 0 || saving) {
      return;
    }
    if (wholeFile) return;
    const file = activeMergeFile;
    const content = rebuild(segs);
    await resolveFile(file, async () => {
      await gitApi.writeFile(file, content);
      await gitApi.markResolved(file);
    });
  };

  const handleKeep = async (side: ConflictSide) => {
    if (!activeFile || saving) return;
    const file = activeFile.path;
    await resolveFile(file, () => gitApi.resolveWith(file, side).then(() => {}));
  };

  const handleAbort = async () => {
    if (saving || !session) return;
    if (resolved.size > 0) {
      const ok = await confirmDanger(t(`${kindKey}.abort`), t('abortConfirm'));
      if (!ok) return;
    }
    await track(async () => {
      const ok = await runAction(() => abortConflict(session.kind), { title: t('abortFailed') });
      if (!ok) return;
      setActiveView('changes');
      addToast({
        variant: 'info',
        title: t(`${kindKey}.aborted`),
        message: t(`${kindKey}.abortedMessage`, names),
      });
    });
  };

  const saveDisabled =
    !activeMergeFile || !!wholeFile || loadedSegs === undefined || remaining > 0 || saving;

  return {
    session,
    files,
    activeFile,
    activeMergeFile,
    setActiveMergeFile,
    resolved,
    segs,
    remaining,
    wholeFile,
    saving,
    saveDisabled,
    autoCommit,
    toggleAutoCommit,
    setChoice,
    setAll,
    handleMarkResolved,
    handleKeep,
    handleAbort,
  };
}
