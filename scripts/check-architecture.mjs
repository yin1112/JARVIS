import { readFileSync, readdirSync } from "node:fs";
import { extname, join, relative, sep } from "node:path";

const root = process.cwd();
const sourceRoot = join(root, "src");
const failures = [];

function walk(directory) {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const path = join(directory, entry.name);
    return entry.isDirectory() ? walk(path) : [path];
  });
}

const files = walk(sourceRoot).filter((path) => [".ts", ".tsx"].includes(extname(path)));
const normalized = (path) => relative(root, path).split(sep).join("/");

for (const path of files) {
  const file = normalized(path);
  if (file.includes(".test.")) continue;
  const source = readFileSync(path, "utf8");
  const imports = [...source.matchAll(/import\s+(type\s+)?[\s\S]*?\sfrom\s+["']([^"']+)["'];/g)];

  if (file.startsWith("src/renderer/")) {
    for (const match of imports) {
      if (!match[1] && /(?:^|\/)main(?:\/|$)/.test(match[2])) {
        failures.push(`${file}: renderer runtime import crosses into main: ${match[2]}`);
      }
    }
  }

  if (file.startsWith("src/main/agent/core/")) {
    for (const match of imports) {
      if (match[2] === "electron" || match[2].startsWith("node:") || match[2].includes("/store/") || match[2].includes("/mcp/")) {
        failures.push(`${file}: agent core depends on infrastructure: ${match[2]}`);
      }
    }
  }

  if (file !== "src/main/ipc/registry.ts" && source.includes("ipcMain.handle(")) {
    failures.push(`${file}: direct ipcMain.handle bypasses the authorized registrar`);
  }
  if (file !== "src/preload/index.ts" && source.includes("ipcRenderer.invoke(")) {
    failures.push(`${file}: direct ipcRenderer.invoke bypasses the typed preload boundary`);
  }
}

const hotspotBudgets = {
  "src/main/agent/app/session.ts": 2080,
  "src/renderer/src/i18n/I18nProvider.tsx": 1452,
  "src/renderer/src/canvas/Canvas.tsx": 994,
  "src/renderer/src/canvas/ChatThreadNode.tsx": 977,
  "src/main/externalAgents/claudeSdkDriver.ts": 965,
  "src/main/store/sqliteStore.ts": 933,
  "src/renderer/src/App.tsx": 680,
};
for (const [file, limit] of Object.entries(hotspotBudgets)) {
  const lines = readFileSync(join(root, file), "utf8").split(/\r?\n/).length;
  if (lines > limit) failures.push(`${file}: ${lines} lines exceeds hotspot budget ${limit}; extract a focused module`);
}

if (failures.length > 0) {
  console.error("Architecture checks failed:\n" + failures.map((failure) => `- ${failure}`).join("\n"));
  process.exit(1);
}
console.log(`Architecture checks passed for ${files.length} TypeScript files.`);
