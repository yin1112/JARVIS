export type IpcErrorCode =
  | "INVALID_ARGUMENT"
  | "NOT_FOUND"
  | "CONFLICT"
  | "UNAUTHORIZED"
  | "CANCELLED"
  | "UNAVAILABLE"
  | "INTERNAL";

export interface IpcErrorDto {
  code: IpcErrorCode;
  message: string;
  details?: unknown;
}

const IPC_ERROR_PREFIX = "JARVIS_IPC_ERROR:";

export class IpcProtocolError extends Error {
  constructor(
    public readonly code: IpcErrorCode,
    message: string,
    public readonly details?: unknown,
  ) {
    super(message);
    this.name = "IpcProtocolError";
  }
}

export function normalizeIpcError(error: unknown): IpcErrorDto {
  if (error instanceof IpcProtocolError) return { code: error.code, message: error.message, details: error.details };
  const message = error instanceof Error ? error.message : String(error);
  const lower = message.toLowerCase();
  const code: IpcErrorCode = lower.includes("not found") || lower.includes("不存在")
    ? "NOT_FOUND"
    : lower.includes("cancel") || lower.includes("取消")
      ? "CANCELLED"
      : lower.includes("unavailable") || lower.includes("不可用")
        ? "UNAVAILABLE"
        : lower.includes("unauthorized") || lower.includes("forbidden")
          ? "UNAUTHORIZED"
          : "INTERNAL";
  return { code, message };
}

export function encodeIpcError(error: IpcErrorDto): Error {
  return new Error(`${IPC_ERROR_PREFIX}${JSON.stringify(error)}`);
}

export function decodeIpcError(error: unknown): IpcErrorDto | undefined {
  const message = error instanceof Error ? error.message : String(error);
  const start = message.indexOf(IPC_ERROR_PREFIX);
  if (start < 0) return undefined;
  try {
    const parsed = JSON.parse(message.slice(start + IPC_ERROR_PREFIX.length)) as IpcErrorDto;
    return parsed && typeof parsed.code === "string" && typeof parsed.message === "string" ? parsed : undefined;
  } catch {
    return undefined;
  }
}

export class IpcRemoteError extends Error {
  constructor(public readonly error: IpcErrorDto) {
    super(error.message);
    this.name = "IpcRemoteError";
  }
}
