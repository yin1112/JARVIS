import { lstatSync, mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

function probeSymlink(type: "file" | "dir"): boolean {
  const root = mkdtempSync(join(tmpdir(), `Jarvis-symlink-${type}-`));
  try {
    const target = join(root, "target");
    const link = join(root, "link");
    if (type === "dir") mkdirSync(target);
    else writeFileSync(target, "probe", "utf8");
    symlinkSync(target, link, type);
    return lstatSync(link).isSymbolicLink();
  } catch (error) {
    const code = (error as NodeJS.ErrnoException).code;
    if (code === "EPERM" || code === "EACCES" || code === "ENOTSUP") return false;
    throw error;
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}

export const symlinkSupport = {
  file: probeSymlink("file"),
  directory: probeSymlink("dir"),
} as const;
