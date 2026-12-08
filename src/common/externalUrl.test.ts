import { describe, expect, it } from "vitest";
import { safeExternalUrl } from "./externalUrl";

describe("safeExternalUrl", () => {
  it("allows browser-safe external protocols", () => {
    expect(safeExternalUrl("https://example.com/docs")).toBe("https://example.com/docs");
    expect(safeExternalUrl("mailto:hello@example.com")).toBe("mailto:hello@example.com");
  });

  it("rejects executable and application protocols", () => {
    expect(safeExternalUrl("javascript:alert(1)")).toBeUndefined();
    expect(safeExternalUrl("file:///tmp/private.txt")).toBeUndefined();
    expect(safeExternalUrl("jarvis://settings")).toBeUndefined();
  });
});
