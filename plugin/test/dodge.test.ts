import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { SESSION_ROUTE } from '../src/features/champSelect';
import {
  makeDodge,
  GAMEFLOW_PHASE_ROUTE,
  DODGE_VERIFY_DELAY_MS,
  withTimeout,
  hasChampSelectSession,
  leftChampSelect,
  postAccepted,
  postTeamBuilderQuit,
  TEAM_BUILDER_QUIT_ROUTE,
  PROCESS_QUIT_ROUTE,
} from '../src/features/dodge';

function response({
  ok = true,
  status = 200,
  text = '',
  json = null,
}: { ok?: boolean; status?: number; text?: string; json?: unknown } = {}): Response {
  return {
    ok,
    status,
    text: async () => text,
    json: async () => json,
  } as unknown as Response;
}

describe('leftChampSelect', () => {
  it('requires both session exit and a non-champ-select phase', async () => {
    const fetchImpl = vi.fn(async (route: string) => {
      if (route === SESSION_ROUTE) return response({ ok: false, status: 404 });
      if (route === GAMEFLOW_PHASE_ROUTE) return response({ json: 'Lobby' });
      return response();
    });
    await expect(leftChampSelect(fetchImpl)).resolves.toBe(true);
  });
});

describe('postTeamBuilderQuit', () => {
  it('posts to the team builder quit route with no body', async () => {
    const fetchImpl = vi.fn(async (_route: string, _init?: RequestInit) => new Response(null, { status: 204 }));
    await postTeamBuilderQuit(fetchImpl);
    expect(fetchImpl).toHaveBeenCalledWith(TEAM_BUILDER_QUIT_ROUTE, { method: 'POST' });
    expect(TEAM_BUILDER_QUIT_ROUTE).toBe('/lol-lobby-team-builder/champ-select/v1/session/quit');
  });
});

