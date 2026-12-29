import { useEffect, useMemo, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { useShallow } from 'zustand/react/shallow';
import { useVirtualizer } from '@tanstack/react-virtual';
import { fileKey, useFilesStore } from '../../stores/files-store';
import { useRepoStore } from '../../stores/repo-store';
import { showErrorToast } from '../../stores/error-toast';
import { useResizableWidth } from '../../hooks/use-resizable-width';
import {
  ChevronDownIcon,
  ChevronRightIcon,
  EditIcon,
  FileIcon,
  FolderIcon,
  IconButton,
  ResizeHandle,
  TruncatedText,
  cn,
} from '../../shared/ui';
import { ChangedDot } from './ChangedDot';
import { changedPaths } from './changed-paths';
import { treeRows } from './tree-rows';
import { useLeaveEdit } from './useLeaveEdit';
import { useToggleEdit } from './useToggleEdit';

const ROW_HEIGHT = 24;
const INDENT = 12;

export function FilesPanel() {
  const { t } = useTranslation('files');
  const { repoPath, entries, expanded, selected, revealing, edits, toggleDir, select, revealed } =
    useFilesStore(
      useShallow(s => ({
        repoPath: s.repoPath,
        edits: s.edits,
        entries: s.entries,
        expanded: s.expanded,
        selected: s.selected,
        revealing: s.revealing,
        revealed: s.revealed,
        toggleDir: s.toggleDir,
        select: s.select,
      })),
    );
  const toggleEdit = useToggleEdit();
  const leaveEdit = useLeaveEdit();
  const open = async (path: string) => {
    if (await leaveEdit(path)) select(path);
  };
  const { width, startResize } = useResizableWidth('files-width', 224, 560, 256);
  const rows = useMemo(() => treeRows(entries, expanded), [entries, expanded]);
  const status = useRepoStore(s => s.status);
  const changed = useMemo(() => changedPaths(status, edits, repoPath), [status, edits, repoPath]);

  const parentRef = useRef<HTMLDivElement>(null);
  // Mutable instance by design; the lint rule cannot prove it stable.
  // eslint-disable-next-line react-hooks/incompatible-library
  const virtualizer = useVirtualizer({
    count: rows.length,
    getScrollElement: () => parentRef.current,
    estimateSize: () => ROW_HEIGHT,
    overscan: 20,
  });

  useEffect(() => {
    if (revealing === null) return;
    const index = rows.findIndex(r => r.path === revealing);
    if (index < 0) return;
    virtualizer.scrollToIndex(index, { align: 'center' });
    revealed();
  }, [revealing, rows, virtualizer, revealed]);

  return (
    <>
      <div
        className="bg-mantle border-r border-surface0 flex flex-col overflow-hidden shrink-0 select-none"
        style={{ width }}
      >
        <div className="px-3 py-2 border-b border-surface0 text-text text-xs font-semibold uppercase tracking-wide shrink-0">
          {t('title')}
        </div>
        <div ref={parentRef} className="flex-1 min-h-0 overflow-y-auto bg-base">
          {entries['']?.length === 0 && (
            <p className="text-subtext text-xs text-center py-4">{t('emptyFolder')}</p>
          )}
          <div className="relative" style={{ height: virtualizer.getTotalSize() }}>
            {virtualizer.getVirtualItems().map(({ index, start }) => {
              const row = rows[index];
              const Chevron = row.open ? ChevronDownIcon : ChevronRightIcon;
              const Icon = row.isDir ? FolderIcon : FileIcon;
              const edit = row.isDir ? undefined : edits[fileKey(repoPath, row.path)];
              return (
                <div
                  key={row.path}
                  className={cn(
                    'group absolute top-0 left-0 w-full flex items-center pr-2 text-xs border-l-2 transition-colors',
                    selected === row.path
                      ? 'bg-surface1 border-blue text-text'
                      : 'border-transparent text-subtext hover:bg-surface0 hover:text-text',
                  )}
                  style={{ height: ROW_HEIGHT, transform: `translateY(${start}px)` }}
                >
                  <button
                    type="button"
                    aria-expanded={row.isDir ? row.open : undefined}
                    aria-current={selected === row.path ? 'true' : undefined}
                    onClick={() =>
                      row.isDir
                        ? void toggleDir(row.path).catch((e: unknown) =>
                            showErrorToast(t('openFailed'), e),
                          )
                        : void open(row.path)
                    }
                    className="flex-1 min-w-0 h-full flex items-center gap-1.5 text-left"
                    style={{ paddingLeft: 6 + row.depth * INDENT }}
                  >
                    <span className="w-3 shrink-0">{row.isDir && <Chevron size={12} />}</span>
                    <Icon size={13} className={cn('shrink-0', row.isDir && 'text-blue')} />
                    <TruncatedText className="min-w-0">{row.name}</TruncatedText>
                  </button>
                  {changed.has(row.path) && (
                    <ChangedDot
                      title={t(
                        row.isDir ? 'changedInside' : edit?.draft != null ? 'unsaved' : 'changed',
                      )}
                    />
                  )}
                  {row.isDir ? (
                    <span className="w-[18px] shrink-0" />
                  ) : (
                    <IconButton
                      icon={EditIcon}
                      size="sm"
                      active={!!edit}
                      title={t(edit ? 'stopEditing' : 'edit')}
                      aria-label={`${t(edit ? 'stopEditing' : 'edit')}: ${row.name}`}
                      onClick={() => void toggleEdit(row.path)}
                      className={cn(
                        'shrink-0',
                        !edit && 'opacity-0 group-hover:opacity-100 focus-visible:opacity-100',
                      )}
                    />
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </div>
      <ResizeHandle label={t('common:resizeFileList')} onMouseDown={startResize} />
    </>
  );
}
