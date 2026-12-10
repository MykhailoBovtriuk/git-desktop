import { useTranslation } from 'react-i18next';
import { Button, Switch } from '../../shared/ui';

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
    <div className="h-10 bg-mantle border-t border-surface0 flex items-center justify-between px-3 shrink-0">
      <span className="text-subtext text-xs">
        {progress}
        {remaining > 0 && (
          <span className="text-red"> {t('remainingConflicts', { count: remaining })}</span>
        )}
      </span>
      <div className="flex items-center gap-3">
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
