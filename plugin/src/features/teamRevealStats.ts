import type { FetchLike, Lcu } from '../lcu';
import type { HttpFetch } from './proxyFetch';
import type { ChampSelectPlayer, ChampSelectSession } from './champSelect';
import { resolveChampSelectPuuid } from './champSelectPuuid';
import { formatRiotId, SUMMONER_BY_PUUID_ROUTE, SUMMONER_BY_ID_ROUTE } from './reveal';
import type { RiotIdParts, SummonerRecord } from './reveal';
import { createSgpContext, fetchQueueMatchHistory, normalizeMatchGames } from './sgpMatchHistory';
import type { MatchHistoryPayload, RawMatchGame, RawMatchParticipant } from './sgpMatchHistory';

export interface RevealPlayer extends ChampSelectPlayer {
  position?: string;
  selectedChampionId?: number;
  riotId?: string;
  obf?: string;
}

export interface RevealSession extends ChampSelectSession {
  myTeam?: RevealPlayer[];
  gameData?: {
    gameId?: number;
    queueId?: number;
    queue?: { id?: number; queueId?: number };
  };
  counter?: number;
}

export interface IdentitySource extends RiotIdParts {
  puuid?: string;
  summonerId?: number;
  obfuscatedPuuid?: string;
  obf?: string;
  riotId?: string;
}

export interface RemappableRow extends IdentitySource {
  cellId?: number;
  assignedPosition?: string;
  isLocalPlayer?: boolean;
}

export interface MatchPoolEntry {
  queueId?: unknown;
}

export interface MatchEntry {
  game: RawMatchGame;
  participant: RawMatchParticipant;
  queueId: number;
}

export interface RankedQueueEntry {
  queueType?: string;
  tier?: string;
  division?: string;
  rank?: string;
  leaguePoints?: number;
  wins?: number;
  currentSeasonWinsForRewards?: number;
  losses?: number | string | null;
  loss?: number | string | null;
  games?: number;
}

export interface RankedStatsPayload {
  queueMap?: Record<string, RankedQueueEntry | null> | null;
  queues?: (RankedQueueEntry | null)[] | null;
}

export interface RankedQueueRank {
  tier: string;
  division: string;
  lp: number;
  wins: number;
  losses: number;
  winRate: number;
  hasRank: boolean;
}

export interface RankedQueues {
  solo: RankedQueueRank;
  flex: RankedQueueRank;
}

export interface RecentGame {
  championId: number;
  win: boolean;
  kills: number;
  deaths: number;
  assists: number;
}

export interface PickedChampionStats {
  pickedChampionId: number;
  pickedGames: number;
  pickedWins: number;
  pickedLosses: number;
  pickedWinRate: number;
}

export interface EntrySummary {
  wins: number;
  losses: number;
  winRate: number;
  kda: number;
  last12hWins: number;
  last12hLosses: number;
  mostPlayedChampionId: number;
  mostPlayedCount: number;
  matchesUsed: number;
  queueScopedMatches: number;
}

export interface PlayerStats extends EntrySummary, PickedChampionStats {
  recentGames: RecentGame[];
}

export interface SeasonMainStats {
  seasonMostPlayedChampionId: number;
  seasonMostPlayedCount: number;
  seasonMostPlayedWins: number;
  seasonMostPlayedLosses: number;
  seasonMostPlayedWinRate: number;
}

export interface SeasonStats {
  seasonWins: number;
  seasonLosses: number;
  seasonWinRate: number;
  seasonTier: string;
  seasonDivision: string;
  seasonLp: number;
  hasSeason: boolean;
}

export interface TeamRevealRow extends PlayerStats, SeasonMainStats, SeasonStats {
  cellId: number;
  puuid: string;
  riotId: string;
  isLocalPlayer: boolean;
  rankedQueueType: string;
  assignedPosition: string;
  soloRank: RankedQueueRank;
  flexRank: RankedQueueRank;
  matchesPending: boolean;
  historyGames?: RawMatchGame[];
}

export interface SeasonEntry {
  id?: number;
  seasonId?: number;
  isActive?: boolean;
  active?: boolean;
}

export type SeasonPayload =
  | SeasonEntry[]
  | {
      seasonId?: number;
      seasons?: SeasonEntry[];
      currentSplitSeasons?: SeasonEntry[];
      splitSeasons?: SeasonEntry[];
    }
  | null
  | undefined;

export interface FetchTimingInput {
  lastMs?: number | null;
  lastConcurrency?: number | null;
}

export interface RevealDurationInput extends FetchTimingInput {
  concurrency?: number | null;
}

export interface PlayerStatsOptions {
  recentPool?: string;
  last5Pool?: string;
  sampleSize?: number;
  pickedChampionId?: number;
}

export interface TeamRevealSnapshotOptions {
  session: RevealSession | null | undefined;
  lcu: Pick<Lcu, 'get'>;
  fetchImpl?: FetchLike | HttpFetch;
  sampleSize?: number;
  seasonSampleSize?: number;
  recentPool?: string;
  last5Pool?: string;
  fetchConcurrency?: number;
  now?: number;
  onProgress?: (rows: TeamRevealRow[]) => void;
  signal?: AbortSignal;
}

