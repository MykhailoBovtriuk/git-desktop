import { useTranslation } from 'react-i18next';
import { useCopy } from '../../hooks/use-copy';
import { CheckIcon, CopyIcon, IconButton } from '../../shared/ui';
import { useUiStore } from '../../stores/ui-store';

export function CopyPathButton({ path }: { path: string }) {
  const { t } = useTranslation();
  const addToast = useUiStore(s => s.addToast);
  const { copied, copy } = useCopy(1200, () =>
    addToast({
      variant: 'error',
      title: t('staging:copyPath'),
      message: t('staging:copyFailed'),
    }),
  );

  return (
    <IconButton
      icon={copied ? CheckIcon : CopyIcon}
      size="sm"
      tint={copied ? 'green' : 'subtext'}
      title={copied ? t('staging:copied') : t('staging:copyPath')}
      onClick={() => copy(path)}
      className="shrink-0"
    />
  );
}
