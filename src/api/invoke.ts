import type { IpcResult } from '../types';
import type { IpcChannel, IpcContract } from '../ipc-contract';

export async function invoke<C extends IpcChannel>(
  channel: C,
  ...args: unknown[]
): Promise<IpcContract[C]> {
  const result = (await window.electronAPI.invoke(channel, ...args)) as IpcResult<IpcContract[C]>;
  if (result && typeof result === 'object' && 'error' in result) {
    throw Object.assign(new Error(result.error), result.logId ? { logId: result.logId } : {});
  }

  return result.data;
}