export interface RemapResult<R> {
  rows: R[];
  changed: boolean;
  ok: boolean;
}

export interface RefreshPickedRow {
  cellId: number;
  puuid: string;
  pickedChampionId?: number;
  historyGames?: RawMatchGame[];
}

export const TEAM_REVEAL_SAMPLE_SIZE = 50;
export const TEAM_REVEAL_SAMPLE_SIZES = [20, 50, 100];
export const TEAM_REVEAL_SEASON_SAMPLE_SIZE = 100;
export const TEAM_REVEAL_SEASON_MAX = 300;
export const TEAM_REVEAL_NATIVE_HISTORY_MAX = 100;
export const TEAM_REVEAL_FETCH_CONCURRENCY = 1;
export const TEAM_REVEAL_FETCH_CONCURRENCIES = [1, 2, 3, 5];
export const TEAM_REVEAL_RECENT_GAMES = 5;
export const LAST_12H_MS = 12 * 60 * 60 * 1000;

export const MATCH_POOL_RANKED_BOTH = 'ranked_both';
export const MATCH_POOL_CURRENT_QUEUE = 'current_queue';
export const MATCH_POOL_ANY = 'any';

export const RANKED_QUEUE_BY_ID: Record<number, string> = {
  420: 'RANKED_SOLO_5x5',
  440: 'RANKED_FLEX_SR',
};

export const RANKED_SOLO = 'RANKED_SOLO_5x5';
export const RANKED_FLEX = 'RANKED_FLEX_SR';

export function normalizeMatchPool(value: unknown, fallback: string = MATCH_POOL_RANKED_BOTH): string {
  const raw = String(value || '').trim().toLowerCase();
  if (raw === MATCH_POOL_RANKED_BOTH || raw === MATCH_POOL_CURRENT_QUEUE || raw === MATCH_POOL_ANY) {
    return raw;
  }
  return fallback;
}

export function normalizeSampleSize(value: unknown, fallback = TEAM_REVEAL_SAMPLE_SIZE): number {
  const n = Number(value) || 0;
  return TEAM_REVEAL_SAMPLE_SIZES.includes(n) ? n : fallback;
}

export function normalizeFetchConcurrency(value: unknown, fallback = TEAM_REVEAL_FETCH_CONCURRENCY): number {
  const n = Number(value) || 0;
  return TEAM_REVEAL_FETCH_CONCURRENCIES.includes(n) ? n : fallback;
}

export function filterMatchEntriesByPool<T extends MatchPoolEntry>(
  entries: T[] | null | undefined,
  queueId: unknown,
  pool?: unknown,
): T[] {
  const list = Array.isArray(entries) ? entries : [];
  const mode = normalizeMatchPool(pool);
  const qid = Number(queueId) || 0;
  if (mode === MATCH_POOL_ANY) return list;
  if (mode === MATCH_POOL_RANKED_BOTH) {
    return list.filter((entry) => Boolean(RANKED_QUEUE_BY_ID[Number(entry?.queueId) || 0]));
  }
  // Note: "Recent W/L" / "Recent KDA" / "Last 12h" use MATCH_POOL_RANKED_BOTH
  // by default (see buildPlayerStats' recentPool default below), which never
  // reaches this branch and never depends on qid — so a wrong/unresolved qid
  // here cannot zero those out. Only "current_queue" mode (opt-in via
  // settings, and the default for last5Pool/"Last 5") is scoped by it.
  return list.filter((entry) => (Number(entry?.queueId) || 0) === qid);
}

export function recommendFetchConcurrency({ lastMs, lastConcurrency }: FetchTimingInput = {}): number {
  const prev = normalizeFetchConcurrency(lastConcurrency);
  const ms = Number(lastMs) || 0;
  if (ms <= 0) return prev;
  if (ms > 15000 && prev > 1) {
    const idx = TEAM_REVEAL_FETCH_CONCURRENCIES.indexOf(prev);
    return TEAM_REVEAL_FETCH_CONCURRENCIES[Math.max(0, idx - 1)];
  }
  if (ms >= 8000 && prev === 1) return 2;
  return prev;
}

export function estimateRevealDurationMs({
  concurrency,
  lastMs,
  lastConcurrency,
}: RevealDurationInput = {}): number {
  const next = normalizeFetchConcurrency(concurrency);
  const prev = normalizeFetchConcurrency(lastConcurrency);
  const ms = Number(lastMs) || 0;
  if (ms > 0 && prev > 0) {
    return Math.round(ms * (prev / next));
  }
  return Math.round(Math.ceil(5 / next) * 3500);
}
export function readAssignedPosition(
  player: { assignedPosition?: string; position?: string } | null | undefined,
): string {
  const raw = String(player?.assignedPosition ?? player?.position ?? '').trim().toUpperCase();
  if (!raw || raw === 'UNSELECTED') return '';
  return raw;
}

