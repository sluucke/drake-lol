import type { FetchLike } from '../lcu';

export interface DebugEvent {
  kind: string;
  data: Record<string, unknown>;
}

export interface Diagnostics {
  log(kind: string, data: Record<string, unknown>): void;
  flush(): Promise<void>;
}

export interface DiagLog {
  log(kind: string, data: Record<string, unknown>): void;
}

const FLUSH_MS = 2000;
const FLUSH_AT = 20;

export function makeDiagnostics({
  port,
  token,
  fetchImpl = fetch,
}: {
  port: number;
  token: string;
  fetchImpl?: FetchLike;
}): Diagnostics {
  let pending: DebugEvent[] = [];
  let timer: ReturnType<typeof setTimeout> | null = null;

  async function flush(): Promise<void> {
    if (timer !== null) {
      clearTimeout(timer);
      timer = null;
    }
    if (pending.length === 0) return;
    const events = pending;
    pending = [];
    try {
      await fetchImpl(`http://127.0.0.1:${port}/debug`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token, events }),
      });
    } catch {
    }
  }

  function log(kind: string, data: Record<string, unknown>): void {
    try {
      pending.push({ kind, data });
      if (pending.length >= FLUSH_AT) {
        void flush();
      } else if (timer === null) {
        timer = setTimeout(() => void flush(), FLUSH_MS);
      }
    } catch {
    }
  }

  return { log, flush };
}
