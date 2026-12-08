import { ipcMain, type IpcMainInvokeEvent } from "electron";
import type { IpcInvokeChannel } from "../../common/ipcChannels";
import { diagnostics } from "../diagnostics";
import { assertRendererSender } from "../fileIpcAuthorization";

type RendererWindow = Parameters<typeof assertRendererSender>[1];
type InvokeHandler = (event: IpcMainInvokeEvent, ...args: any[]) => unknown;

export interface IpcRegistrar {
  handle(channel: IpcInvokeChannel, handler: InvokeHandler): void;
  dispose(): void;
}

/**
 * Registers renderer-only invoke handlers behind one authorization and diagnostics boundary.
 * Payloads are deliberately omitted from diagnostics because they can contain prompts or secrets.
 */
export function createIpcRegistrar(getWindow: () => RendererWindow): IpcRegistrar {
  const channels = new Set<IpcInvokeChannel>();
  return {
    handle(channel, handler) {
      if (channels.has(channel)) throw new Error(`IPC handler already registered: ${channel}`);
      ipcMain.handle(channel, async (event, ...args) => {
        assertRendererSender(event, getWindow());
        const startedAt = Date.now();
        try {
          return await handler(event, ...args);
        } catch (error) {
          try {
            diagnostics().error("ipc.handler.failed", error, {
              channel,
              durationMs: Math.max(0, Date.now() - startedAt),
              senderId: event.sender.id,
              senderUrl: event.senderFrame?.url,
            });
          } catch {
            // Diagnostics must never replace the handler's original failure.
          }
          throw error;
        }
      });
      channels.add(channel);
    },
    dispose() {
      for (const channel of channels) ipcMain.removeHandler(channel);
      channels.clear();
    },
  };
}