function playerIdentityKeys(player: IdentitySource | undefined): string[] {
  const keys: string[] = [];
  const puuid = String(player?.puuid || '').trim();
  if (puuid) keys.push(`p:${puuid}`);
  const obf = String(player?.obfuscatedPuuid || player?.obf || '').trim();
  if (obf) keys.push(`o:${obf}`);
  const summonerId = Number(player?.summonerId) || 0;
  if (summonerId) keys.push(`s:${summonerId}`);
  if (keys.length) return keys;
  const riotId = String(player?.riotId || formatRiotId(player) || '')
    .trim()
    .toLowerCase();
  if (riotId) keys.push(`r:${riotId}`);
  return keys;
}

export function remapSnapshotToSession<R extends RemappableRow>(
  snapshot: R[] | null | undefined,
  session: RevealSession | null | undefined,
): RemapResult<R> {
  if (!Array.isArray(snapshot) || !snapshot.length) {
    return { rows: snapshot || [], changed: false, ok: false };
  }
  const team = Array.isArray(session?.myTeam) ? session.myTeam : [];
  if (!team.length) return { rows: snapshot, changed: false, ok: false };

  const byIdentity = new Map<string, R>();
  for (const row of snapshot) {
    for (const key of playerIdentityKeys(row)) byIdentity.set(key, row);
  }

  const localCellId = Number(session?.localPlayerCellId ?? -1);
  let changed = false;
  const used = new Set<R>();
  const rows: (R & { cellId: number })[] = [];
  for (let index = 0; index < team.length; index += 1) {
    const player = team[index];
    const cellId = Number(player?.cellId ?? index);
    const prev = playerIdentityKeys(player)
      .map((key) => byIdentity.get(key))
      .find((row) => row !== undefined);
    if (!prev || used.has(prev)) return { rows: snapshot, changed: false, ok: false };
    used.add(prev);
    const assignedPosition = readAssignedPosition(player);
    const isLocalPlayer = cellId === localCellId;
    if (
      Number(prev.cellId) !== cellId ||
      (prev.assignedPosition || '') !== assignedPosition ||
      Boolean(prev.isLocalPlayer) !== isLocalPlayer
    ) {
      changed = true;
    }
    rows.push({
      ...prev,
      cellId,
      assignedPosition,
      isLocalPlayer,
    });
  }

  if (rows.length !== snapshot.length) return { rows: snapshot, changed: false, ok: false };
  rows.sort((a, b) => a.cellId - b.cellId);
  return { rows, changed, ok: true };
}

export function readLobbyKey(session: RevealSession | null | undefined): string {
  if (!session) return '';
  const gameId = session.gameId ?? session.gameData?.gameId;
  if (gameId != null && Number(gameId) !== 0) return `game:${gameId}`;
  const chat =
    session.chatDetails?.chatRoomName ??
    session.chatDetails?.multiUserChatId ??
    session.chatDetails?.mucJwtDto?.channelClaim;
  if (chat) return `chat:${chat}`;
  if (session.counter != null && session.counter >= 0) return `counter:${session.counter}`;
  return '';
}

export function matchHistoryRoute(puuid: string, sampleSize: number = TEAM_REVEAL_SAMPLE_SIZE): string {
  return `/lol-match-history/v1/products/lol/${puuid}/matches?begIndex=0&endIndex=${sampleSize}`;
}

export function rankedStatsRoute(puuid: string): string {
  return `/lol-ranked/v1/ranked-stats/${puuid}`;
}

export function leagueLaddersRoute(puuid: string): string {
  return `/lol-ranked/v1/league-ladders/${puuid}`;
}

export function currentSeasonRoute(): string {
  return '/lol-seasons/v1/season/product/LOL';
}

export function readCurrentSeasonId(payload: SeasonPayload): number {
  if (!payload) return 0;
  if (!Array.isArray(payload) && typeof payload.seasonId === 'number') return payload.seasonId;
  const seasons = Array.isArray(payload)
    ? payload
    : payload.seasons || payload.currentSplitSeasons || payload.splitSeasons || [];
  for (const season of seasons) {
    if (season?.isActive || season?.active) {
      return readNumber(season.id ?? season.seasonId);
    }
  }
  if (!seasons.length) return 0;
  const sorted = [...seasons].sort(
    (a, b) => readNumber(b.id ?? b.seasonId) - readNumber(a.id ?? a.seasonId),
  );
  return readNumber(sorted[0]?.id ?? sorted[0]?.seasonId);
}

function readGameSeasonId(game: RawMatchGame | null | undefined): number {
  return readNumber(game?.seasonId ?? game?.gameSeasonId ?? game?.season?.id ?? game?.season?.seasonId);
}

export function formatWl(
  wins: number | null | undefined,
  losses: number | null | undefined,
  winRate?: number | null,
): string {
  const w = wins ?? 0;
  const l = losses ?? 0;
  const total = w + l;
  const rate = winRate ?? (total ? Math.round((w / total) * 100) : 0);
  return `${w}W/${l}L · ${rate}%`;
}

export function formatWlPair(wins: number | null | undefined, losses: number | null | undefined): string {
  return `${wins ?? 0}W/${losses ?? 0}L`;
}

export function readRankedQueueType(queueId: unknown): string {
  return RANKED_QUEUE_BY_ID[Number(queueId)] || '';
}

