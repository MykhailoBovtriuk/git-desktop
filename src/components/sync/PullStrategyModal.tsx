import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useShallow } from 'zustand/react/shallow';
import { useRepoStore } from '../../stores/repo-store';
import { useGitAction } from '../../hooks/use-git-action';
import { useBusy } from '../../hooks/use-busy';
import { Button, Modal, Switch } from '../../shared/ui';
import type { PullMode } from '../../types';

export function PullStrategyModal() {
  const { t } = useTranslation('sync');
  const { divergentPull, currentBranch, pullWith, cancelDivergentPull, withStashedChanges } =
    useRepoStore(
      useShallow(s => ({
        divergentPull: s.divergentPull,
        currentBranch: s.currentBranch,
        pullWith: s.pullWith,
        cancelDivergentPull: s.cancelDivergentPull,
        withStashedChanges: s.withStashedChanges,
      })),
    );
  const runAction = useGitAction();
  const [busy, track] = useBusy();
  const [remember, setRemember] = useState(false);

  if (!divergentPull) return null;

  const choose = (mode: PullMode) => () =>
    track(() => {
      const op = () => pullWith(mode, remember);
      return runAction(op, {
        title: t('failed', { op: t('pull') }),
        successTitle: t('pull'),
        success: result => result,
        retryWithStash: () => withStashedChanges('pull', op),
      });
    });

  return (
    <Modal
      title={t('pullStrategy.title')}
      width="w-[75%] max-w-xl"
      subtitle={t('pullStrategy.message', { branch: currentBranch })}
      onClose={cancelDivergentPull}
    >
      <div className="flex flex-col gap-3 mt-2">
        <div>
          <p className="text-subtext text-xs mb-1">{t('pullStrategy.mergeHint')}</p>
          <Button variant="primary" fullWidth disabled={busy} onClick={choose('merge')}>
            {t('pullStrategy.merge')}
          </Button>
        </div>
        <div>
          <p className="text-subtext text-xs mb-1">{t('pullStrategy.rebaseHint')}</p>
          <Button variant="neutral" fullWidth disabled={busy} onClick={choose('rebase')}>
            {t('pullStrategy.rebase')}
          </Button>
        </div>
        <Switch
          checked={remember}
          onToggle={() => setRemember(r => !r)}
          label={t('pullStrategy.remember')}
        />
        <Button variant="secondary" fullWidth disabled={busy} onClick={cancelDivergentPull}>
          {t('common:cancel')}
        </Button>
      </div>
    </Modal>
  );
}
