import { beforeEach, describe, expect, it, vi } from "vitest";

const { handlers, removeHandler, logError } = vi.hoisted(() => {
  const handlers = new Map<string, (...args: any[]) => unknown>();
  return {
    handlers,
    removeHandler: vi.fn((channel: string) => handlers.delete(channel)),
    logError: vi.fn(),
  };
});

vi.mock("electron", () => ({
  ipcMain: {
    handle: vi.fn((channel: string, handler: (...args: any[]) => unknown) => handlers.set(channel, handler)),
    removeHandler,
  },
}));
vi.mock("../diagnostics", () => ({ diagnostics: () => ({ error: logError }) }));

import { createIpcRegistrar } from "./registry";

function event(sender: unknown) {
  return { sender, senderFrame: { url: "file:///renderer/index.html" } } as any;
}

describe("createIpcRegistrar", () => {
  const webContents = { id: 7 };
  const win = { webContents, isDestroyed: () => false };

  beforeEach(() => {
    handlers.clear();
    removeHandler.mockClear();
    logError.mockClear();
  });

  it("authorizes the active renderer before invoking a handler", async () => {
    const registrar = createIpcRegistrar(() => win);
    registrar.handle("settings:get", (_event, value: string) => value.toUpperCase());

    await expect(handlers.get("settings:get")!(event(webContents), "ok")).resolves.toBe("OK");
    await expect(handlers.get("settings:get")!(event({ id: 8 }), "no")).rejects.toThrow(/unauthorized/i);
  });

  it("validates contracted requests and responses", async () => {
    const registrar = createIpcRegistrar(() => win);
    registrar.handle("session:list", () => []);
    registrar.handle("project:list", () => [{ id: "bad" }]);

    await expect(handlers.get("session:list")!(event(webContents), 42)).rejects.toThrow("INVALID_ARGUMENT");
    await expect(handlers.get("project:list")!(event(webContents))).rejects.toThrow("INTERNAL");
  });

  it("records metadata without logging payloads and disposes registrations", async () => {
    const registrar = createIpcRegistrar(() => win);
    registrar.handle("settings:get", () => { throw new Error("boom"); });

    await expect(handlers.get("settings:get")!(event(webContents), { secret: "hidden" })).rejects.toThrow("boom");
    expect(logError).toHaveBeenCalledWith("ipc.handler.failed", expect.any(Error), expect.objectContaining({ channel: "settings:get", senderId: 7 }));
    expect(JSON.stringify(logError.mock.calls)).not.toContain("hidden");

    registrar.dispose();
    expect(removeHandler).toHaveBeenCalledWith("settings:get");
  });
});
