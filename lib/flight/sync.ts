// Browser transport for the shared simulation session.
//
// localStorage keeps the session across reloads; BroadcastChannel pushes every
// change to the other open tabs/windows of the same origin instantly. The
// `storage` event is a fallback for browsers without BroadcastChannel.

import { parseSession, type SimSession } from "./session";

const STORAGE_KEY = "swiss-moving-map:session";
const CHANNEL_NAME = "swiss-moving-map";

type Message = { type: "session"; session: SimSession | null; clearedAtMs?: number };

export interface SessionTransport {
  load(): SimSession | null;
  publish(session: SimSession | null): void;
  subscribe(listener: (session: SimSession | null) => void): () => void;
}

function readStorage(): SimSession | null {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    return raw ? parseSession(JSON.parse(raw)) : null;
  } catch {
    return null;
  }
}

function writeStorage(session: SimSession | null): void {
  try {
    if (session) window.localStorage.setItem(STORAGE_KEY, JSON.stringify(session));
    else window.localStorage.removeItem(STORAGE_KEY);
  } catch {
    // Storage full or disabled (private mode): tabs still sync via the channel.
  }
}

export function createBrowserTransport(): SessionTransport {
  const channel = typeof BroadcastChannel === "function" ? new BroadcastChannel(CHANNEL_NAME) : null;

  return {
    load: readStorage,

    publish(session) {
      writeStorage(session);
      const message: Message = { type: "session", session };
      channel?.postMessage(message);
    },

    subscribe(listener) {
      const onMessage = (event: MessageEvent<unknown>): void => {
        const data = event.data as Partial<Message> | null;
        if (!data || data.type !== "session") return;
        listener(data.session === null ? null : parseSession(data.session));
      };
      const onStorage = (event: StorageEvent): void => {
        if (event.key !== STORAGE_KEY) return;
        listener(event.newValue ? parseSession(JSON.parse(event.newValue)) : null);
      };
      channel?.addEventListener("message", onMessage);
      if (!channel) window.addEventListener("storage", onStorage);
      return () => {
        channel?.removeEventListener("message", onMessage);
        window.removeEventListener("storage", onStorage);
      };
    },
  };
}
