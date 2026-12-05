import { execFile } from "node:child_process";
import { join } from "node:path";
import { promisify } from "node:util";
import { fixedWindowsProxyEnvironment } from "./networkProxy";

const exec = promisify(execFile);

export async function readWindowsFixedProxy(): Promise<Record<string, string>> {
  if (process.platform !== "win32" || !process.env.SystemRoot) return {};
  try {
    const { stdout } = await exec(join(process.env.SystemRoot, "System32", "reg.exe"), [
      "query", "HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Internet Settings",
    ], { windowsHide: true, timeout: 4_000, maxBuffer: 64 * 1024 });
    return fixedWindowsProxyEnvironment(stdout);
  } catch {
    return {};
  }
}
