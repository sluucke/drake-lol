import type { FetchLike } from '../lcu';
import { SESSION_ROUTE } from './champSelect';
import type { DiagLog } from './diagnostics';

export interface DodgeResponseLike {
  ok?: boolean;
  status?: number;
  text?: () => Promise<string>;
  json?: () => Promise<unknown>;
}

export interface DodgeOptions {
  fetchImpl?: FetchLike;
  relaunch?: () => Promise<boolean>;
  attempts?: number;
  delayMs?: number;
  postTimeoutMs?: number;
  verifyDelayMs?: number;
  diag?: DiagLog;
  onStatus?: (detail: string) => void;
}

export interface DodgeResult {
  ok: boolean;
  pending?: boolean;
  detail?: string;
  reason?: string;
}

export interface Dodge {
  dodge(): Promise<DodgeResult>;
}

export const TEAM_BUILDER_QUIT_ROUTE = '/lol-lobby-team-builder/champ-select/v1/session/quit';
export const PROCESS_QUIT_ROUTE = '/process-control/v1/process/quit';
export const GAMEFLOW_PHASE_ROUTE = '/lol-gameflow/v1/gameflow-phase';

const QUIT_NOT_ALLOWED = /does not allow quit/i;

export const RELAUNCH_TIMEOUT_MS = 2000;
export const DODGE_POST_TIMEOUT_MS = 8000;
export const DODGE_VERIFY_DELAY_MS = 400;
export const TIMER_PHASE_TIMEOUT_MS = 1000;

const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

export function withTimeout<T>(promise: T | PromiseLike<T>, ms: number, message = 'timed out'): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(message)), ms);
    Promise.resolve(promise).then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (error) => {
        clearTimeout(timer);
        reject(error);
      },
    );
  });
}

export const DODGE_ATTEMPTS = 5;
const DEFAULT_DELAY_MS = 250;

function explain(status: number): string {
  if (status === 404 || status === 400) {
    return 'you have to be in champ select to dodge';
  }
  return `the client refused (${status})`;
}

export async function readJson(res: DodgeResponseLike | null | undefined): Promise<unknown> {
  if (!res || typeof res.json !== 'function') return null;
  try {
    return await withTimeout(res.json(), 500, 'json timed out');
  } catch {
    return null;
  }
}

export async function hasChampSelectSession(fetchImpl: FetchLike = fetch): Promise<boolean> {
  try {
    const res = await fetchImpl(SESSION_ROUTE);
    return res.ok;
  } catch {
    return false;
  }
}

export async function readGameflowPhase(fetchImpl: FetchLike = fetch): Promise<string | null> {
  try {
    const res = await fetchImpl(GAMEFLOW_PHASE_ROUTE);
    if (!res.ok) return null;
    const body = await readJson(res);
    if (typeof body === 'string') return body;
    return (body as { phase?: string } | null)?.phase ?? null;
  } catch {
    return null;
  }
}

export async function leftChampSelect(fetchImpl: FetchLike = fetch): Promise<boolean> {
  if (await hasChampSelectSession(fetchImpl)) return false;
  const phase = await readGameflowPhase(fetchImpl);
  if (!phase) return true;
  return phase !== 'ChampSelect' && phase !== 'ReadyCheck';
}

export function postAccepted(res: DodgeResponseLike | null | undefined): boolean {
  return !res || res.ok !== false;
}

export async function readResponseHint(res: DodgeResponseLike | null | undefined): Promise<string> {
  if (!res || typeof res.text !== 'function') return '';
  try {
    const text = await withTimeout(res.text(), 500, '');
    if (!text) return '';
    return text.length > 120 ? `${text.slice(0, 120)}…` : text;
  } catch {
    return '';
  }
}

export function postProcessQuit(fetchImpl: FetchLike = fetch, signal?: AbortSignal): Promise<Response> {
  return fetchImpl(PROCESS_QUIT_ROUTE, signal ? { method: 'POST', signal } : { method: 'POST' });
}

export function postTeamBuilderQuit(fetchImpl: FetchLike = fetch, signal?: AbortSignal): Promise<Response> {
  return fetchImpl(TEAM_BUILDER_QUIT_ROUTE, signal ? { method: 'POST', signal } : { method: 'POST' });
}

export async function readTimerPhase(fetchImpl: FetchLike = fetch): Promise<string | null> {
  try {
    const res = await fetchImpl(SESSION_ROUTE);
    if (!res.ok) return null;
    const body = (await readJson(res)) as { timer?: { phase?: unknown } } | null;
    const phase = body?.timer?.phase;
    return typeof phase === 'string' ? phase : null;
  } catch {
    return null;
  }
}

