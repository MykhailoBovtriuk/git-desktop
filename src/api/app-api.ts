import { invoke } from './invoke';

export const appApi = {
  getVersion: () => invoke('app:get-version'),
  openExternal: (url: string) => invoke('shell:open-external', url),
  setTitlebarOverlay: (color: string, symbolColor: string) =>
    invoke('window:set-titlebar-overlay', color, symbolColor),
};
