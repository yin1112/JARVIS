import { useAuiState } from "@assistant-ui/react";
import { useAssistantMessagePresentation, type AssistantRuntimeMessage } from "../canvas/assistantRuntime";

/**
 * assistant-ui owns message identity, ordering and runtime state. JARVIS injects
 * its product renderer so rich timelines, artifacts and checkpoints remain a
 * single implementation shared by chat and canvas surfaces.
 */
export function AssistantUiMessage() {
  const message = useAuiState((state) => state.message.metadata.custom?.jarvisMessage) as AssistantRuntimeMessage | undefined;
  const presentation = useAssistantMessagePresentation();
  return message ? presentation.render(message) : null;
}
