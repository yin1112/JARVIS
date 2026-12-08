import type { ExternalPromptInput } from "../../common/externalPrompt";
import { parsePromptImages } from "./promptImages";
import { isExternalAgentTool } from "../../common/externalAgentSupport";
import { BrowserWindow, dialog } from "electron";
import { createIpcRegistrar } from "../ipc/registry";
import type { ExternalAgentEvent, ExternalAgentTool } from "../../common/externalAgents";
import type { Store } from "../store/store";
import { publishRendererEvent } from "../events/journal";
import { ClaudeSdkDriver } from "./claudeSdkDriver";
import { CodexAppServerDriver } from "./codexAppServerDriver";
import { ExternalAgentRegistry } from "./registry";
import type { NetworkRuntime } from "../networkProxy";

export interface ExternalAgentRuntime {
  registry: ExternalAgentRegistry;
  stop(): Promise<void>;
}

export function registerExternalAgents(opts: {
  getWin: () => BrowserWindow | null;
  store: Store;
  network?: NetworkRuntime;
}): ExternalAgentRuntime {
  const { getWin, store, network } = opts;
  const ipc = createIpcRegistrar(getWin);
  let registry!: ExternalAgentRegistry;
  const fromDriver = (event: ExternalAgentEvent) => registry.handleDriverEvent(event);
  registry = new ExternalAgentRegistry(store, [
    new ClaudeSdkDriver(fromDriver, undefined, undefined, network),
    new CodexAppServerDriver(fromDriver, network),
  ]);
  const send = (event: ExternalAgentEvent) => publishRendererEvent(getWin, "externalAgent:event", "external-agent", event);
  const unsubscribe = registry.subscribe(send);

  const fail = (error: unknown) => ({ ok: false, message: String((error as Error)?.message ?? error) });

  ipc.handle("externalAgent:list", () => registry.list());

  ipc.handle("externalAgent:projects:list", () => registry.listProjects());

  ipc.handle(
    "externalAgent:models",
    async (_event, arg: { tool?: ExternalAgentTool; cwd?: string; forceRefresh?: boolean }) => {
      if (!isExternalAgentTool(arg?.tool)) return fail(new TypeError("externalAgent: unsupported tool"));
      try {
        const snapshot = await registry.listModelsSnapshot(arg.tool, arg.cwd, {
          forceRefresh: Boolean(arg.forceRefresh),
        });
        if (snapshot.status === "error") {
          return {
            ok: false,
            message: snapshot.error ?? "模型列表加载失败。",
            models: snapshot.models,
            snapshot,
          };
        }
        return { ok: true, models: snapshot.models, snapshot };
      } catch (error) {
        return fail(error);
      }
    },
  );

  ipc.handle("externalAgent:projects:discover", async () => {
    try {
      return { ok: true, candidates: await registry.discoverProjects() };
    } catch (error) {
      return fail(error);
    }
  });

  ipc.handle("externalAgent:projects:add", (_event, arg: { cwds?: string[] }) => {
    const cwds = Array.isArray(arg?.cwds) ? arg.cwds.filter((cwd): cwd is string => typeof cwd === "string") : [];
    if (!cwds.length) return fail(new Error("请选择至少一个项目。"));
    return { ok: true, projects: registry.addProjects(cwds) };
  });

  ipc.handle("externalAgent:projects:remove", (_event, arg: { cwd?: string }) => {
    if (!arg?.cwd) return fail(new Error("未知项目。"));
    registry.removeProject(arg.cwd);
    return { ok: true, projects: registry.listProjects() };
  });

  ipc.handle("externalAgent:history:list", async (_event, arg: { cwd?: string; limit?: number }) => {
    if (!arg?.cwd) return fail(new Error("未知项目。"));
    try {
      return { ok: true, sessions: await registry.listHistory(arg.cwd, arg.limit) };
    } catch (error) {
      return fail(error);
    }
  });

  ipc.handle(
    "externalAgent:history:open",
    async (
      _event,
      arg: { tool?: ExternalAgentTool; nativeSessionId?: string; cwd?: string; title?: string },
    ) => {
      if (!arg?.nativeSessionId || !arg?.cwd) return fail(new Error("未知历史会话。"));
      try {
        const tool = arg.tool;
        if (!isExternalAgentTool(tool)) return fail(new TypeError("externalAgent: unsupported tool"));
        return {
          ok: true,
          ...(await registry.openHistory({
            tool,
            nativeSessionId: arg.nativeSessionId,
            cwd: arg.cwd,
            ...(arg.title ? { title: arg.title } : {}),
          })),
        };
      } catch (error) {
        return fail(error);
      }
    },
  );

  ipc.handle(
    "externalAgent:start",
    async (_event, arg: { tool?: ExternalAgentTool; cwd?: string; model?: string; resume?: string }) => {
      const tool = arg?.tool;
      if (!isExternalAgentTool(tool)) return fail(new TypeError("externalAgent: unsupported tool"));
      const cwd = String(arg?.cwd ?? "").trim();
      if (!cwd) return fail(new Error("请选择一个项目目录。"));
      try {
        const session = await registry.start(tool, {
          cwd,
          ...(arg?.model?.trim() ? { model: arg.model.trim() } : {}),
          ...(arg?.resume?.trim() ? { resume: arg.resume.trim() } : {}),
        });
        return { ok: true, session };
      } catch (error) {
        return fail(error);
      }
    },
  );

  ipc.handle("externalAgent:prompt", async (_event, arg: Partial<ExternalPromptInput>) => {
    const images = parsePromptImages(arg?.images);
    if (!images) return { ok: false, reason: "invalid-images" };
    const text = typeof arg?.text === "string" ? arg.text.trim() : "";
    if (typeof arg?.sessionId !== "string" || !arg.sessionId || (!text && !images.length)) return fail(new Error("消息不能为空。"));
    try {
      await registry.prompt(arg.sessionId, text, images);
      return { ok: true };
    } catch (error) {
      return fail(error);
    }
  });

  ipc.handle("externalAgent:setModel", async (_event, arg: { sessionId?: string; model?: string }) => {
    if (!arg?.sessionId) return fail(new Error("未知会话。"));
    const model = typeof arg.model === "string" ? arg.model.trim() : "";
    if (!model) return fail(new Error("模型不能为空。"));
    try {
      await registry.setModel(arg.sessionId, model);
      return { ok: true };
    } catch (error) {
      return fail(error);
    }
  });

  ipc.handle("externalAgent:cancel", async (_event, arg: { sessionId?: string }) => {
    if (!arg?.sessionId) return fail(new Error("未知会话。"));
    try {
      await registry.cancel(arg.sessionId);
      return { ok: true };
    } catch (error) {
      return fail(error);
    }
  });

  ipc.handle(
    "externalAgent:respondPermission",
    async (_event, arg: { sessionId?: string; requestId?: string; optionId?: string | null }) => {
      if (!arg?.sessionId || !arg?.requestId) return fail(new Error("未知权限请求。"));
      try {
        await registry.respondPermission(arg.sessionId, arg.requestId, arg.optionId ?? null);
        return { ok: true };
      } catch (error) {
        return fail(error);
      }
    },
  );

  ipc.handle(
    "externalAgent:answerQuestion",
    async (
      _event,
      arg: { sessionId?: string; requestId?: string; answers?: Record<string, string[]> },
    ) => {
      if (!arg?.sessionId || !arg?.requestId) return fail(new Error("未知提问。"));
      try {
        await registry.answerQuestion(arg.sessionId, arg.requestId, arg.answers ?? {});
        return { ok: true };
      } catch (error) {
        return fail(error);
      }
    },
  );

  ipc.handle("externalAgent:stop", async (_event, arg: { sessionId?: string }) => {
    if (!arg?.sessionId) return fail(new Error("未知会话。"));
    try {
      await registry.stop(arg.sessionId);
      return { ok: true };
    } catch (error) {
      return fail(error);
    }
  });

  ipc.handle("externalAgent:pickDir", async () => {
    const win = getWin();
    const options: Electron.OpenDialogOptions = { properties: ["openDirectory"] };
    const result = win ? await dialog.showOpenDialog(win, options) : await dialog.showOpenDialog(options);
    return { canceled: result.canceled, path: result.filePaths[0] };
  });

  return {
    registry,
    async stop() {
      unsubscribe();
      await registry.disposeAll();
      ipc.dispose();
    },
  };
}
