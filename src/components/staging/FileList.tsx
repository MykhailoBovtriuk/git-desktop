import { useTranslation } from 'react-i18next';
import { basenameFromPath } from '../../lib/basename';
import type { FileStatus } from '../../types';
import {
  IconButton,
  ListItem,
  StageIcon,
  UnstageIcon,
  DiscardIcon,
  FileIcon,
  TruncatedText,
} from '../../shared/ui';

interface FileListProps {
  files: FileStatus[];
  staged: boolean;
  onStage?: (path: string) => void;
  onUnstage?: (path: string) => void;
  onDiscard?: (path: string) => void;
  onOpenFile?: (path: string) => void;
  onSelect: (path: string) => void;
  selectedFile: string | null;
}

const STATUS_COLOR: Record<string, string> = {
  A: 'text-green',
  M: 'text-yellow',
  D: 'text-red',
  R: 'text-blue',
  C: 'text-peach',
  U: 'text-red',
  N: 'text-sky',
};

export function FileList({
  files,
  staged,
  onStage,
  onUnstage,
  onDiscard,
  onOpenFile,
  onSelect,
  selectedFile,
}: FileListProps) {
  const { t } = useTranslation('staging');

  if (files.length === 0) return null;

  return (
    <div className="flex flex-col">
      {files.map(file => {
        const name = basenameFromPath(file.path);
        const isSelected = selectedFile === file.path;

        return (
          <ListItem
            key={file.path}
            selected={isSelected}
            onClick={() => onSelect(file.path)}
            className="group flex items-center justify-between px-3 py-1 text-xs"
          >
            <div className="flex items-center gap-1.5 min-w-0">
              <span
                className={`font-mono font-bold ${STATUS_COLOR[file.status] ?? 'text-text'}`}
                title={file.status === 'N' ? t('untrackedFile') : undefined}
              >
                {file.status}
              </span>
              <TruncatedText className="text-text">{name}</TruncatedText>
            </div>

            <div className="flex items-center gap-0.5 opacity-0 group-hover:opacity-100 transition-opacity shrink-0">
              {onOpenFile && file.status !== 'D' && (
                <IconButton
                  icon={FileIcon}
                  size="sm"
                  title={t('openFile')}
                  onClick={e => {
                    e.stopPropagation();
                    onOpenFile(file.path);
                  }}
                />
              )}
              {!staged && onStage && (
                <IconButton
                  icon={StageIcon}
                  size="sm"
                  tint="green"
                  title={t('stage')}
                  onClick={e => {
                    e.stopPropagation();
                    onStage(file.path);
                  }}
                />
              )}
              {/* git refuses to check out an unmerged path; the merge editor resolves it. */}
              {!staged && onDiscard && file.status !== 'U' && (
                <IconButton
                  icon={DiscardIcon}
                  size="sm"
                  tint="red"
                  title={file.status === 'N' ? t('deleteUntrackedFile') : t('discard')}
                  onClick={e => {
                    e.stopPropagation();
                    onDiscard(file.path);
                  }}
                />
              )}
              {staged && onUnstage && (
                <IconButton
                  icon={UnstageIcon}
                  size="sm"
                  tint="yellow"
                  title={t('unstage')}
                  onClick={e => {
                    e.stopPropagation();
                    onUnstage(file.path);
                  }}
                />
              )}
            </div>
          </ListItem>
        );
      })}
    </div>
  );
}
