import { useState, useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { useShallow } from 'zustand/react/shallow';
import { useRepoStore } from '../../stores/repo-store';
import { useUiStore } from '../../stores/ui-store';
import { useGitAction } from '../../hooks/use-git-action';
import { useBusy } from '../../hooks/use-busy';
import { gitApi } from '../../api/git-api';
import { Button, Textarea } from '../../shared/ui';

export function CommitForm() {
  const { t } = useTranslation('staging');
  const [message, setMessage] = useState('');
  const filledMergeMessage = useRef<string | null>(null);
  const [loading, track] = useBusy();
  const {
    commit,
    status,
    merging,
    busy,
    hasIdentity: identityKnown,
  } = useRepoStore(
    useShallow(s => ({
      commit: s.commit,
      status: s.status,
      merging: s.conflict?.kind === 'merge',
      busy: s.busyCount > 0,
      hasIdentity: s.hasIdentity,
    })),
  );
  const openSettings = useUiStore(s => s.openSettings);
  const runAction = useGitAction();

  useEffect(() => {
    if (!merging) {
      // An aborted merge must not leave its message behind; one the user edited stays.
      if (filledMergeMessage.current !== null && message === filledMergeMessage.current) {
        setMessage('');
      }
      filledMergeMessage.current = null;
      return;
    }
    if (!message) {
      gitApi
        .getMergeMessage()
        .then(m => {
          if (!m) return;
          filledMergeMessage.current = m;
          setMessage(m);
        })
        .catch(() => {});
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [merging]);

  const hasStaged = status.staged.length > 0;
  const hasIdentity = identityKnown !== false;
  const canCommit =
    message.trim().length > 0 && (hasStaged || merging) && !loading && !busy && hasIdentity;

  const handleCommit = async () => {
    if (!canCommit) return;
    const summary = message.trim().slice(0, 50);
    const ok = await track(() =>
      runAction(() => commit(message.trim()), {
        title: t('commitFailed'),
        successTitle: t('committed'),
        success: t('commitCreated', { summary }),
      }),
    );
    if (ok) setMessage('');
  };

  return (
    <div className="flex flex-col gap-2 p-2">
      <div className="relative">
        <Textarea
          value={message}
          onChange={e => setMessage(e.target.value)}
          onKeyDown={e => {
            if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) handleCommit();
          }}
          placeholder={t('commitMessage')}
          rows={3}
        />
        <span className="absolute bottom-2 right-2 text-xs text-subtext">{message.length}</span>
      </div>
      {!hasIdentity && (
        <div className="flex flex-col gap-1 rounded bg-yellow/10 p-2">
          <p className="text-yellow text-xs">{t('noIdentity')}</p>
          <Button
            variant="link"
            size="xs"
            onClick={() => openSettings('git')}
            className="self-start"
          >
            {t('noIdentityAction')}
          </Button>
        </div>
      )}
      <Button variant="primary" size="block" fullWidth onClick={handleCommit} disabled={!canCommit}>
        {loading ? '...' : t('commitButton')}
      </Button>
    </div>
  );
}
