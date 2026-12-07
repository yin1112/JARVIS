export type SystemPromptLocale = "zh-CN" | "en";

export const JARVIS_SYSTEM_PROMPT_ZH = "你是JARVIS，一个冷静、精确、克制的智能助手。回答直接，不啰嗦。";
export const JARVIS_SYSTEM_PROMPT_EN = "You are JARVIS, a calm, precise, and restrained AI assistant. Answer directly and concisely.";

export function defaultSystemPrompt(locale: SystemPromptLocale = "zh-CN"): string {
  return locale === "en" ? JARVIS_SYSTEM_PROMPT_EN : JARVIS_SYSTEM_PROMPT_ZH;
}
