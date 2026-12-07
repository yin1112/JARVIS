import { existsSync, readFileSync, writeFileSync } from "fs";
import { join } from "path";

// 旧「活动流」集成会往 ~/.claude/settings.json 写 http hooks。该链路已移除，
// 启动时把带 JARVIS 标记的条目摘掉，避免 Claude Code 继续 POST 到不存在的端口。
const JARVIS_MARK = "Jarvis-agent-activity-stream";

type Loose = Record<string, unknown>;

function isObject(value: unknown): value is Loose {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function isJARVISHook(value: unknown): boolean {
  return isObject(value) && isObject(value.headers) && value.headers["X-JARVIS"] === JARVIS_MARK;
}

/** 原地不可变地返回清理后的 settings；没有 JARVIS 条目时返回同一个对象。 */
export function stripJARVISClaudeHooks(settings: Loose): Loose {
  if (!isObject(settings.hooks)) return settings;
  let changed = false;
  const hooks: Loose = { ...settings.hooks };
  for (const [name, entries] of Object.entries(hooks)) {
    if (!Array.isArray(entries)) continue;
    const kept: unknown[] = [];
    for (const entry of entries) {
      if (isJARVISHook(entry)) {
        changed = true;
        continue;
      }
      if (isObject(entry) && Array.isArray(entry.hooks)) {
        const remaining = entry.hooks.filter((hook) => !isJARVISHook(hook));
        if (remaining.length !== entry.hooks.length) {
          changed = true;
          if (remaining.length) kept.push({ ...entry, hooks: remaining });
          continue;
        }
      }
      kept.push(entry);
    }
    if (kept.length) hooks[name] = kept;
    else delete hooks[name];
  }
  return changed ? { ...settings, hooks } : settings;
}

export function cleanupLegacyHooks(homeDir: string, migrationDir?: string): void {
  const marker = migrationDir ? join(migrationDir, ".legacy-hooks-cleaned-v1") : undefined;
  if (marker && existsSync(marker)) return;
  try {
    const file = join(homeDir, ".claude", "settings.json");
    if (existsSync(file)) {
      const settings: unknown = JSON.parse(readFileSync(file, "utf8"));
      if (!isObject(settings)) return;
      const next = stripJARVISClaudeHooks(settings);
      if (next !== settings) writeFileSync(file, `${JSON.stringify(next, null, 2)}\n`);
    }
    if (marker) writeFileSync(marker, "completed\n", { flag: "wx" });
  } catch {
    // 迁移是 best-effort；失败时不写 marker，下次启动可安全重试。
  }
}
