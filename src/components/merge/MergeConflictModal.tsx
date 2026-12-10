import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { useShallow } from 'zustand/react/shallow';
import { useRepoStore } from '../../stores/repo-store';
import { useUiStore } from '../../stores/ui-store';
import { Button, Modal } from '../../shared/ui';
import { conflictKey, useConflictActions } from './useConflictActions';

export function MergeConflictModal() {
  const { t } = useTranslation('merge');
  const conflict = useRepoStore(s => s.conflict);
  const { activeView, deferredConflict, deferConflict } = useUiStore(
    useShallow(s => ({
      activeView: s.activeView,
      deferredConflict: s.deferredConflict,
      deferConflict: s.deferConflict,
    })),
  );
  const { abort, resolve } = useConflictActions(conflict);
  const key = conflict ? conflictKey(conflict) : null;

  useEffect(() => {
    if (deferredConflict && deferredConflict !== key) deferConflict(null);
  }, [key, deferredConflict, deferConflict]);

  if (!conflict?.files.length || activeView === 'merge-editor' || deferredConflict === key) {
    return null;
  }
  const k = `kinds.${conflict.kind}`;
  const names = { ours: conflict.ours, theirs: conflict.theirs };
  const later = () => deferConflict(key);

  return (
    <Modal
      title={t(`${k}.title`)}
      titleVariant="danger"
      level="low"
      width="w-[75%] max-w-xl"
      subtitle={t(`${k}.subtitle`, names)}
      onClose={later}
      footer={
        <>
          <Button variant="secondary" onClick={abort}>
            {t(`${k}.abort`)}
          </Button>
          <Button variant="secondary" onClick={later}>
            {t('resolveLater')}
          </Button>
          <Button variant="primary" onClick={resolve}>
            {t('resolveConflicts')}
          </Button>
        </>
      }
    >
      <p className="text-text text-xs font-medium mb-2">
        {t('conflictingFilesCount', { count: conflict.files.length })}
      </p>
      <div className="bg-mantle rounded-lg p-2 mb-4 max-h-40 overflow-y-auto">
        {conflict.files.map(f => (
          <p key={f.path} className="text-red text-xs py-0.5">
            {f.path}
          </p>
        ))}
      </div>
    </Modal>
  );
}
