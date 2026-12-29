import { useTranslation } from 'react-i18next';
import { useRepoStore } from '../../stores/repo-store';
import { useUiStore } from '../../stores/ui-store';
import { Button } from '../../shared/ui';
import { wholeFileReason } from '../merge/useMergeEditor';

export function ConflictNotice({ path }: { path: string }) {
  const { t } = useTranslation(['diff', 'merge']);
  const conflict = useRepoStore(s => s.conflict);
  const openMergeEditor = useUiStore(s => s.openMergeEditor);
  const file = conflict?.files.find(f => f.path === path);
  if (!conflict || !file) return null;

  const reason = wholeFileReason(file);
  return (
    <div className="flex items-center gap-3 px-3 py-2 bg-surface0 border-b border-red/40 shrink-0">
      <span className="text-text text-xs flex-1 min-w-0">
        {reason
          ? t(`merge:wholeFile.${reason}`, { ours: conflict.ours, theirs: conflict.theirs })
          : t('unresolvedConflict')}
      </span>
      <Button size="sm" className="shrink-0" onClick={() => openMergeEditor(path)}>
        {t('resolveConflict')}
      </Button>
    </div>
  );
}
