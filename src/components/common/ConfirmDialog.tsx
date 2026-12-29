import { useTranslation } from 'react-i18next';
import { useShallow } from 'zustand/react/shallow';
import { useUiStore } from '../../stores/ui-store';
import { Button, Modal } from '../../shared/ui';

export function ConfirmDialog() {
  const { t } = useTranslation('common');
  const { confirmRequest, resolveConfirm } = useUiStore(
    useShallow(s => ({ confirmRequest: s.confirmRequest, resolveConfirm: s.resolveConfirm })),
  );

  if (!confirmRequest) return null;

  const { danger, alternative } = confirmRequest;

  return (
    <Modal
      title={confirmRequest.title}
      titleVariant={danger && !alternative ? 'danger' : 'default'}
      onClose={() => resolveConfirm(false)}
      footer={
        <>
          <Button variant="secondary" onClick={() => resolveConfirm(false)}>
            {t('common:cancel')}
          </Button>
          <Button variant={danger ? 'danger' : 'primary'} onClick={() => resolveConfirm(true)}>
            {confirmRequest.confirmLabel}
          </Button>
          {alternative && (
            <Button
              onClick={() => {
                alternative.onChoose();
                resolveConfirm(false);
              }}
            >
              {alternative.label}
            </Button>
          )}
        </>
      }
    >
      <p className="text-subtext text-sm whitespace-pre-wrap mb-2">{confirmRequest.message}</p>
    </Modal>
  );
}