describe('makeDodge', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  interface Setup {
    quit?: (n: number) => Response | Promise<Response>;
    phase?: (quits: number) => string | null;
  }

  function client({ quit = () => response({ status: 204 }), phase = () => 'Lobby' }: Setup = {}) {
    const state = { quits: 0 };
    const fetchImpl = vi.fn(async (route: string, _init?: RequestInit) => {
      if (route === TEAM_BUILDER_QUIT_ROUTE) {
        state.quits += 1;
        return quit(state.quits);
      }
      if (route === GAMEFLOW_PHASE_ROUTE) return response({ json: phase(state.quits) });
      if (route === SESSION_ROUTE) return response({ json: { timer: { phase: 'BAN_PICK' } } });
      return response();
    });
    return { fetchImpl, state };
  }

  it('posts only the team builder quit when it works', async () => {
    const { fetchImpl } = client();
    const pending = makeDodge({ fetchImpl, delayMs: 0 }).dodge();
    await vi.advanceTimersByTimeAsync(DODGE_VERIFY_DELAY_MS + 50);
    await expect(pending).resolves.toEqual({ ok: true, detail: 'left on attempt 1' });
    const posts = fetchImpl.mock.calls.filter(([, init]) => init?.method === 'POST');
    expect(posts).toHaveLength(1);
    expect(posts[0]?.[0]).toBe(TEAM_BUILDER_QUIT_ROUTE);
    expect(posts[0]?.[1]?.body).toBeUndefined();
  });

  it('posts the quit immediately even when the timer read never resolves', async () => {
    const fetchImpl = vi.fn((route: string, _init?: RequestInit) => {
      if (route === SESSION_ROUTE) return new Promise<Response>(() => {});
      if (route === GAMEFLOW_PHASE_ROUTE) return Promise.resolve(response({ json: 'Lobby' }));
      return Promise.resolve(response({ status: 204 }));
    });
    const log = vi.fn();
    const pending = makeDodge({ fetchImpl, delayMs: 0, diag: { log } }).dodge();
    await vi.advanceTimersByTimeAsync(0);
    expect(fetchImpl).toHaveBeenCalledWith(TEAM_BUILDER_QUIT_ROUTE, expect.objectContaining({ method: 'POST' }));
    await vi.advanceTimersByTimeAsync(DODGE_VERIFY_DELAY_MS + 50);
    await expect(pending).resolves.toEqual({ ok: true, detail: 'left on attempt 1' });
    expect(log).toHaveBeenCalledWith('dodge', expect.objectContaining({ step: 'team-builder', timerPhase: null }));
  });

  it('retries until the phase leaves champ select', async () => {
    const { fetchImpl } = client({ phase: (quits) => (quits < 3 ? 'ChampSelect' : 'Lobby') });
    const pending = makeDodge({ fetchImpl, delayMs: 0 }).dodge();
    await vi.advanceTimersByTimeAsync(5000);
    await expect(pending).resolves.toEqual({ ok: true, detail: 'left on attempt 3' });
  });

  it('slow exit reports pending', async () => {
    const { fetchImpl, state } = client({ phase: () => 'ChampSelect' });
    const log = vi.fn();
    const pending = makeDodge({ fetchImpl, delayMs: 0, diag: { log } }).dodge();
    await vi.advanceTimersByTimeAsync(10000);
    const result = await pending;
    expect(result.ok).toBe(false);
    expect(result.pending).toBe(true);
    expect(state.quits).toBe(5);
    expect(log).toHaveBeenCalledWith('dodge', expect.objectContaining({ step: 'result', ok: false, pending: true }));
    const routes = fetchImpl.mock.calls.map(([route]) => route);
    expect(routes).not.toContain(PROCESS_QUIT_ROUTE);
  });

  const refusal = '{"errorCode":"RPC_ERROR","httpStatus":400,"message":"Current champ select does not allow quitting"}';

  function ranked(processQuit: () => Response | Promise<Response> = () => response({ status: 204 })) {
    const state = { quits: 0, processQuits: 0 };
    const fetchImpl = vi.fn(async (route: string, _init?: RequestInit) => {
      if (route === TEAM_BUILDER_QUIT_ROUTE) {
        state.quits += 1;
        return response({ ok: false, status: 400, text: refusal });
      }
      if (route === PROCESS_QUIT_ROUTE) {
        state.processQuits += 1;
        return processQuit();
      }
      if (route === GAMEFLOW_PHASE_ROUTE) return response({ json: 'ChampSelect' });
      return response({ json: { timer: { phase: 'BAN_PICK' } } });
    });
    return { fetchImpl, state };
  }

  it('relaunches then closes the client when the champ select does not allow quitting', async () => {
    const { fetchImpl, state } = ranked();
    const relaunch = vi.fn().mockResolvedValue(true);
    const log = vi.fn();
    const pending = makeDodge({ fetchImpl, delayMs: 0, relaunch, diag: { log } }).dodge();
    await vi.advanceTimersByTimeAsync(10000);
    await expect(pending).resolves.toEqual({ ok: true, detail: 'closing the client to dodge' });
    expect(state.quits).toBe(1);
    expect(relaunch).toHaveBeenCalledTimes(1);
    expect(state.processQuits).toBe(1);
    const process = fetchImpl.mock.calls.find(([route]) => route === PROCESS_QUIT_ROUTE);
    expect(process?.[1]?.method).toBe('POST');
    expect(process?.[1]?.body).toBeUndefined();
    expect(log).toHaveBeenCalledWith('dodge', expect.objectContaining({ step: 'relaunch', ok: true }));
    expect(log).toHaveBeenCalledWith('dodge', expect.objectContaining({ step: 'process-quit', status: 204 }));
  });

  it('still closes the client when the relaunch request rejects', async () => {
    const { fetchImpl, state } = ranked();
    const relaunch = vi.fn().mockRejectedValue(new Error('tray down'));
    const pending = makeDodge({ fetchImpl, delayMs: 0, relaunch }).dodge();
    await vi.advanceTimersByTimeAsync(10000);
    await expect(pending).resolves.toMatchObject({ ok: true });
    expect(state.processQuits).toBe(1);
  });

  it('still closes the client when the relaunch request hangs', async () => {
    const { fetchImpl, state } = ranked();
    const relaunch = vi.fn(() => new Promise<boolean>(() => {}));
    const pending = makeDodge({ fetchImpl, delayMs: 0, relaunch }).dodge();
    await vi.advanceTimersByTimeAsync(10000);
    await expect(pending).resolves.toMatchObject({ ok: true });
    expect(state.processQuits).toBe(1);
  });

  it('fails when the client refuses to close', async () => {
    const { fetchImpl } = ranked(() => response({ ok: false, status: 500 }));
    const pending = makeDodge({ fetchImpl, delayMs: 0, relaunch: async () => true }).dodge();
    await vi.advanceTimersByTimeAsync(10000);
    const result = await pending;
    expect(result.ok).toBe(false);
    expect(result.reason).toContain('500');
  });

  it('never relaunches or closes the client for any other refusal', async () => {
    const { fetchImpl, state } = client({
      quit: () => response({ ok: false, status: 404 }),
      phase: () => 'ChampSelect',
    });
    const relaunch = vi.fn().mockResolvedValue(true);
    const pending = makeDodge({ fetchImpl, delayMs: 0, relaunch }).dodge();
    await vi.advanceTimersByTimeAsync(10000);
    await pending;
    expect(state.quits).toBe(5);
    expect(relaunch).not.toHaveBeenCalled();
    expect(fetchImpl.mock.calls.map(([route]) => route)).not.toContain(PROCESS_QUIT_ROUTE);
  });

  it('fails with a reason when nothing is accepted', async () => {
    const { fetchImpl } = client({
      quit: () => response({ ok: false, status: 404 }),
      phase: () => 'ChampSelect',
    });
    const pending = makeDodge({ fetchImpl, delayMs: 0 }).dodge();
    await vi.advanceTimersByTimeAsync(10000);
    const result = await pending;
    expect(result.ok).toBe(false);
    expect(result.pending).toBeUndefined();
    expect(result.reason).toBe('you have to be in champ select to dodge');
  });

  it('uses an 8 second timeout', async () => {
    const fetchImpl = vi.fn((route: string, init?: RequestInit) => {
      if (route === TEAM_BUILDER_QUIT_ROUTE) {
        return new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener('abort', () => reject(new Error('aborted')));
        });
      }
      return Promise.resolve(response());
    });
    const pending = makeDodge({ fetchImpl, attempts: 1, delayMs: 0 }).dodge();
    await vi.advanceTimersByTimeAsync(7900);
    const early = vi.fn();
    void pending.then(early);
    await vi.advanceTimersByTimeAsync(0);
    expect(early).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(200);
    await expect(pending).resolves.toMatchObject({ ok: false, reason: 'the client did not respond in time' });
  });

  it('logs each attempt with phase and timer phase', async () => {
    const { fetchImpl } = client({ phase: (quits) => (quits < 2 ? 'ChampSelect' : 'Lobby') });
    const log = vi.fn();
    const pending = makeDodge({ fetchImpl, delayMs: 0, diag: { log } }).dodge();
    await vi.advanceTimersByTimeAsync(5000);
    await pending;
    expect(log).toHaveBeenCalledWith('dodge', {
      attempt: 1, step: 'team-builder', status: 204, hint: '', phase: 'ChampSelect', timerPhase: 'BAN_PICK',
    });
    expect(log).toHaveBeenCalledWith('dodge', {
      attempt: 2, step: 'team-builder', status: 204, hint: '', phase: 'Lobby', timerPhase: 'BAN_PICK',
    });
    expect(log).toHaveBeenCalledWith('dodge', expect.objectContaining({ step: 'result', ok: true }));
  });
});

describe('withTimeout', () => {
  it('rejects when the promise takes too long', async () => {
    vi.useFakeTimers();
    const pending = withTimeout(new Promise(() => {}), 500, 'slow');
    const settled = pending.catch((e: Error) => e.message);
    await vi.advanceTimersByTimeAsync(500);
    await expect(settled).resolves.toBe('slow');
    vi.useRealTimers();
  });
});

describe('postAccepted', () => {
  it('accepts a missing or successful response', () => {
    expect(postAccepted(undefined)).toBe(true);
    expect(postAccepted(response())).toBe(true);
    expect(postAccepted(response({ ok: false, status: 500 }))).toBe(false);
  });
});

describe('hasChampSelectSession', () => {
  it('returns true while the session route responds', async () => {
    const fetchImpl = vi.fn().mockResolvedValue(response());
    expect(await hasChampSelectSession(fetchImpl)).toBe(true);
  });
});