function readQueueId(session: RevealSession | null | undefined): number {
  const fromQueue = session?.gameData?.queue;
  // Nullish-coalesce to pick the first field that's actually present, then
  // convert once at the end. A `Number(x) || Number(y) || ...` chain would
  // treat a genuinely-0 queueId (custom games/practice tool) as "missing"
  // and keep falling through to the wrong fallback field.
  const raw = fromQueue?.id ?? fromQueue?.queueId ?? session?.gameData?.queueId ?? session?.queueId ?? 0;
  return Number(raw) || 0;
}

function readGames(payload: MatchHistoryPayload, puuid = ''): RawMatchGame[] {
  return normalizeMatchGames(payload, puuid);
}

export function seasonHistoryCount(
  rank: { wins?: number; losses?: number } | null | undefined,
  fallback: number = TEAM_REVEAL_SEASON_SAMPLE_SIZE,
): number {
  const wins = rank?.wins || 0;
  const losses = rank?.losses || 0;
  const total = wins + losses;
  if (wins > 0 && losses === 0) {
    return Math.min(Math.max(Math.ceil(wins / 0.55), fallback), TEAM_REVEAL_SEASON_MAX);
  }
  if (total <= 0) return fallback;
  return Math.min(Math.max(total, fallback), TEAM_REVEAL_SEASON_MAX);
}

function readGameQueueId(game: RawMatchGame | null | undefined): number {
  return Number(game?.queueId ?? game?.gameQueueConfigId ?? game?.queue?.id ?? 0) || 0;
}

function pickParticipant(game: RawMatchGame | null | undefined, puuid: string): RawMatchParticipant | null {
  const participants = Array.isArray(game?.participants) ? game.participants : [];
  return (
    participants.find((p) => p?.puuid === puuid || p?.playerPuuid === puuid || p?.summoner?.puuid === puuid) ||
    null
  );
}

function readWin(
  game: RawMatchGame | null | undefined,
  participant: RawMatchParticipant | null | undefined,
): boolean {
  const raw: unknown = participant?.stats?.win ?? participant?.win ?? game?.win;
  if (raw === true || raw === 1) return true;
  if (raw === false || raw === 0) return false;
  if (typeof raw === 'string') return raw.toLowerCase() === 'win' || raw.toLowerCase() === 'true';
  return false;
}

function readNumber(value: unknown): number {
  return Number(value) || 0;
}

function readChampionId(
  game: RawMatchGame | null | undefined,
  participant: RawMatchParticipant | null | undefined,
): number {
  return readNumber(participant?.championId ?? participant?.champion?.id ?? game?.championId);
}

function readTimestamp(game: RawMatchGame | null | undefined): number {
  return (
    readNumber(game?.gameCreation) ||
    readNumber(game?.gameCreationDate) ||
    readNumber(game?.gameEndTimestamp) ||
    readNumber(game?.gameStartTime) ||
    0
  );
}

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

function readCount(value: unknown): number {
  const n = Number(value);
  return Number.isFinite(n) && n >= 0 ? n : 0;
}

function rankEntryScore(entry: RankedQueueEntry | null | undefined): number {
  if (!entry) return -1;
  return readCount(entry.losses) * 100 + readCount(entry.games);
}

function listRankedQueueEntries(payload: RankedStatsPayload | null | undefined): RankedQueueEntry[] {
  const out: RankedQueueEntry[] = [];
  const queueMap = payload?.queueMap && typeof payload.queueMap === 'object' ? payload.queueMap : {};
  for (const [key, entry] of Object.entries(queueMap)) {
    if (!entry || typeof entry !== 'object') continue;
    out.push({ ...entry, queueType: entry.queueType || key });
  }
  for (const entry of Array.isArray(payload?.queues) ? payload.queues : []) {
    if (!entry || typeof entry !== 'object') continue;
    out.push(entry);
  }
  return out;
}

function pickQueueEntry(
  payload: RankedStatsPayload | null | undefined,
  queueType: string,
): RankedQueueEntry | null {
  const matched = listRankedQueueEntries(payload).filter(
    (entry) => String(entry.queueType || '') === queueType,
  );
  if (!matched.length) return payload?.queueMap?.[queueType] || null;
  matched.sort((a, b) => rankEntryScore(b) - rankEntryScore(a));
  return matched[0];
}

function readQueueRank(entry: RankedQueueEntry | null | undefined): RankedQueueRank {
  if (!entry) {
    return {
      tier: '',
      division: '',
      lp: 0,
      wins: 0,
      losses: 0,
      winRate: 0,
      hasRank: false,
    };
  }
  const wins = readCount(entry.wins ?? entry.currentSeasonWinsForRewards);
  const games = readCount(entry.games);
  const parsedLosses = entry.losses != null && entry.losses !== ''
    ? readCount(entry.losses)
    : entry.loss != null && entry.loss !== ''
      ? readCount(entry.loss)
      : null;
  const losses = parsedLosses != null && !(parsedLosses === 0 && games > wins)
    ? parsedLosses
    : games >= wins && games > 0
      ? games - wins
      : parsedLosses ?? 0;
  const total = wins + losses;
  const tier = String(entry.tier || '').trim();
  const division = String(entry.division || entry.rank || '').trim();
  return {
    tier,
    division,
    lp: readCount(entry.leaguePoints),
    wins,
    losses,
    winRate: total ? Math.round((wins / total) * 100) : 0,
    hasRank: Boolean(tier && tier !== 'NONE' && tier !== 'UNRANKED') || total > 0,
  };
}

