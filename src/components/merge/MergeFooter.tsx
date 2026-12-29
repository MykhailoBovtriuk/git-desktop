import { useTranslation } from 'react-i18next';
import { Button, Switch, TruncatedText } from '../../shared/ui';

interface MergeFooterProps {
  progress: string;
  abortLabel: string;
  /** No toggle when the operation has nothing to commit or continue. */
  autoLabel?: string;
  autoHint?: string;
  remaining: number;
  autoCommit: boolean;
  toggleAutoCommit: () => void;
  onAbort: () => void;
  onSave: () => void;
  saving: boolean;
  saveDisabled: boolean;
}

export function MergeFooter({
  progress,
  abortLabel,
  autoLabel,
  autoHint,
  remaining,
  autoCommit,
  toggleAutoCommit,
  onAbort,
  onSave,
  saving,
  saveDisabled,
}: MergeFooterProps) {
  const { t } = useTranslation('merge');
  return (
    <div className="h-10 bg-mantle border-t border-surface0 flex items-center justify-between gap-3 px-3 shrink-0">
      <div className="flex min-w-0 gap-1 whitespace-nowrap text-subtext text-xs">
        <TruncatedText>{progress}</TruncatedText>
        {remaining > 0 && (
          <span className="shrink-0 text-red">{t('remainingConflicts', { count: remaining })}</span>
        )}
      </div>
      <div className="flex shrink-0 items-center gap-3 whitespace-nowrap">
        {autoLabel && (
          <Switch
            checked={autoCommit}
            onToggle={toggleAutoCommit}
            title={autoHint}
            label={autoLabel}
          />
        )}
        <Button variant="danger" size="sm" onClick={onAbort} disabled={saving}>
          {abortLabel}
        </Button>
        <Button size="sm" onClick={onSave} disabled={saveDisabled}>
          {t('saveMarkResolved')}
        </Button>
      </div>
    </div>
  );
}