function postWithAbort(
  fetchImpl: FetchLike,
  ms: number,
  send: (fetchImpl: FetchLike, signal?: AbortSignal) => Promise<Response> = postTeamBuilderQuit,
): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), ms);
  return withTimeout(send(fetchImpl, controller.signal), ms, 'post timed out').finally(() => {
    clearTimeout(timer);
  });
}

export function makeDodge({
  fetchImpl = fetch,
  relaunch,
  attempts = DODGE_ATTEMPTS,
  delayMs = DEFAULT_DELAY_MS,
  postTimeoutMs = DODGE_POST_TIMEOUT_MS,
  verifyDelayMs = DODGE_VERIFY_DELAY_MS,
  diag,
  onStatus = () => {},
}: DodgeOptions): Dodge {
  return {
    async dodge(): Promise<DodgeResult> {
      let reason = 'still in champ select';
      let trail = '';
      let accepted = 0;
      let tried = 0;
      let timerPhase: string | null = null;
      void withTimeout(readTimerPhase(fetchImpl), TIMER_PHASE_TIMEOUT_MS, 'timer phase timed out').then(
        (value) => {
          timerPhase = value;
        },
        () => {},
      );

      const note = (attempt: number, step: string, status: number, hint: string, phase: string | null) => {
        trail = `attempt ${attempt}: ${step} HTTP ${status}${hint ? ` (${hint})` : ''}`;
        onStatus(trail);
        diag?.log('dodge', { attempt, step, status, hint, phase, timerPhase });
      };

      const verify = async (): Promise<string | null> => {
        if (verifyDelayMs > 0) await sleep(verifyDelayMs);
        return readGameflowPhase(fetchImpl);
      };

      const finish = (result: DodgeResult): DodgeResult => {
        diag?.log('dodge', {
          attempt: tried,
          step: 'result',
          ok: result.ok,
          pending: result.pending === true,
          reason: result.reason ?? null,
          timerPhase,
        });
        return result;
      };

      const closeClient = async (): Promise<DodgeResult> => {
        onStatus('closing the client to dodge…');
        if (relaunch) {
          let relaunched = false;
          try {
            relaunched = await withTimeout(relaunch(), RELAUNCH_TIMEOUT_MS, 'relaunch timed out');
          } catch {
            relaunched = false;
          }
          diag?.log('dodge', { attempt: tried, step: 'relaunch', ok: relaunched });
        }
        try {
          const res = await postWithAbort(fetchImpl, postTimeoutMs, postProcessQuit);
          const status = res.status || 0;
          diag?.log('dodge', { attempt: tried, step: 'process-quit', status });
          if (postAccepted(res)) return { ok: true, detail: 'closing the client to dodge' };
          return { ok: false, reason: `the client refused to close (${status})`, detail: `process quit HTTP ${status}` };
        } catch (e) {
          const message = (e as Error).message;
          diag?.log('dodge', { attempt: tried, step: 'process-quit', status: 0 });
          return { ok: false, reason: `could not close the client (${message})`, detail: 'process quit failed' };
        }
      };

      for (let i = 1; i <= attempts; i += 1) {
        tried = i;
        onStatus(`attempt ${i}: team-builder…`);
        let status = 0;
        let hint = '';
        let phase: string | null = null;
        let res: Response | null = null;
        try {
          res = await postWithAbort(fetchImpl, postTimeoutMs);
        } catch (e) {
          const message = (e as Error).message;
          reason = message === 'post timed out' || message.toLowerCase().includes('abort')
            ? 'the client did not respond in time'
            : `could not reach the client (${message})`;
          onStatus(`attempt ${i}: team-builder ${reason}`);
          diag?.log('dodge', { attempt: i, step: 'team-builder', status: 0, hint: reason, phase: null, timerPhase });
        }
        if (res) {
          status = res.status || 0;
          hint = await readResponseHint(res);
          if (!postAccepted(res)) {
            reason = explain(status);
            if (QUIT_NOT_ALLOWED.test(hint)) {
              note(i, 'team-builder', status, hint, null);
              return finish(await closeClient());
            }
          } else {
            accepted += 1;
            phase = await verify();
          }
          note(i, 'team-builder', status || 200, hint, phase);
        }
        if (phase && phase !== 'ChampSelect') {
          return finish({ ok: true, detail: `left on attempt ${i}` });
        }
        if (i < attempts && delayMs > 0) await sleep(delayMs);
      }

      if (accepted > 0) {
        return finish({ ok: false, pending: true, detail: trail });
      }
      return finish({ ok: false, reason, detail: trail });
    },
  };
}
