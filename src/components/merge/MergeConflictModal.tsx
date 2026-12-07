import { useTranslation } from 'react-i18next';
import { useShallow } from 'zustand/react/shallow';
import { useRepoStore } from '../../stores/repo-store';
import { useUiStore } from '../../stores/ui-store';
import { Button, Modal } from '../../shared/ui';
import { showErrorToast } from '../../stores/error-toast';

export function MergeConflictModal() {
  const { t } = useTranslation('merge');
  const { conflict, abortConflict } = useRepoStore(
    useShallow(s => ({ conflict: s.conflict, abortConflict: s.abortConflict })),
  );
  const { activeView, setActiveView, setActiveMergeFile, addToast } = useUiStore(
    useShallow(s => ({
      activeView: s.activeView,
      setActiveView: s.setActiveView,
      setActiveMergeFile: s.setActiveMergeFile,
      addToast: s.addToast,
    })),
  );

  if (!conflict || activeView === 'merge-editor') return null;
  const k = `kinds.${conflict.kind}`;
  const names = { ours: conflict.ours, theirs: conflict.theirs };

  const handleAbort = async () => {
    try {
      await abortConflict(conflict.kind);
      addToast({
        variant: 'info',
        title: t(`${k}.aborted`),
        message: t(`${k}.abortedMessage`, names),
      });
    } catch (err: unknown) {
      showErrorToast(t('abortFailed'), err);
    }
  };

  const handleResolve = () => {
    setActiveMergeFile(conflict.files[0].path);
    setActiveView('merge-editor');
  };

  return (
    <Modal
      title={t(`${k}.title`)}
      titleVariant="danger"
      level="low"
      subtitle={t(`${k}.subtitle`, names)}
      footer={
        <>
          <Button variant="secondary" onClick={handleAbort}>
            {t(`${k}.abort`)}
          </Button>
          <Button variant="primary" onClick={handleResolve}>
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
