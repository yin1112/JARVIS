import { describe, expect, it } from "vitest";
import { decodeIpcError, encodeIpcError, IpcProtocolError, normalizeIpcError } from "./ipcErrors";

describe("IPC errors", () => {
  it("round-trips stable error codes through Electron-style message wrapping", () => {
    const encoded = encodeIpcError({ code: "INVALID_ARGUMENT", message: "Bad request" });
    const wrapped = new Error(`Error invoking remote method: ${encoded.message}`);
    expect(decodeIpcError(wrapped)).toEqual({ code: "INVALID_ARGUMENT", message: "Bad request" });
  });

  it("normalizes protocol and legacy errors", () => {
    expect(normalizeIpcError(new IpcProtocolError("CONFLICT", "Stale revision"))).toMatchObject({ code: "CONFLICT" });
    expect(normalizeIpcError(new Error("Model unavailable"))).toMatchObject({ code: "UNAVAILABLE" });
    expect(normalizeIpcError(new Error("boom"))).toMatchObject({ code: "INTERNAL", message: "boom" });
  });
});
