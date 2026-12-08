import { randomUUID } from "node:crypto";
import type { BrowserWindow } from "electron";
import type { EventSnapshotDto, RevisionedEventEnvelope, RevisionedEventStream } from "../../common/events";
import { sendToWindow } from "../ipcSafeSend";

const MAX_EVENTS_PER_STREAM = 512;
type EventChannel = "externalAgent:event" | "memory:event" | "mcp:status";

class EventJournal {
  private readonly revisions = new Map<RevisionedEventStream, number>();
  private readonly events = new Map<RevisionedEventStream, RevisionedEventEnvelope[]>();

  publish<T>(stream: RevisionedEventStream, payload: T, occurredAt = Date.now()): RevisionedEventEnvelope<T> {
    const revision = (this.revisions.get(stream) ?? 0) + 1;
    this.revisions.set(stream, revision);
    const envelope: RevisionedEventEnvelope<T> = { eventId: randomUUID(), stream, revision, occurredAt, payload };
    const retained = [...(this.events.get(stream) ?? []), envelope];
    if (retained.length > MAX_EVENTS_PER_STREAM) retained.splice(0, retained.length - MAX_EVENTS_PER_STREAM);
    this.events.set(stream, retained);
    return envelope;
  }

  snapshot(stream: RevisionedEventStream, afterRevision = 0): EventSnapshotDto {
    const retained = this.events.get(stream) ?? [];
    const latestRevision = this.revisions.get(stream) ?? 0;
    const oldestRevision = retained[0]?.revision ?? latestRevision + 1;
    return {
      stream,
      latestRevision,
      truncated: afterRevision < oldestRevision - 1,
      events: retained.filter((event) => event.revision > afterRevision),
    };
  }

  reset(): void {
    this.revisions.clear();
    this.events.clear();
  }
}

export const eventJournal = new EventJournal();

export function publishRendererEvent<T>(
  getWindow: () => BrowserWindow | null,
  channel: EventChannel,
  stream: RevisionedEventStream,
  payload: T,
): RevisionedEventEnvelope<T> {
  const envelope = eventJournal.publish(stream, payload);
  sendToWindow(getWindow, channel, envelope);
  return envelope;
}
