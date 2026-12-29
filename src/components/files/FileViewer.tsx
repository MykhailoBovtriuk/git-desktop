import { useTranslation } from 'react-i18next';
import { Button, EmptyState, TruncatedText } from '../../shared/ui';
import { formatBytes } from '../../lib/format-bytes';
import { shortcutLabel } from '../../lib/keyboard';
import { toEditorText } from '../../lib/editor-text';
import { useShortcut } from '../../hooks/use-shortcut';
import { useFilesStore } from '../../stores/files-store';
import { FileContent } from './FileContent';
import { useFilePreview } from './useFilePreview';
import { useRepoStore } from '../../stores/repo-store';
import { ChangedDot } from './ChangedDot';
import { useCommittedText } from './useCommittedText';
import { useSaveFile } from './useSaveFile';
import { useToggleEdit } from './useToggleEdit';

export function FileViewer() {
  const { t } = useTranslation('files');
  const { path, file, edit } = useFilePreview();
  const type = useFilesStore(s => s.type);
  const toggleEdit = useToggleEdit();
  const { saving, save, revert, restore } = useSaveFile();
  const status = useRepoStore(s => s.status);
  const changes = [...status.staged, ...status.unstaged].filter(f => f.path === path);
  const changed = changes.length > 0;
  const isNew = changes.some(f => f.status === 'N' || f.status === 'A' || f.status === 'C');
  // The merge editor resolves a conflicted file.
  const canRestore = changed && !changes.some(f => f.status === 'U');
  const dirty = edit?.draft != null;
  const committed = useCommittedText(path);
  useShortcut({ key: 's', mod: 'cmd-or-ctrl' }, () => {
    if (path && dirty && !saving) void save(path);
  });

  if (!path) return <EmptyState>{t('selectHint')}</EmptyState>;

  // Unsaved text stays on screen whatever has happened to the file itself.
  const content = edit?.base ?? (file?.kind === 'text' ? file.content : null);

  return (
    <div className="h-full flex flex-col overflow-hidden">
      <div className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-2 px-3 h-9 bg-mantle border-b border-surface0 shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          <TruncatedText className="text-text text-sm font-medium min-w-0">{path}</TruncatedText>
          {(dirty || changed) && <ChangedDot title={t(dirty ? 'unsaved' : 'changed')} />}
        </div>
        {(edit || canRestore) && (
          <div className="flex items-center gap-2">
            <Button
              variant="surface"
              size="sm"
              disabled={!(dirty || canRestore) || saving}
              title={t(dirty ? 'revertHint' : 'restoreHint')}
              onClick={() => void (dirty ? revert(path) : restore(path, isNew))}
            >
              {t('revert')}
            </Button>
            {edit && (
              <Button
                size="sm"
                disabled={!dirty || saving}
                title={t('saveHint', { shortcut: shortcutLabel('S') })}
                onClick={() => void save(path)}
              >
                {t('save')}
              </Button>
            )}
          </div>
        )}
        {edit && (
          <Button
            variant="secondary"
            size="sm"
            className="justify-self-end max-w-full truncate"
            title={t('stopEditing')}
            disabled={saving}
            onClick={() => void toggleEdit(path)}
          >
            {t('common:cancel')}
          </Button>
        )}
      </div>
      <div className="flex-1 min-h-0">
        {content !== null ? (
          <FileContent
            key={path}
            path={path}
            text={edit?.draft ?? toEditorText(content)}
            // Null for a file git ignores too, which has nothing to be compared with.
            before={committed === null && !isNew ? content : committed}
            onEdit={edit && (text => type(path, content, text))}
          />
        ) : !file || file.kind === 'text' ? (
          <EmptyState>{t('common:loading')}</EmptyState>
        ) : file.kind === 'error' ? (
          <div className="h-full flex flex-col items-center justify-center gap-1 text-red text-sm px-4 text-center">
            <span>{t('loadFailed')}</span>
            <span className="text-subtext text-xs break-all">{file.message}</span>
          </div>
        ) : (
          <EmptyState>
            {file.kind === 'tooLarge'
              ? t('tooLarge', { size: formatBytes(file.size) })
              : t(file.kind)}
          </EmptyState>
        )}
      </div>
    </div>
  );
}