export function readRankedQueues(rankedPayload: RankedStatsPayload | null | undefined): RankedQueues {
  return {
    solo: readQueueRank(pickQueueEntry(rankedPayload, RANKED_SOLO)),
    flex: readQueueRank(pickQueueEntry(rankedPayload, RANKED_FLEX)),
  };
}

function emptyPlayerStats(): PlayerStats {
  return {
    wins: 0,
    losses: 0,
    winRate: 0,
    kda: 0,
    last12hWins: 0,
    last12hLosses: 0,
    mostPlayedChampionId: 0,
    mostPlayedCount: 0,
    matchesUsed: 0,
    queueScopedMatches: 0,
    recentGames: [],
    pickedChampionId: 0,
    pickedGames: 0,
    pickedWins: 0,
    pickedLosses: 0,
    pickedWinRate: 0,
  };
}

function emptyPickedChampionStats(): PickedChampionStats {
  return {
    pickedChampionId: 0,
    pickedGames: 0,
    pickedWins: 0,
    pickedLosses: 0,
    pickedWinRate: 0,
  };
}

function emptySeasonMain(): SeasonMainStats {
  return {
    seasonMostPlayedChampionId: 0,
    seasonMostPlayedCount: 0,
    seasonMostPlayedWins: 0,
    seasonMostPlayedLosses: 0,
    seasonMostPlayedWinRate: 0,
  };
}

function makeRevealRow({
  cellId,
  puuid,
  riotId,
  isLocalPlayer,
  rankedQueueType,
  ranks,
  assignedPosition = '',
  stats = emptyPlayerStats(),
  seasonMain = emptySeasonMain(),
  season,
  matchesPending = false,
}: {
  cellId: number;
  puuid: string;
  riotId: string;
  isLocalPlayer: boolean;
  rankedQueueType: string;
  ranks: RankedQueues;
  assignedPosition?: string;
  stats?: PlayerStats;
  seasonMain?: SeasonMainStats;
  season: SeasonStats;
  matchesPending?: boolean;
}): TeamRevealRow {
  return {
    cellId,
    puuid,
    riotId,
    isLocalPlayer,
    rankedQueueType,
    assignedPosition,
    soloRank: ranks.solo,
    flexRank: ranks.flex,
    matchesPending: Boolean(matchesPending),
    ...stats,
    ...seasonMain,
    ...season,
  };
}

function yieldUi(): Promise<void> {
  return new Promise<void>((resolve) => setTimeout(resolve, 0));
}

async function mapPool<T, R>(
  items: T[],
  limit: number,
  mapper: (item: T, index: number) => Promise<R>,
): Promise<R[]> {
  const results = new Array<R>(items.length);
  let next = 0;
  async function worker() {
    while (next < items.length) {
      const index = next;
      next += 1;
      results[index] = await mapper(items[index], index);
    }
  }
  const workers = Array.from({ length: Math.min(Math.max(limit, 1), items.length) }, () => worker());
  if (workers.length) await Promise.all(workers);
  return results;
}

function readSeasonStats(ranks: RankedQueues, queueType: string): SeasonStats {
  const empty: SeasonStats = {
    seasonWins: 0,
    seasonLosses: 0,
    seasonWinRate: 0,
    seasonTier: '',
    seasonDivision: '',
    seasonLp: 0,
    hasSeason: false,
  };
  if (!queueType) return empty;
  const rank = queueType === RANKED_FLEX ? ranks.flex : queueType === RANKED_SOLO ? ranks.solo : null;
  if (!rank) return empty;
  return {
    seasonWins: rank.wins,
    seasonLosses: rank.losses,
    seasonWinRate: rank.winRate,
    seasonTier: rank.tier,
    seasonDivision: rank.division,
    seasonLp: rank.lp,
    hasSeason: rank.hasRank,
  };
}

function resolveParticipantByIdentity(
  game: RawMatchGame | null | undefined,
  puuid: string,
): RawMatchParticipant | null {
  const identities = Array.isArray(game?.participantIdentities) ? game.participantIdentities : [];
  const participants = Array.isArray(game?.participants) ? game.participants : [];
  const identity = identities.find((entry) => {
    const player = entry?.player || {};
    const idPuuid = player?.puuid || player?.playerPuuid || player?.summoner?.puuid;
    return idPuuid === puuid;
  });
  if (!identity?.participantId) return null;
  return participants.find((entry) => Number(entry?.participantId) === Number(identity.participantId)) || null;
}

function resolveParticipant(game: RawMatchGame, puuid: string): RawMatchParticipant | null {
  return pickParticipant(game, puuid) || resolveParticipantByIdentity(game, puuid);
}

function listParticipantEntries(games: RawMatchGame[], puuid: string): MatchEntry[] {
  const entries: MatchEntry[] = [];
  for (const game of games) {
    const participant = resolveParticipant(game, puuid);
    if (!participant) continue;
    entries.push({
      game,
      participant,
      queueId: readGameQueueId(game),
    });
  }
  return entries;
}

