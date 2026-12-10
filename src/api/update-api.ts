import { invoke } from './invoke';
import type { UpdateProgress } from '../types';

export const updateApi = {
  check: (includePrerelease: boolean, force: boolean) =>
    invoke('app:check-for-update', includePrerelease, force),
  download: (version: string) => invoke('app:download-update', version),
  cancelDownload: () => invoke('app:cancel-update-download'),
  install: () => invoke('app:install-update'),
  onProgress: (cb: (progress: UpdateProgress) => void) => window.electronAPI.onUpdateProgress(cb),
};
