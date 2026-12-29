import { useTranslation } from 'react-i18next';
import { useUiStore } from '../../stores/ui-store';
import { FolderFillIcon, IconButton } from '../../shared/ui';

export function FilesToggle() {
  const { t } = useTranslation('files');
  const open = useUiStore(s => s.sidebarOpen && s.activeView === 'files');
  const toggleSidebar = useUiStore(s => s.toggleSidebar);
  const label = t(open ? 'hide' : 'show');

  return (
    <IconButton
      type="button"
      icon={FolderFillIcon}
      active={open}
      onClick={() => toggleSidebar('files')}
      aria-label={label}
      title={label}
    />
  );
}
