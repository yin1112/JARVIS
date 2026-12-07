export const NODE_STATE_COLORS = [
  "idle",
  "running",
  "awaiting_approval",
  "failed",
  "completed",
  "aborted",
] as const;

export type NodeStateColor = (typeof NODE_STATE_COLORS)[number];

export function isNodeStateColor(value: unknown): value is NodeStateColor {
  return typeof value === "string" && (NODE_STATE_COLORS as readonly string[]).includes(value);
}
