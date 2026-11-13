import { describe, it, expect, vi } from 'vitest';
import { makeDiagnostics } from '../src/features/diagnostics';

function okFetch() {
  return vi.fn(async (_url: string, _init?: RequestInit) => new Response(null, { status: 204 }));
}

describe('diagnostics', () => {
  it('batches and posts events with the token', async () => {
    const fetchImpl = okFetch();
    const diag = makeDiagnostics({ port: 48151, token: 'tok', fetchImpl });
    diag.log('a', { n: 1 });
    diag.log('b', { n: 2 });
    expect(fetchImpl).not.toHaveBeenCalled();
    await diag.flush();
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    const [url, init] = fetchImpl.mock.calls[0];
    expect(url).toBe('http://127.0.0.1:48151/debug');
    expect(init?.method).toBe('POST');
    expect(JSON.parse(String(init?.body))).toEqual({
      token: 'tok',
      events: [
        { kind: 'a', data: { n: 1 } },
        { kind: 'b', data: { n: 2 } },
      ],
    });
  });

  it('flushes at 20 events', async () => {
    const fetchImpl = okFetch();
    const diag = makeDiagnostics({ port: 1, token: 't', fetchImpl });
    for (let i = 0; i < 19; i += 1) diag.log('x', { i });
    expect(fetchImpl).not.toHaveBeenCalled();
    diag.log('x', { i: 19 });
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    expect(JSON.parse(String(fetchImpl.mock.calls[0][1]?.body)).events).toHaveLength(20);
  });

  it('never throws when the tray is down', async () => {
    const fetchImpl = vi.fn(async () => {
      throw new Error('down');
    });
    const diag = makeDiagnostics({ port: 1, token: 't', fetchImpl });
    expect(() => diag.log('x', {})).not.toThrow();
    await expect(diag.flush()).resolves.toBeUndefined();
  });

  it('flushes on a timer', async () => {
    vi.useFakeTimers();
    try {
      const fetchImpl = okFetch();
      const diag = makeDiagnostics({ port: 1, token: 't', fetchImpl });
      diag.log('x', {});
      await vi.advanceTimersByTimeAsync(2000);
      expect(fetchImpl).toHaveBeenCalledTimes(1);
    } finally {
      vi.useRealTimers();
    }
  });
});
