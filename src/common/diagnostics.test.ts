import { describe, expect, it } from "vitest";
import { normalizeRendererDiagnosticReport, redactDiagnosticText, sanitizeDiagnosticValue } from "./diagnostics";

describe("diagnostic sanitization", () => {
  it("redacts secrets in keys and free text", () => {
    const value = sanitizeDiagnosticValue({
      apiKey: "secret-value",
      headers: { authorization: "Bearer abc.def.ghi", "x-api-key": "another-secret" },
      message: "request failed with Bearer token-value and sk-proj-abcdefghijklmnopqrstuvwxyz",
      url: "https://example.test/path?token=secret-token&safe=1",
    });
    const serialized = JSON.stringify(value);

    expect(serialized).not.toContain("secret-value");
    expect(serialized).not.toContain("another-secret");
    expect(serialized).not.toContain("token-value");
    expect(serialized).not.toContain("abcdefghijklmnopqrstuvwxyz");
    expect(serialized).not.toContain("secret-token");
    expect(serialized).toContain("[REDACTED");
  });

  it("bounds renderer reports and rejects unknown event types", () => {
    expect(normalizeRendererDiagnosticReport({ event: "other", message: "bad" })).toBeUndefined();
    const report = normalizeRendererDiagnosticReport({ event: "window.error", message: `Bearer hidden ${"x".repeat(3_000)}`, line: 4.8 });
    expect(report?.message).not.toContain("hidden");
    expect(report?.message.length).toBeLessThanOrEqual(2_014);
    expect(report?.line).toBe(4);
  });

  it("redacts private keys and JWT-like values", () => {
    const text = redactDiagnosticText("-----BEGIN PRIVATE KEY-----\nabc\n-----END PRIVATE KEY----- eyJabcdefgh.abcdefgh.abcdefgh");
    expect(text).not.toContain("PRIVATE KEY-----\nabc");
    expect(text).toContain("[REDACTED_PRIVATE_KEY]");
  });
});
