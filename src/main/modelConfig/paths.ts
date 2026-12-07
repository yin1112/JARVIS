import { join } from "node:path";

export function JarvisAgentDir(homeDir: string) {
  return join(homeDir, ".Jarvis", "agent");
}

export function modelsJsonPath(homeDir: string) {
  return join(JarvisAgentDir(homeDir), "models.json");
}

export function authJsonPath(homeDir: string) {
  return join(JarvisAgentDir(homeDir), "auth.json");
}

export function globalSettingsPath(homeDir: string) {
  return join(JarvisAgentDir(homeDir), "settings.json");
}

export function modelsDevCatalogCachePath(homeDir: string) {
  return join(JarvisAgentDir(homeDir), "catalog", "models-dev.json");
}
