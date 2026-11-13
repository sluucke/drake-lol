import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { SESSION_ROUTE } from '../src/features/champSelect';
import {
  makeDodge,
  lcdsDodgeRoute,
  LCDS_DODGE_BODY,
  GAMEFLOW_DODGE_ROUTE,
  GAMEFLOW_PHASE_ROUTE,
  GAMEFLOW_SESSION_ROUTE,
  DODGE_VERIFY_DELAY_MS,
  withTimeout,
  hasChampSelectSession,
  leftChampSelect,
  postAccepted,
  postLcdsDodge,
  buildGameflowDodgeBody,
  fallbackDodgeSteps,
  postTeamBuilderQuit,
  TEAM_BUILDER_QUIT_ROUTE,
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

describe('buildGameflowDodgeBody', () => {
  it('maps gameflow session fields into the dodge payload', () => {
    expect(
      buildGameflowDodgeBody({
        phase: 'ChampSelect',
        gameDodge: { state: 'Invalid', dodgeIds: [1], phase: 'ChampSelect' },
      }),
    ).toEqual({
      dodgeData: { state: 'Invalid', dodgeIds: [1], phase: 'ChampSelect' },
      state: 'Invalid',
      dodgeIds: [1],
      phase: 'ChampSelect',
    });
  });

  it('returns null when gameDodge is missing', () => {
    expect(buildGameflowDodgeBody({ phase: 'ChampSelect' })).toBeNull();
  });
});

describe('postLcdsDodge', () => {
  it('posts the invoke route with the lcds body', async () => {
    const fetchImpl = vi.fn().mockResolvedValue(response());
    await postLcdsDodge(fetchImpl);

    expect(fetchImpl).toHaveBeenCalledWith(lcdsDodgeRoute(), { method: 'POST' });
    expect(LCDS_DODGE_BODY).toEqual(['', 'teambuilder-draft', 'quitV2', '']);
  });

  it('keeps the args array unescaped in the query', () => {
    expect(lcdsDodgeRoute()).toBe(
      '/lol-login/v1/session/invoke?destination=lcdsServiceProxy&method=call&args=["","teambuilder-draft","quitV2",""]',
    );
  });
});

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

describe('fallbackDodgeSteps', () => {
  it('lists lcds then gameflow', () => {
    expect(fallbackDodgeSteps(fetch).map((step) => step.name)).toEqual(['lcds', 'gameflow']);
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
      if (route === GAMEFLOW_SESSION_ROUTE) {
        return response({ json: { phase: 'ChampSelect', gameDodge: { state: 'Invalid', dodgeIds: [] } } });
      }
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
    expect(routes.some((route) => route.startsWith('/lol-login/'))).toBe(false);
    expect(routes).not.toContain(GAMEFLOW_DODGE_ROUTE);
  });

  it('falls back to lcds only after every quit is refused', async () => {
    const { fetchImpl, state } = client({
      quit: () => response({ ok: false, status: 404 }),
      phase: () => 'ChampSelect',
    });
    const pending = makeDodge({ fetchImpl, delayMs: 0 }).dodge();
    await vi.advanceTimersByTimeAsync(10000);
    await pending;
    expect(state.quits).toBe(5);
    const routes = fetchImpl.mock.calls.map(([route]) => route);
    const lcds = routes.findIndex((route) => route.startsWith('/lol-login/v1/session/invoke'));
    const gameflow = routes.indexOf(GAMEFLOW_DODGE_ROUTE);
    expect(lcds).toBeGreaterThan(routes.lastIndexOf(TEAM_BUILDER_QUIT_ROUTE));
    expect(gameflow).toBeGreaterThan(lcds);
    expect(fetchImpl).toHaveBeenCalledWith(lcdsDodgeRoute(), expect.any(Object));
  });

  it('goes straight to lcds when the champ select does not allow quitting', async () => {
    const refusal = '{"errorCode":"RPC_ERROR","httpStatus":400,"message":"Current champ select does not allow quitting"}';
    const { fetchImpl, state } = client({
      quit: () => response({ ok: false, status: 400, text: refusal }),
      phase: () => 'ChampSelect',
    });
    const pending = makeDodge({ fetchImpl, delayMs: 0 }).dodge();
    await vi.advanceTimersByTimeAsync(10000);
    await pending;
    expect(state.quits).toBe(1);
    expect(fetchImpl).toHaveBeenCalledWith(lcdsDodgeRoute(), expect.any(Object));
  });

  it('does not use the fallbacks when a quit was accepted', async () => {
    const { fetchImpl } = client({
      quit: (n) => (n === 1 ? response({ ok: false, status: 500 }) : response({ status: 204 })),
      phase: () => 'ChampSelect',
    });
    const pending = makeDodge({ fetchImpl, delayMs: 0 }).dodge();
    await vi.advanceTimersByTimeAsync(10000);
    await pending;
    expect(fetchImpl).not.toHaveBeenCalledWith(lcdsDodgeRoute(), expect.any(Object));
  });

  it('fails with a reason when nothing is accepted', async () => {
    const { fetchImpl } = client({
      quit: () => response({ ok: false, status: 404 }),
      phase: () => 'ChampSelect',
    });
    const pending = makeDodge({ fetchImpl, delayMs: 0, fallbackSteps: [] }).dodge();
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
