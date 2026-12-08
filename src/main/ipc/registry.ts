import { ipcMain, type IpcMainInvokeEvent } from "electron";
import { Check } from "typebox/value";
import { IPC_RUNTIME_CONTRACTS } from "../../common/ipcContracts";
import { encodeIpcError, IpcProtocolError, normalizeIpcError } from "../../common/ipcErrors";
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
 * Registers renderer-only invoke handlers behind one authorization, validation,
 * error normalization, and diagnostics boundary. Payloads are never logged.
 */
export function createIpcRegistrar(getWindow: () => RendererWindow): IpcRegistrar {
  const channels = new Set<IpcInvokeChannel>();
  return {
    handle(channel, handler) {
      if (channels.has(channel)) throw new Error(`IPC handler already registered: ${channel}`);
      ipcMain.handle(channel, async (event, ...args) => {
        const startedAt = Date.now();
        try {
          assertRendererSender(event, getWindow());
          const contract = IPC_RUNTIME_CONTRACTS[channel];
          if (contract && !Check(contract.args, args)) {
            throw new IpcProtocolError("INVALID_ARGUMENT", `Invalid IPC request for ${channel}.`);
          }
          const result = await handler(event, ...args);
          if (contract && !Check(contract.result, result)) {
            throw new IpcProtocolError("INTERNAL", `Invalid IPC response for ${channel}.`);
          }
          return result;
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
          throw encodeIpcError(normalizeIpcError(error));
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