function summarizeEntries(selected: MatchEntry[], now: number): EntrySummary {
  let wins = 0;
  let losses = 0;
  let kills = 0;
  let deaths = 0;
  let assists = 0;
  let last12hWins = 0;
  let last12hLosses = 0;
  const championCounts = new Map<number, number>();
  const windowStart = now - LAST_12H_MS;

  for (const entry of selected) {
    const game = entry.game;
    const participant = entry.participant;

    const didWin = readWin(game, participant);
    if (didWin) wins += 1;
    else losses += 1;

    kills += readNumber(participant?.stats?.kills ?? participant?.kills);
    deaths += readNumber(participant?.stats?.deaths ?? participant?.deaths);
    assists += readNumber(participant?.stats?.assists ?? participant?.assists);

    const playedAt = readTimestamp(game);
    if (playedAt >= windowStart && playedAt <= now) {
      if (didWin) last12hWins += 1;
      else last12hLosses += 1;
    }

    const championId = readChampionId(game, participant);
    if (championId) {
      championCounts.set(championId, (championCounts.get(championId) || 0) + 1);
    }
  }

  const total = wins + losses;
  let mostPlayedChampionId = 0;
  let mostPlayedCount = 0;
  for (const [championId, count] of championCounts.entries()) {
    const bestCount = championCounts.get(mostPlayedChampionId) || 0;
    if (!mostPlayedChampionId || count > bestCount || (count === bestCount && championId < mostPlayedChampionId)) {
      mostPlayedChampionId = championId;
      mostPlayedCount = count;
    }
  }

  return {
    wins,
    losses,
    winRate: total ? Math.round((wins / total) * 100) : 0,
    kda: deaths ? round2((kills + assists) / deaths) : round2(kills + assists),
    last12hWins,
    last12hLosses,
    mostPlayedChampionId,
    mostPlayedCount,
    matchesUsed: selected.length,
    queueScopedMatches: selected.length,
  };
}

export function buildPickedChampionStats(
  games: RawMatchGame[],
  puuid: string,
  championId: unknown,
  queueId: unknown,
  pool: string = MATCH_POOL_RANKED_BOTH,
): PickedChampionStats {
  const empty = emptyPickedChampionStats();
  const id = readNumber(championId);
  if (!puuid || !id) return empty;
  const selected = filterMatchEntriesByPool(listParticipantEntries(games, puuid), queueId, pool).filter(
    (entry) => readChampionId(entry.game, entry.participant) === id,
  );
  let wins = 0;
  let losses = 0;
  for (const entry of selected) {
    if (readWin(entry.game, entry.participant)) wins += 1;
    else losses += 1;
  }
  const total = wins + losses;
  return {
    pickedChampionId: id,
    pickedGames: total,
    pickedWins: wins,
    pickedLosses: losses,
    pickedWinRate: total ? Math.round((wins / total) * 100) : 0,
  };
}

function buildPlayerStats(
  games: RawMatchGame[],
  puuid: string,
  queueId: number,
  now: number,
  {
    recentPool = MATCH_POOL_RANKED_BOTH,
    last5Pool = MATCH_POOL_CURRENT_QUEUE,
    sampleSize = TEAM_REVEAL_SAMPLE_SIZE,
    pickedChampionId = 0,
  }: PlayerStatsOptions = {},
): PlayerStats {
  const entries = listParticipantEntries(games, puuid);
  const byRecent = filterMatchEntriesByPool(entries, queueId, recentPool).sort(
    (a, b) => readTimestamp(b.game) - readTimestamp(a.game),
  );
  const recentSelected = byRecent.slice(0, sampleSize);
  const last5Selected = filterMatchEntriesByPool(entries, queueId, last5Pool);
  const summary = summarizeEntries(recentSelected, now);
  const picked = buildPickedChampionStats(games, puuid, pickedChampionId, queueId, recentPool);

  return {
    ...summary,
    ...picked,
    recentGames: listRecentGames(last5Selected),
  };
}

function listRecentGames(entries: MatchEntry[], limit = TEAM_REVEAL_RECENT_GAMES): RecentGame[] {
  const ordered = [...entries].sort((a, b) => readTimestamp(b.game) - readTimestamp(a.game));
  return ordered.slice(0, limit).map((entry) => ({
    championId: readChampionId(entry.game, entry.participant),
    win: readWin(entry.game, entry.participant),
    kills: readNumber(entry.participant?.stats?.kills ?? entry.participant?.kills),
    deaths: readNumber(entry.participant?.stats?.deaths ?? entry.participant?.deaths),
    assists: readNumber(entry.participant?.stats?.assists ?? entry.participant?.assists),
  }));
}

function pickMostPlayedChampion(
  championStats: Map<number, { wins: number; losses: number }>,
): { championId: number; games: number } {
  let championId = 0;
  let games = 0;
  for (const [id, stat] of championStats.entries()) {
    const count = stat.wins + stat.losses;
    if (!championId || count > games || (count === games && id < championId)) {
      championId = id;
      games = count;
    }
  }
  return { championId, games };
}

