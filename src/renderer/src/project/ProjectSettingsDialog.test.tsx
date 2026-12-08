// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { ProjectMeta, SettingsPayload } from "../env";
import { ProjectSettingsDialog } from "./ProjectSettingsDialog";

afterEach(cleanup);

const project: ProjectMeta = {
  id: "project-1",
  name: "Project One",
  createdAt: 1,
  updatedAt: 1,
  pinned: false,
  order: 0,
  sourceRoots: [],
  defaultModel: { providerId: "openai", modelId: "gpt-5.4" },
  defaultThinkingLevel: "high",
};

const settings = {
  globalDefaultModel: { providerId: "anthropic", modelId: "claude-sonnet" },
  modelRegistry: {
    providers: [{
      id: "openai",
      name: "OpenAI",
      models: [{
        id: "gpt-5.4",
        providerId: "openai",
        name: "GPT-5.4",
        available: true,
        capabilities: { reasoning: true, thinkingLevels: ["low", "high"] },
      }],
    }],
  },
} as SettingsPayload;

describe("ProjectSettingsDialog", () => {
  it("submits the project's own default model and reasoning effort", async () => {
    const onSubmit = vi.fn();
    render(
      <ProjectSettingsDialog
        project={project}
        settings={settings}
        onOpenChange={vi.fn()}
        onPickFolder={vi.fn(async () => undefined)}
        onSubmit={onSubmit}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: "保存" }));

    await waitFor(() => expect(onSubmit).toHaveBeenCalledWith("project-1", {
      name: "Project One",
      sourceRoots: [],
      showArchivedChildren: false,
      defaultModel: { providerId: "openai", modelId: "gpt-5.4" },
      defaultThinkingLevel: "high",
    }));
  });

  it("keeps an independent reasoning effort when the project follows the global model", async () => {
    const onSubmit = vi.fn();
    render(
      <ProjectSettingsDialog
        project={{ ...project, defaultModel: undefined }}
        settings={{ ...settings, globalDefaultModel: { providerId: "openai", modelId: "gpt-5.4" } }}
        onOpenChange={vi.fn()}
        onPickFolder={vi.fn(async () => undefined)}
        onSubmit={onSubmit}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: "保存" }));

    await waitFor(() => expect(onSubmit).toHaveBeenCalled());
    const input = onSubmit.mock.calls[0]?.[1];
    expect(input.defaultModel).toBeUndefined();
    expect(input.defaultThinkingLevel).toBe("high");
  });
});
