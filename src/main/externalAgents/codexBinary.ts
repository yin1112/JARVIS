import { execFile } from "node:child_process";
import { constants } from "node:fs";
import { access, stat } from "node:fs/promises";
import { posix, win32 } from "node:path";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);

async function isExecutable(file: string, windows: boolean): Promise<boolean> {
  try {
    if (!(await stat(file)).isFile()) return false;
    await access(file, windows ? constants.F_OK : constants.X_OK);
    return true;
  } catch {
    return false;
  }
}

async function findOnPath(command: string, env: NodeJS.ProcessEnv, windows: boolean): Promise<string | undefined> {
  const path = windows ? win32 : posix;
  const filenames = windows && !path.extname(command) ? [`${command}.exe`, `${command}.com`] : [command];
  for (const entry of (env.PATH ?? env.Path ?? "").split(path.delimiter)) {
    const directory = entry.trim().replace(/^"(.*)"$/, "$1");
    // Avoid executing a project-local file via an empty or relative PATH entry.
    if (!path.isAbsolute(directory)) continue;
    for (const filename of filenames) {
      const candidate = path.resolve(directory, filename);
      if (await isExecutable(candidate, windows)) return candidate;
    }
  }
  return undefined;
}

async function findWindowsDesktopBinary(env: NodeJS.ProcessEnv): Promise<string | undefined> {
  const systemRoot = env.SystemRoot || env.WINDIR;
  if (!systemRoot || !win32.isAbsolute(systemRoot)) return undefined;
  const powershell = win32.join(systemRoot, "System32", "WindowsPowerShell", "v1.0", "powershell.exe");
  let stdout: string;
  try {
    ({ stdout } = await execFileAsync(powershell, [
      "-NoProfile", "-NonInteractive", "-Command",
      "[Console]::OutputEncoding = [Text.Encoding]::UTF8; " +
      "Get-AppxPackage -Name OpenAI.Codex | Sort-Object Version -Descending | Select-Object -ExpandProperty InstallLocation",
    ], { timeout: 5_000, windowsHide: true, encoding: "utf8" }));
  } catch {
    return undefined;
  }
  for (const line of stdout.split(/\r?\n/)) {
    const location = line.trim();
    if (!win32.isAbsolute(location)) continue;
    const candidate = win32.join(location, "app", "resources", "codex.exe");
    if (await isExecutable(candidate, true)) return candidate;
  }
  return undefined;
}

export async function findCodexBinary({ platform, env }: Pick<NodeJS.Process, "platform" | "env"> = process): Promise<string | undefined> {
  const windows = platform === "win32";
  const path = windows ? win32 : posix;
  const override = env.JARVIS_CODEX_BINARY?.trim();
  if (override) {
    if (path.basename(override) !== override) return path.resolve(override);
    return findOnPath(override, env, windows);
  }
  return (await findOnPath("codex", env, windows)) ?? (windows ? await findWindowsDesktopBinary(env) : undefined);
}