function listScopedEntries(games: RawMatchGame[], puuid: string, queueId: number): MatchEntry[] {
  const entries: MatchEntry[] = [];
  for (const game of games) {
    const participant = resolveParticipant(game, puuid);
    if (!participant) continue;
    entries.push({
      game,
      participant,
      queueId: readGameQueueId(game),
    });
  }
  const queueScoped = queueId ? entries.filter((entry) => !entry.queueId || entry.queueId === queueId) : entries;
  return queueScoped.length > 0 ? queueScoped : entries;
}

export function buildSeasonChampionStats(
  games: RawMatchGame[],
  puuid: string,
  queueId: number,
  seasonId: number,
): SeasonMainStats {
  const empty: SeasonMainStats = {
    seasonMostPlayedChampionId: 0,
    seasonMostPlayedCount: 0,
    seasonMostPlayedWins: 0,
    seasonMostPlayedLosses: 0,
    seasonMostPlayedWinRate: 0,
  };
  if (!puuid) return empty;

  const scoped = listScopedEntries(games, puuid, queueId);
  const hasSeasonOnGames = scoped.some((entry) => readGameSeasonId(entry.game) > 0);
  const seasonScoped =
    hasSeasonOnGames && seasonId
      ? scoped.filter((entry) => readGameSeasonId(entry.game) === seasonId)
      : scoped;
  const selected = seasonScoped.length > 0 ? seasonScoped : scoped;
  const championStats = new Map<number, { wins: number; losses: number }>();

  for (const entry of selected) {
    const championId = readChampionId(entry.game, entry.participant);
    if (!championId) continue;
    const stat = championStats.get(championId) || { wins: 0, losses: 0 };
    if (readWin(entry.game, entry.participant)) stat.wins += 1;
    else stat.losses += 1;
    championStats.set(championId, stat);
  }

  const { championId, games: gamesPlayed } = pickMostPlayedChampion(championStats);
  if (!championId) return empty;

  const best = championStats.get(championId)!;
  const wins = best.wins;
  const losses = best.losses;
  return {
    seasonMostPlayedChampionId: championId,
    seasonMostPlayedCount: gamesPlayed,
    seasonMostPlayedWins: wins,
    seasonMostPlayedLosses: losses,
    seasonMostPlayedWinRate: gamesPlayed ? Math.round((wins / gamesPlayed) * 100) : 0,
  };
}

async function resolveIdentity(
  player: RevealPlayer | undefined,
  lcu: Pick<Lcu, 'get'>,
): Promise<{ riotId: string; puuid: string }> {
  const direct = formatRiotId(player);
  if (direct && player?.puuid) return { riotId: direct, puuid: player.puuid };

  const resolvedPuuid = resolveChampSelectPuuid(player);
  if (direct && resolvedPuuid) return { riotId: direct, puuid: resolvedPuuid };
  if (direct) return { riotId: direct, puuid: '' };

  if (resolvedPuuid) {
    try {
      const resolved = await lcu.get<SummonerRecord>(SUMMONER_BY_PUUID_ROUTE(resolvedPuuid));
      return {
        riotId: formatRiotId(resolved),
        puuid: resolved?.puuid || resolvedPuuid,
      };
    } catch {
      return { riotId: '', puuid: resolvedPuuid };
    }
  }

  if (!player?.summonerId) return { riotId: '', puuid: '' };
  try {
    const resolved = await lcu.get<SummonerRecord>(SUMMONER_BY_ID_ROUTE(player.summonerId));
    return {
      riotId: formatRiotId(resolved),
      puuid: resolved?.puuid || '',
    };
  } catch {
    return { riotId: '', puuid: '' };
  }
}

async function getSafe<T>(lcu: Pick<Lcu, 'get'>, route: string): Promise<T | null> {
  try {
    return await lcu.get<T>(route);
  } catch {
    return null;
  }
}

function readPickedChampionId(player: RevealPlayer | undefined): number {
  return (
    readNumber(player?.championId) ||
    readNumber(player?.selectedChampionId) ||
    readNumber(player?.championPickIntent)
  );
}

