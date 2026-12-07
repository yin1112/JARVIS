import { beforeEach, describe, expect, it, vi } from "vitest";
import { findCodexBinary } from "./codexBinary";

const io = vi.hoisted(() => ({ stat: vi.fn(), access: vi.fn(), powershell: vi.fn() }));
vi.mock("node:fs/promises", () => ({ stat: io.stat, access: io.access }));
vi.mock("node:child_process", async () => {
  const { promisify } = await import("node:util");
  return { execFile: Object.assign(vi.fn(), { [promisify.custom]: io.powershell }) };
});

const windowsEnv = { SystemRoot: "C:\\Windows", Path: '"C:\\CLI Tools";D:\\bin' };
const nativeBinary = "C:\\CLI Tools\\codex.exe";
const packagePath = "C:\\Program Files\\WindowsApps\\OpenAI.Codex_测试";
const desktopBinary = `${packagePath}\\app\\resources\\codex.exe`;

beforeEach(() => {
  io.stat.mockReset().mockRejectedValue(new Error("missing"));
  io.access.mockReset().mockResolvedValue(undefined);
  io.powershell.mockReset().mockResolvedValue({ stdout: `${packagePath}\r\n`, stderr: "" });
});

function executableFiles(...files: string[]) {
  io.stat.mockImplementation(async (file: string) => ({ isFile: () => files.includes(file) }));
}

describe("findCodexBinary", () => {
  it("keeps an explicit path ahead of PATH and the Windows desktop app", async () => {
    const override = "D:\\Custom Codex\\codex.exe";
    await expect(findCodexBinary({ platform: "win32", env: { ...windowsEnv, JARVIS_CODEX_BINARY: ` ${override} ` } })).resolves.toBe(override);
    expect(io.stat).not.toHaveBeenCalled();
    expect(io.powershell).not.toHaveBeenCalled();
  });

  it("resolves a configured command name on PATH without falling back to a different CLI", async () => {
    const custom = "D:\\bin\\codex-custom.exe";
    executableFiles(nativeBinary, custom, desktopBinary);
    await expect(findCodexBinary({ platform: "win32", env: { ...windowsEnv, JARVIS_CODEX_BINARY: "codex-custom" } })).resolves.toBe(custom);
    await expect(findCodexBinary({ platform: "win32", env: { ...windowsEnv, JARVIS_CODEX_BINARY: "missing" } })).resolves.toBeUndefined();
    expect(io.powershell).not.toHaveBeenCalled();
  });

  it("prefers a Windows executable on PATH", async () => {
    executableFiles(nativeBinary, desktopBinary);
    await expect(findCodexBinary({ platform: "win32", env: windowsEnv })).resolves.toBe(nativeBinary);
    expect(io.powershell).not.toHaveBeenCalled();
  });

  it("discovers the registered desktop binary when no native PATH candidate exists", async () => {
    executableFiles(desktopBinary);
    io.powershell.mockResolvedValue({ stdout: `unexpected output\r\nD:\\stale-package\r\n${packagePath}\r\n`, stderr: "" });
    await expect(findCodexBinary({ platform: "win32", env: windowsEnv })).resolves.toBe(desktopBinary);
    expect(io.powershell).toHaveBeenCalledWith(
      "C:\\Windows\\System32\\WindowsPowerShell\\v1.0\\powershell.exe",
      ["-NoProfile", "-NonInteractive", "-Command", expect.stringContaining("Get-AppxPackage -Name OpenAI.Codex")],
      expect.objectContaining({ timeout: 5_000, windowsHide: true }),
    );
  });

  it("re-discovers the Microsoft Store path after a desktop app update", async () => {
    const updatedPath = `${packagePath}_updated`;
    const updatedBinary = `${updatedPath}\\app\\resources\\codex.exe`;
    executableFiles(desktopBinary, updatedBinary);
    await expect(findCodexBinary({ platform: "win32", env: windowsEnv })).resolves.toBe(desktopBinary);
    io.powershell.mockResolvedValue({ stdout: updatedPath, stderr: "" });
    await expect(findCodexBinary({ platform: "win32", env: windowsEnv })).resolves.toBe(updatedBinary);
  });

  it("returns no binary if the Windows package query fails", async () => {
    io.powershell.mockRejectedValue(new Error("PowerShell unavailable"));
    await expect(findCodexBinary({ platform: "win32", env: windowsEnv })).resolves.toBeUndefined();
  });

  it("skips relative directories and non-executable files on POSIX", async () => {
    executableFiles("/first/codex", "/second/codex");
    io.access.mockRejectedValueOnce(new Error("not executable"));
    await expect(findCodexBinary({ platform: "linux", env: { PATH: ":relative:/first:/second" } })).resolves.toBe("/second/codex");
    expect(io.stat.mock.calls).toEqual([["/first/codex"], ["/second/codex"]]);
    expect(io.powershell).not.toHaveBeenCalled();
  });
});