export async function buildTeamRevealSnapshot({
  session,
  lcu,
  fetchImpl = fetch,
  sampleSize = TEAM_REVEAL_SAMPLE_SIZE,
  seasonSampleSize = TEAM_REVEAL_SEASON_SAMPLE_SIZE,
  recentPool = MATCH_POOL_RANKED_BOTH,
  last5Pool = MATCH_POOL_CURRENT_QUEUE,
  fetchConcurrency = TEAM_REVEAL_FETCH_CONCURRENCY,
  now = Date.now(),
  onProgress,
  signal,
}: TeamRevealSnapshotOptions): Promise<TeamRevealRow[]> {
  if (signal?.aborted) return [];
  const team = Array.isArray(session?.myTeam) ? session.myTeam : [];
  const localCellId = Number(session?.localPlayerCellId ?? -1);
  const queueId = readQueueId(session);
  const rankedQueueType = readRankedQueueType(queueId);
  const sample = normalizeSampleSize(sampleSize);
  const concurrency = normalizeFetchConcurrency(fetchConcurrency);
  const recentMode = normalizeMatchPool(recentPool);
  const last5Mode = normalizeMatchPool(last5Pool, MATCH_POOL_CURRENT_QUEUE);
  const historyQueueId =
    recentMode === MATCH_POOL_CURRENT_QUEUE && last5Mode === MATCH_POOL_CURRENT_QUEUE ? queueId : 0;

  const [seasonPayload, sgp] = await Promise.all([
    getSafe<SeasonPayload>(lcu, currentSeasonRoute()),
    createSgpContext(lcu),
  ]);
  const currentSeasonId = readCurrentSeasonId(seasonPayload);
  if (signal?.aborted) return [];

  const shells = await mapPool(team, concurrency, async (player, index) => {
    const cellId = Number(player?.cellId ?? index);
    const identity = await resolveIdentity(player, lcu);
    const puuid = identity.puuid;
    const riotId = identity.riotId;
    let rankedPayload: RankedStatsPayload | null = null;
    if (puuid) {
      try {
        rankedPayload = await lcu.get<RankedStatsPayload | null>(rankedStatsRoute(puuid));
      } catch {
      }
    }
    const ranks = readRankedQueues(rankedPayload);
    await yieldUi();
    return makeRevealRow({
      cellId,
      puuid,
      riotId,
      isLocalPlayer: cellId === localCellId,
      rankedQueueType,
      assignedPosition: readAssignedPosition(player),
      ranks,
      season: readSeasonStats(ranks, rankedQueueType),
      matchesPending: true,
      stats: {
        ...emptyPlayerStats(),
        ...buildPickedChampionStats([], puuid, readPickedChampionId(player), queueId, recentMode),
      },
    });
  });

  shells.sort((a, b) => a.cellId - b.cellId);
  if (signal?.aborted) return [];
  if (typeof onProgress === 'function') onProgress(shells);
  if (signal?.aborted) return [];

  const byCellPlayer = new Map(team.map((player) => [Number(player?.cellId), player]));

  const rows = await mapPool(shells, concurrency, async (shell): Promise<TeamRevealRow> => {
    if (signal?.aborted) return shell;
    await yieldUi();
    if (signal?.aborted) return shell;
    const puuid = shell.puuid;
    let games: RawMatchGame[] = [];
    const rankedForQueue = queueId === 440 ? shell.flexRank : shell.soloRank;
    const historyCount = Math.max(
      sample * (historyQueueId ? 1 : 3),
      seasonHistoryCount(rankedForQueue, seasonSampleSize),
    );
    if (puuid) {
      games = await fetchQueueMatchHistory({
        lcu,
        fetchImpl,
        puuid,
        queueId: historyQueueId,
        count: historyCount,
        sgp,
        signal,
      });
      if (!games.length && historyQueueId === 0 && queueId) {
        games = await fetchQueueMatchHistory({
          lcu,
          fetchImpl,
          puuid,
          queueId,
          count: historyCount,
          sgp,
          signal,
        });
      }
      if (!games.length) {
        try {
          games = readGames(
            await lcu.get<MatchHistoryPayload>(matchHistoryRoute(puuid, Math.min(historyCount, TEAM_REVEAL_NATIVE_HISTORY_MAX))),
            puuid,
          );
        } catch {
        }
      }
    }
    const ranks = { solo: shell.soloRank, flex: shell.flexRank };
    const player = byCellPlayer.get(Number(shell.cellId));
    const pickedChampionId = readPickedChampionId(player);
    const stats = puuid
      ? buildPlayerStats(games, puuid, queueId, now, {
          recentPool: recentMode,
          last5Pool: last5Mode,
          sampleSize: sample,
          pickedChampionId,
        })
      : emptyPlayerStats();
    const seasonMain = puuid
      ? buildSeasonChampionStats(games, puuid, queueId, currentSeasonId)
      : emptySeasonMain();
    await yieldUi();
    return {
      ...makeRevealRow({
        cellId: shell.cellId,
        puuid,
        riotId: shell.riotId,
        isLocalPlayer: shell.isLocalPlayer,
        rankedQueueType,
        assignedPosition: shell.assignedPosition,
        ranks,
        stats,
        seasonMain,
        season: readSeasonStats(ranks, rankedQueueType),
        matchesPending: false,
      }),
      historyGames: games,
    };
  });

  if (signal?.aborted) return [];
  return rows;
}

export function refreshPickedChampionOnRows<R extends RefreshPickedRow>(
  rows: R[] | null | undefined,
  session: RevealSession | null | undefined,
  recentPool: string = MATCH_POOL_RANKED_BOTH,
): { rows: R[]; changed: boolean } {
  if (!Array.isArray(rows) || !rows.length) return { rows: rows || [], changed: false };
  const queueId = readQueueId(session);
  const recentMode = normalizeMatchPool(recentPool);
  const team = Array.isArray(session?.myTeam) ? session.myTeam : [];
  const byCell = new Map(team.map((player) => [Number(player?.cellId), player]));
  let changed = false;
  const next = rows.map((row): R => {
    const player = byCell.get(Number(row.cellId));
    const pickedChampionId = readPickedChampionId(player);
    if (pickedChampionId === Number(row.pickedChampionId || 0)) return row;
    changed = true;
    const picked = buildPickedChampionStats(
      row.historyGames || [],
      row.puuid,
      pickedChampionId,
      queueId,
      recentMode,
    );
    return { ...row, ...picked };
  });
  return { rows: next, changed };
}
