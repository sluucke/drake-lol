import { GAMEFLOW_PHASE_ROUTE } from '../features/dodge';
import { readGameflowPhase } from '../features/inGameIdle';
import {
  formatWl,
  readAssignedPosition,
  readLobbyKey,
  remapSnapshotToSession,
  refreshPickedChampionOnRows,
} from '../features/teamRevealStats';
import type { RevealSession, TeamRevealRow } from '../features/teamRevealStats';
import type { DiagLog } from '../features/diagnostics';
import { readMapSide } from '../features/mapSide';
import { muteTeammates } from '../features/muteAll';
import { sendChampSelectMessage } from '../features/champSelectChat';
import type { Lcu } from '../lcu';
import type { SubscribeFn, Unsubscribe } from '../subscribe';
import type { ScoutGame, ScoutRow } from '../app/store/types';
import type {
  MuteStatus,
  TeamRevealState,
  TeamRevealStatusPhase,
  TeamRevealTab,
} from '../app/store/teamRevealSlice';

export type RevealDataset = Record<string, string | undefined>;

export interface RevealTextNode {
  textContent: string | null;
}

export interface RevealSpan extends RevealTextNode {
  className: string;
  style: { cssText: string };
}

export interface RevealDumpNode {
  tagName?: string;
  className?: unknown;
  attributes?: ArrayLike<{ name: string }>;
  children?: ArrayLike<RevealDumpNode>;
  childNodes?: ArrayLike<RevealClientNode>;
  textContent?: string | null;
}

export interface RevealClientNode extends RevealTextNode {
  nodeType: number;
}

export interface RevealParent extends RevealDumpNode {
  style?: { overflow: string; maxHeight: string; height: string } | null;
  parentElement?: RevealParent | null;
}

export interface RevealLabel extends RevealDumpNode {
  dataset: RevealDataset;
  textContent?: string | null;
  innerHTML?: string;
  style?: { cssText: string } | null;
  parentElement?: RevealParent | null;
  isConnected?: boolean;
  querySelector?(selectors: string): RevealLabel | null;
  getAttribute?(name: string): string | null;
  setAttribute?(name: string, value: string): void;
  removeAttribute?(name: string): void;
  compareDocumentPosition?(other: RevealLabel): number;
  append?(...nodes: (RevealTextNode | string)[]): void;
}

export interface RevealDoc {
  querySelectorAll(selectors: string): Iterable<RevealLabel>;
  createElement?(tagName: 'span'): RevealSpan;
}

export type RevealSnapshotRow = TeamRevealRow & {
  summonerId?: number;
  obfuscatedPuuid?: string;
};

export type RevealViewRow = Omit<Partial<RevealSnapshotRow>, 'historyGames' | 'recentGames'> &
  ScoutRow & {
    pickedChampionName: string;
    seasonMostPlayedChampionName: string;
    recentGames: ScoutGame[];
  };

export interface RevealLoadHooks {
  signal?: AbortSignal;
  onProgress(rows: RevealSnapshotRow[]): void;
}

export interface RevealTiming {
  durationMs: number;
  teamSize: number;
}

export interface RevealBuildPanel {
  getStateSig?(): string;
  onUpdate?(listener: () => void): unknown;
  loadBuild?(): Promise<unknown>;
}

export type ChampNameLookup = (id: number) => string | null | undefined;

export interface TeamRevealDomOptions {
  doc: RevealDoc;
  subscribe: SubscribeFn;
  loadSnapshot: (
    session: RevealSession,
    hooks: RevealLoadHooks,
  ) => Promise<RevealSnapshotRow[] | null | undefined>;
  lcu?: Pick<Lcu, 'get' | 'post'> | null;
  buildPanel?: RevealBuildPanel | null;
  muteTeammatesImpl?: typeof muteTeammates;
  sendChampSelectMessageImpl?: typeof sendChampSelectMessage;
  getChampName?: ChampNameLookup;
  getRecentPool?: () => string;
  getShowMapSide?: () => boolean;
  getAutoMute?: () => boolean;
  getAutoMessage?: () => string | null | undefined;
  onRevealTiming?: ((timing: RevealTiming) => void) | null;
  publishView?: (view: TeamRevealState) => void;
  diag?: DiagLog | null;
}

export interface TeamRevealDom {
  setEnabled(next: boolean): void;
  handleSession(session: unknown): Promise<void>;
  toggleCards(tab?: TeamRevealTab | null): void;
  closeCards(): void;
  openCards(tab?: TeamRevealTab | null): void;
  isOpen(): boolean;
  getActiveTab(): TeamRevealTab;
  setActiveTab(tab: TeamRevealTab | null | undefined): void;
  muteAll(): Promise<void>;
  teardown(): void;
}

interface TeamIdentity {
  cellId: number;
  summonerId: number;
  puuid: string;
  obf: string;
}

type BindHow = 'cell' | 'name' | 'order';

interface Binding {
  row: RevealSnapshotRow;
  label: RevealLabel;
  how: BindHow;
}

type WlSource = Partial<Pick<RevealSnapshotRow, 'wins' | 'losses' | 'winRate' | 'matchesUsed' | 'riotId'>>;

const ORIGINAL_NAME_KEY = 'drakeTeamRevealOriginal';
const APPLIED_KEY = 'drakeTeamRevealApplied';
const ORIGINAL_STYLE_KEY = 'drakeTeamRevealOriginalStyle';
const ORIGINAL_TITLE_KEY = 'drakeTeamRevealOriginalTitle';
const ROOT_KEY = 'drakeRevealRoot';
const LOBBY_KEY = 'drakeLobby';
const LABEL_SIG_KEY = 'drakeRevealSig';
const LABEL_SELECTORS = [
  '[data-testid="summoner-name"]',
  '[data-testid*="summoner-name"]',
  '.summoner-name',
  '[class*="summoner-name"]',
];
const NOT_ALLY_CLASS = /enemy|their-team|bench/;
const NOT_ALLY_DEPTH = 4;
const DUMP_DEPTH = 4;
const DUMP_ANCESTOR_LIMIT = 8;

export const STATUS_READY_MS = 8000;

function toLabelNode(row: RevealLabel | null | undefined): RevealLabel | null {
  if (!row?.querySelector) return null;
  return (
    row.querySelector('[data-drake-summoner-name]') ||
    row.querySelector('.summoner-name') ||
    row.querySelector('[data-testid="summoner-name"]') ||
    row.querySelector('[data-testid*="summoner-name"]') ||
    row.querySelector('[class*="summoner-name"]') ||
    row.querySelector('[class*="summonerName"]')
  );
}

function readCellId(row: RevealLabel | null | undefined): number {
  return Number(row?.dataset?.cellId ?? row?.getAttribute?.('data-cell-id') ?? -1);
}

function readRowWl(row: WlSource) {
  return {
    wins: row.wins,
    losses: row.losses,
    winRate: row.winRate,
  };
}

function hasMatchWl(row: WlSource | null | undefined): boolean {
  return Number(row?.matchesUsed) > 0 || Number(row?.wins) + Number(row?.losses) > 0;
}

function isLiveRevealSession(session: unknown): session is RevealSession {
  const live = session as RevealSession | null | undefined;
  return Boolean(live && Array.isArray(live.myTeam) && live.myTeam.length);
}

function formatRowName(snapshot: WlSource): string {
  if (!hasMatchWl(snapshot)) return snapshot.riotId || '';
  const wl = readRowWl(snapshot);
  return `${snapshot.riotId} (${formatWl(wl.wins, wl.losses, wl.winRate)})`;
}

function inDocumentOrder(nodes: RevealLabel[]): RevealLabel[] {
  if (!nodes.every((node) => typeof node.compareDocumentPosition === 'function')) return nodes;
  return [...nodes].sort((a, b) => {
    if (a === b) return 0;
    const position = a.compareDocumentPosition?.(b) ?? 0;
    if (position & 4) return -1;
    if (position & 2) return 1;
    return 0;
  });
}

function readLabelNodes(doc: RevealDoc): RevealLabel[] {
  const seen = new Set<RevealLabel>();
  const out: RevealLabel[] = [];
  for (const selector of LABEL_SELECTORS) {
    for (const node of doc.querySelectorAll(selector)) {
      if (seen.has(node)) continue;
      seen.add(node);
      out.push(node);
    }
  }
  return inDocumentOrder(out);
}

function sitsOutsideAllyList(label: RevealLabel): boolean {
  let node = label.parentElement ?? null;
  for (let depth = 0; node && depth < NOT_ALLY_DEPTH; depth += 1) {
    if (typeof node.className === 'string' && NOT_ALLY_CLASS.test(node.className)) return true;
    node = node.parentElement ?? null;
  }
  return false;
}

function readAllyLabels(doc: RevealDoc, minCount: number): RevealLabel[] {
  const all = readLabelNodes(doc);
  const allies = all.filter((node) => !sitsOutsideAllyList(node));
  return allies.length < minCount ? all : allies;
}

function isRealName(text: string, riotId: string | undefined): boolean {
  const lower = text.trim().toLowerCase();
  const id = String(riotId || '').trim().toLowerCase();
  const nameOnly = id.split('#')[0] || '';
  return lower === id || lower === nameOnly || (nameOnly !== '' && lower.startsWith(`${nameOnly} (`));
}

function isApplied(label: RevealLabel | null | undefined): boolean {
  return Boolean(label?.dataset?.[APPLIED_KEY] || label?.dataset?.[LOBBY_KEY]);
}

function stillShowsOurReveal(label: RevealLabel | null | undefined): boolean {
  if (!label?.dataset?.[APPLIED_KEY] && !label?.dataset?.[LABEL_SIG_KEY]) return false;
  if (label?.querySelector?.('.drake-reveal-name')) return true;
  const sig = String(label?.dataset?.[LABEL_SIG_KEY] || '');
  const riotId = sig.split('|')[0] || '';
  if (!riotId) return false;
  const text = String(label?.textContent || '').trim();
  return text === riotId || text.startsWith(`${riotId} `) || text.startsWith(`${riotId}(`);
}

const clientNodes = new WeakMap<RevealLabel, RevealClientNode[]>();

function readOriginalName(label: RevealLabel): string {
  const nodes = clientNodes.get(label);
  if (nodes) return nodes.map((node) => node.textContent || '').join('').trim();
  return String(label.dataset?.[ORIGINAL_NAME_KEY] || '').trim();
}

function readShownName(label: RevealLabel): string {
  if (stillShowsOurReveal(label)) return readOriginalName(label);
  return String(label.textContent || '').trim();
}

function findLabelsByCurrentNames(
  pool: RevealLabel[],
  rows: RevealSnapshotRow[],
): { row: RevealSnapshotRow; label: RevealLabel }[] {
  const candidates = pool.filter((node) => {
    const text = readShownName(node);
    return Boolean(text) && text.length <= 48;
  });
  const matched: { row: RevealSnapshotRow; label: RevealLabel }[] = [];
  const used = new Set<RevealLabel>();
  for (const row of rows) {
    const riotId = String(row?.riotId || '').trim().toLowerCase();
    const nameOnly = riotId.split('#')[0] || '';
    if (!riotId && !nameOnly) continue;
    const node = candidates.find((entry) => {
      if (used.has(entry)) return false;
      const text = readShownName(entry).toLowerCase();
      return text === riotId || text === nameOnly;
    });
    if (!node) continue;
    used.add(node);
    matched.push({ row, label: node });
  }
  return matched;
}

function recordOriginals(label: RevealLabel, clientRewrote: boolean): void {
  const data = label.dataset;
  if (clientRewrote || data[ORIGINAL_NAME_KEY] === undefined) {
    data[ORIGINAL_NAME_KEY] = label.textContent || '';
    if (label.childNodes && label.childNodes.length > 0) clientNodes.set(label, Array.from(label.childNodes));
    else clientNodes.delete(label);
  }
  if (data[ORIGINAL_STYLE_KEY] === undefined) {
    data[ORIGINAL_STYLE_KEY] = label.style?.cssText || '';
    const title = label.getAttribute?.('title');
    if (typeof title === 'string') data[ORIGINAL_TITLE_KEY] = title;
  }
}

function makeSpan(doc: RevealDoc, className: string, text: string, cssText: string): RevealSpan | null {
  const span = doc.createElement?.('span');
  if (!span) return null;
  span.className = className;
  span.textContent = text;
  span.style.cssText = cssText;
  return span;
}

function applyLabel(doc: RevealDoc, label: RevealLabel, info: RevealSnapshotRow, lobbyKey: string): void {
  if (!label.dataset) label.dataset = {};
  const wl = readRowWl(info);
  const showWl = hasMatchWl(info);
  const showing = stillShowsOurReveal(label);
  const liveMasked = showing ? readOriginalName(label) : String(label.textContent || '').trim();
  const sig = `${info.riotId}|${showWl ? `${wl.wins}|${wl.losses}|${wl.winRate}` : 'pending'}|${liveMasked}`;
  if (showing && label.dataset[LABEL_SIG_KEY] === sig && label.dataset[LOBBY_KEY] === lobbyKey) return;
  recordOriginals(label, Boolean(label.dataset[APPLIED_KEY]) && !showing);
  label.setAttribute?.('data-drake-reveal-root', '1');
  label.dataset[ROOT_KEY] = '1';
  label.dataset[LOBBY_KEY] = lobbyKey;
  const masked = readOriginalName(label);
  const showMasked = Boolean(masked) && !isRealName(masked, info.riotId);
  if (showMasked) {
    label.setAttribute?.('title', masked);
  } else {
    const title = label.dataset[ORIGINAL_TITLE_KEY];
    if (typeof title === 'string') label.setAttribute?.('title', title);
    else label.removeAttribute?.('title');
  }
  const name = makeSpan(doc, 'drake-reveal-name', info.riotId, '');
  if (name && label.append) {
    const parts: RevealSpan[] = [name];
    const statsParts: string[] = [];
    if (showWl) statsParts.push(formatWl(wl.wins, wl.losses, wl.winRate));
    if (showMasked) statsParts.push(masked);
    if (statsParts.length) {
      const stats = makeSpan(doc, 'drake-reveal-stats', statsParts.join(' · '), 'font-size:0.85em;opacity:0.8;');
      if (stats) parts.push(stats);
    }
    label.textContent = '';
    label.append(...parts);
    if (label.style) {
      label.style.cssText = `${label.dataset[ORIGINAL_STYLE_KEY]};display:flex;flex-direction:column;justify-content:flex-start;align-items:flex-start;white-space:normal;overflow:visible;text-overflow:clip;line-height:1.1;max-height:none;height:auto;`;
    }
    const parent = label.parentElement;
    if (parent?.style) {
      parent.style.overflow = 'visible';
      parent.style.maxHeight = 'none';
      parent.style.height = 'auto';
    }
  } else {
    label.textContent = formatRowName(info);
  }
  label.dataset[APPLIED_KEY] = '1';
  label.dataset[LABEL_SIG_KEY] = sig;
}

function restoreLabel(label: RevealLabel): void {
  if (stillShowsOurReveal(label)) {
    const nodes = clientNodes.get(label);
    if (nodes && label.append) {
      label.textContent = '';
      label.append(...nodes);
    } else {
      label.textContent = label.dataset[ORIGINAL_NAME_KEY] ?? '';
    }
    if (label.style) {
      label.style.cssText = label.dataset[ORIGINAL_STYLE_KEY] || '';
    }
  }
  const title = label.dataset[ORIGINAL_TITLE_KEY];
  if (typeof title === 'string') label.setAttribute?.('title', title);
  else if (label.dataset[ORIGINAL_STYLE_KEY] !== undefined) label.removeAttribute?.('title');
  delete label.dataset[ORIGINAL_NAME_KEY];
  clientNodes.delete(label);
  delete label.dataset[ORIGINAL_STYLE_KEY];
  delete label.dataset[ORIGINAL_TITLE_KEY];
  delete label.dataset[ROOT_KEY];
  delete label.dataset[LOBBY_KEY];
  label.removeAttribute?.('data-drake-reveal-root');
  delete label.dataset[APPLIED_KEY];
  delete label.dataset[LABEL_SIG_KEY];
}

function ancestorsOf(label: RevealLabel): RevealParent[] {
  const out: RevealParent[] = [];
  let node = label.parentElement ?? null;
  while (node && out.length < DUMP_ANCESTOR_LIMIT) {
    out.push(node);
    node = node.parentElement ?? null;
  }
  return out;
}

function findAllyListRoot(labels: RevealLabel[]): RevealDumpNode | null {
  if (!labels.length) return null;
  const chains = labels.map(ancestorsOf);
  return chains[0].find((node) => chains.every((chain) => chain.includes(node))) ?? null;
}

function ownTextLength(node: RevealDumpNode): number {
  const nodes = node.childNodes;
  if (!nodes) return node.children?.length ? 0 : String(node.textContent || '').length;
  let length = 0;
  for (let index = 0; index < nodes.length; index += 1) {
    if (nodes[index].nodeType === 3) length += String(nodes[index].textContent || '').length;
  }
  return length;
}

function sanitizeNode(node: RevealDumpNode, depth: number): Record<string, unknown> {
  const data: string[] = [];
  const attributes = node.attributes;
  if (attributes) {
    for (let index = 0; index < attributes.length; index += 1) {
      const name = String(attributes[index].name || '');
      if (name.startsWith('data-')) data.push(name);
    }
  }
  const kids = node.children;
  const children: Record<string, unknown>[] = [];
  if (kids && depth < DUMP_DEPTH) {
    for (let index = 0; index < kids.length; index += 1) children.push(sanitizeNode(kids[index], depth + 1));
  }
  return {
    tag: String(node.tagName || '').toLowerCase(),
    cls: typeof node.className === 'string' ? node.className : '',
    data,
    text: ownTextLength(node),
    children: kids && depth >= DUMP_DEPTH ? kids.length : children,
  };
}

export function withChampionNames(
  row: Partial<RevealSnapshotRow> | null | undefined,
  getChampName: ChampNameLookup,
): RevealViewRow {
  const { historyGames, ...rest }: Partial<RevealSnapshotRow> = row || {};
  const name = (id: number | undefined) => (id ? getChampName(Number(id)) || '' : '');
  return {
    ...rest,
    pickedChampionName: name(rest.pickedChampionId),
    seasonMostPlayedChampionName: name(rest.seasonMostPlayedChampionId),
    recentGames: (rest.recentGames || []).map((game) => ({ ...game, championName: name(game.championId) })),
  };
}

export function makeTeamRevealDom({
  doc,
  subscribe,
  loadSnapshot,
  lcu,
  buildPanel,
  muteTeammatesImpl = muteTeammates,
  sendChampSelectMessageImpl = sendChampSelectMessage,
  getChampName = () => '',
  getRecentPool = () => 'ranked_both',
  getShowMapSide = () => true,
  getAutoMute = () => false,
  getAutoMessage = () => '',
  onRevealTiming,
  publishView = () => {},
  diag = null,
}: TeamRevealDomOptions): TeamRevealDom {
  let enabled = false;
  let stopSession: Unsubscribe | null = null;
  let snapshot: RevealSnapshotRow[] = [];
  let currentSession: RevealSession | null = null;
  let open = false;
  let activeTab: TeamRevealTab = 'scouting';
  let boundLabels = new Map<number, RevealLabel>();
  let lastSessionSig = '';
  let lastLobbyKey = '';
  let lastTeam: TeamIdentity[] = [];
  let statusPhase: TeamRevealStatusPhase = 'hidden';
  let lastPhase = '';
  let revealLobby = '';
  let localLobbySeq = 0;
  let dumpedLobby = '';
  let loadGen = 0;
  let loadAbort: AbortController | null = null;
  let stopPhase: Unsubscribe | null = null;
  let muteStatus: MuteStatus = 'idle';
  let autoMutedLobbyKey = '';
  let lastAutoMessageLobbyKey = '';
  let statusSeq = 0;

  function publish() {
    const sideInfo = getShowMapSide() ? readMapSide(currentSession) : null;
    publishView({
      enabled,
      open,
      activeTab,
      statusPhase,
      statusSeq,
      muteStatus,
      side: sideInfo?.label ? { side: sideInfo.side, color: sideInfo.color } : null,
      rows: snapshot.map((row) => ({
        ...withChampionNames(row, getChampName),
        maskedName: readMaskedName(row),
      })),
      buildSig: buildPanel?.getStateSig ? buildPanel.getStateSig() : '',
    });
  }

  function readMaskedName(row: RevealSnapshotRow): string {
    const label = boundLabels.get(Number(row.cellId));
    const masked = label ? readOriginalName(label) : '';
    return isRealName(masked, row.riotId) ? '' : masked;
  }

  function stopRevealLoad() {
    loadGen += 1;
    if (loadAbort) {
      loadAbort.abort();
      loadAbort = null;
    }
  }

  function clearReveal() {
    stopRevealLoad();
    restoreRows();
    revealLobby = '';
    snapshot = [];
    currentSession = null;
    lastSessionSig = '';
    lastLobbyKey = '';
    lastTeam = [];
    muteStatus = 'idle';
    autoMutedLobbyKey = '';
    lastAutoMessageLobbyKey = '';
    open = false;
    renderVisibility();
    setStatus('hidden');
  }

  function handlePhase(payload: unknown) {
    if (!enabled) return;
    const phase = readGameflowPhase(payload);
    if (!phase) return;
    const previous = lastPhase;
    lastPhase = phase;
    if (phase !== 'ChampSelect') {
      clearReveal();
      return;
    }
    if (previous && previous !== 'ChampSelect') {
      restoreRows();
    } else {
      scrubStaleLabels();
    }
  }

  function needsReapply() {
    if (!snapshot.length) return false;
    const bindable = snapshot.filter((row) => row?.riotId).length;
    if (boundLabels.size < bindable) return true;
    for (const label of boundLabels.values()) {
      if (label.isConnected === false || !stillShowsOurReveal(label)) return true;
    }
    for (const label of doc.querySelectorAll('[data-drake-lobby]')) {
      if (label.dataset?.[LOBBY_KEY] !== revealLobby) return true;
    }
    return false;
  }

  function applyPickRefresh(session: RevealSession) {
    if (!snapshot.length) return false;
    const { rows, changed } = refreshPickedChampionOnRows(snapshot, session, getRecentPool());
    if (!changed) return false;
    snapshot = rows;
    if (open) renderVisibility();
    return true;
  }

  function mergeRowsByCell(session: RevealSession) {
    if (!snapshot.length) return false;
    const team = Array.isArray(session?.myTeam) ? session.myTeam : [];
    const localCellId = Number(session?.localPlayerCellId ?? -1);
    const byCell = new Map(
      team.map((player) => [
        Number(player?.cellId),
        {
          assignedPosition: readAssignedPosition(player),
          puuid: String(player?.puuid || '').trim(),
          summonerId: Number(player?.summonerId) || 0,
          obfuscatedPuuid: String(player?.obfuscatedPuuid || '').trim(),
        },
      ]),
    );
    snapshot = snapshot.map((row) => {
      const cellId = Number(row.cellId);
      const next = byCell.get(cellId);
      if (!next) return row;
      const assignedPosition = next.assignedPosition || row.assignedPosition || '';
      const isLocalPlayer = cellId === localCellId;
      const puuid = next.puuid || row.puuid || '';
      const summonerId = next.summonerId || row.summonerId || 0;
      const obfuscatedPuuid = next.obfuscatedPuuid || row.obfuscatedPuuid || '';
      if (
        assignedPosition === (row.assignedPosition || '') &&
        Boolean(row.isLocalPlayer) === isLocalPlayer &&
        puuid === (row.puuid || '') &&
        summonerId === (row.summonerId || 0) &&
        obfuscatedPuuid === (row.obfuscatedPuuid || '')
      ) {
        return row;
      }
      return {
        ...row,
        assignedPosition,
        isLocalPlayer,
        puuid,
        summonerId,
        obfuscatedPuuid,
      };
    });
    return true;
  }

  function applyRemappedSnapshot(session: RevealSession) {
    if (!snapshot.length) return false;
    const { rows, changed, ok } = remapSnapshotToSession(snapshot, session);
    if (!ok) return false;
    if (!changed) return true;
    snapshot = rows;
    restoreRows();
    applyRows(snapshot);
    if (open) renderVisibility();
    return true;
  }

  function teamFingerprint(session: RevealSession): TeamIdentity[] {
    const team = Array.isArray(session?.myTeam) ? session.myTeam : [];
    return team
      .map((player) => ({
        cellId: Number(player?.cellId),
        summonerId: Number(player?.summonerId) || 0,
        puuid: String(player?.puuid || ''),
        obf: String(player?.obfuscatedPuuid || ''),
      }))
      .sort((a, b) => a.cellId - b.cellId);
  }

  function hasIdentity(entry: TeamIdentity | undefined): boolean {
    return Boolean(entry && (entry.puuid || entry.summonerId || entry.obf));
  }

  function rememberTeam(next: TeamIdentity[]): TeamIdentity[] {
    const known = new Map(lastTeam.map((entry) => [entry.cellId, entry]));
    return next.map((entry) => {
      if (hasIdentity(entry)) return entry;
      const prev = known.get(entry.cellId);
      return prev && hasIdentity(prev) ? prev : entry;
    });
  }

  function sameTeamIdentity(prev: TeamIdentity[], next: TeamIdentity[]): boolean {
    if (!prev.length || prev.length !== next.length) return false;
    return prev.every((left, index) => {
      const right = next[index];
      if (left.cellId !== right.cellId) return false;
      if (left.puuid && right.puuid && left.puuid !== right.puuid) return false;
      if (left.summonerId && right.summonerId && left.summonerId !== right.summonerId) return false;
      if (left.obf && right.obf && left.obf !== right.obf) return false;

      const shared =
        (left.puuid && right.puuid) ||
        (left.summonerId && right.summonerId) ||
        (left.obf && right.obf);
      if (shared) return true;

      return !(hasIdentity(left) && hasIdentity(right));
    });
  }

  function sessionSignature(session: RevealSession): string {
    return JSON.stringify(teamFingerprint(session));
  }

  async function handleMuteAll() {
    if (muteStatus === 'muting' || !currentSession || !lcu) return;
    muteStatus = 'muting';
    renderVisibility();
    try {
      const res = await muteTeammatesImpl(lcu, currentSession);
      muteStatus = res?.success ? 'muted' : 'failed';
    } catch {
      muteStatus = 'failed';
    }
    if (open) renderVisibility();
  }

  if (buildPanel?.onUpdate) {
    buildPanel.onUpdate(() => {
      if (open && activeTab === 'build') {
        renderVisibility();
      }
    });
  }

  function setStatus(phase: TeamRevealStatusPhase) {
    statusPhase = phase;
    statusSeq += 1;
    publish();
  }

  function renderVisibility() {
    publish();
  }

  function collectMarkedLabels(): RevealLabel[] {
    const seen = new Set<RevealLabel>();
    const out: RevealLabel[] = [];
    const add = (label: RevealLabel | null | undefined) => {
      if (!label || seen.has(label)) return;
      seen.add(label);
      if (label.dataset?.[ORIGINAL_NAME_KEY] !== undefined || isApplied(label)) out.push(label);
    };
    for (const label of doc.querySelectorAll('[data-drake-lobby]')) add(label);
    for (const label of doc.querySelectorAll('[data-drake-reveal-root]')) add(label);
    for (const row of doc.querySelectorAll('[data-cell-id]')) add(toLabelNode(row));
    for (const label of readLabelNodes(doc)) add(label);
    return out;
  }

  function restoreRows() {
    for (const label of collectMarkedLabels()) restoreLabel(label);
    boundLabels = new Map();
  }

  function scrubStaleLabels(): number {
    let stale = 0;
    for (const label of collectMarkedLabels()) {
      if (revealLobby && label.dataset?.[LOBBY_KEY] === revealLobby) continue;
      restoreLabel(label);
      stale += 1;
      for (const [cellId, bound] of boundLabels) {
        if (bound === label) boundLabels.delete(cellId);
      }
    }
    return stale;
  }

  function bindRows(rows: RevealSnapshotRow[], allyLabels: RevealLabel[]): { bindings: Binding[]; cellRows: number } {
    const byCell = new Map(rows.map((row) => [Number(row.cellId), row]));
    const bindings: Binding[] = [];
    const usedRows = new Set<RevealSnapshotRow>();
    const usedLabels = new Set<RevealLabel>();
    const bind = (row: RevealSnapshotRow, label: RevealLabel, how: BindHow) => {
      bindings.push({ row, label, how });
      usedRows.add(row);
      usedLabels.add(label);
    };

    let cellRows = 0;
    for (const cellRow of doc.querySelectorAll('[data-cell-id]')) {
      cellRows += 1;
      const label = toLabelNode(cellRow);
      if (!label || usedLabels.has(label)) continue;
      if (!label.dataset) label.dataset = {};
      const info = byCell.get(readCellId(cellRow));
      if (!info?.riotId || usedRows.has(info)) continue;
      bind(info, label, 'cell');
    }

    const free = () => allyLabels.filter((label) => !usedLabels.has(label));
    const remaining = rows.filter((row) => !usedRows.has(row) && row?.riotId);
    for (const { row, label } of findLabelsByCurrentNames(free(), remaining)) bind(row, label, 'name');

    const unmatched = remaining.filter((row) => !usedRows.has(row));
    const labels = free();
    const count = Math.min(unmatched.length, labels.length);
    for (let index = 0; index < count; index += 1) bind(unmatched[index], labels[index], 'order');

    return { bindings, cellRows };
  }

  function dumpAllyList(allyLabels: RevealLabel[]) {
    if (!diag || !revealLobby || dumpedLobby === revealLobby || !allyLabels.length) return;
    dumpedLobby = revealLobby;
    const root = findAllyListRoot(allyLabels);
    diag.log('reveal-dom', {
      lobbyKey: revealLobby,
      labelCount: allyLabels.length,
      root: root ? sanitizeNode(root, 0) : null,
      labels: allyLabels.map((label) => sanitizeNode(label, DUMP_DEPTH - 1)),
    });
  }

  function applyRows(rows: RevealSnapshotRow[]) {
    if (!revealLobby) revealLobby = `local:${(localLobbySeq += 1)}`;
    const stale = scrubStaleLabels();
    const allyLabels = readAllyLabels(doc, rows.filter((row) => row?.riotId).length);
    const { bindings, cellRows } = bindRows(rows, allyLabels);

    const next = new Map<number, RevealLabel>();
    const bound = new Set<RevealLabel>();
    for (const { row, label } of bindings) {
      applyLabel(doc, label, row, revealLobby);
      next.set(Number(row.cellId), label);
      bound.add(label);
    }
    for (const label of collectMarkedLabels()) {
      if (!bound.has(label)) restoreLabel(label);
    }
    boundLabels = next;

    if (diag) {
      diag.log('reveal', {
        lobbyKey: revealLobby,
        cells: rows.map((row) => Number(row.cellId)),
        bound: bindings.map(({ row, label, how }) => ({
          cellId: Number(row.cellId),
          how,
          docIndex: allyLabels.indexOf(label),
        })),
        dataCellIdRows: cellRows,
        stale,
      });
      dumpAllyList(allyLabels);
    }
  }

  async function handleSession(session: unknown): Promise<void> {
    if (!enabled) return;
    if (!isLiveRevealSession(session)) {
      clearReveal();
      return;
    }

    currentSession = session;

    const lobbyKey = readLobbyKey(session);
    const team = teamFingerprint(session);
    const newLobby = Boolean(lobbyKey && lastLobbyKey && lobbyKey !== lastLobbyKey);
    if (newLobby) {
      clearReveal();
      currentSession = session;
    }
    if (!revealLobby) revealLobby = lobbyKey || `local:${(localLobbySeq += 1)}`;

    const currentLobbyId = lobbyKey || sessionSignature(session);
    if (getAutoMute() && lcu && currentLobbyId && autoMutedLobbyKey !== currentLobbyId) {
      autoMutedLobbyKey = currentLobbyId;
      void muteTeammatesImpl(lcu, session)
        .then((res) => {
          if (res?.success) {
            muteStatus = 'muted';
            if (open) renderVisibility();
          }
        })
        .catch(() => {});
    }

    const autoMessage = typeof getAutoMessage === 'function' ? String(getAutoMessage() || '').trim() : '';
    if (autoMessage && lcu && currentLobbyId && lastAutoMessageLobbyKey !== currentLobbyId) {
      lastAutoMessageLobbyKey = currentLobbyId;
      void sendChampSelectMessageImpl(lcu, session, autoMessage).catch(() => {});
    }

    if (snapshot.length && lastTeam.length && sameTeamIdentity(lastTeam, team)) {
      mergeRowsByCell(session);
      applyPickRefresh(session);
      if (needsReapply()) applyRows(snapshot);
      if (open) renderVisibility();
      if (lobbyKey) lastLobbyKey = lobbyKey;
      lastTeam = rememberTeam(team);
      lastSessionSig = sessionSignature(session);
      return;
    } else if (snapshot.length && applyRemappedSnapshot(session)) {
      applyPickRefresh(session);
      if (needsReapply()) applyRows(snapshot);
      if (open) renderVisibility();
      if (lobbyKey) lastLobbyKey = lobbyKey;
      lastTeam = rememberTeam(team);
      lastSessionSig = sessionSignature(session);
      return;
    }

    if (lobbyKey) lastLobbyKey = lobbyKey;
    lastTeam = rememberTeam(team);

    const sig = sessionSignature(session);
    if (sig && sig === lastSessionSig) {
      mergeRowsByCell(session);
      if (snapshot.length && needsReapply()) applyRows(snapshot);
      if (open) renderVisibility();
      return;
    }

    stopRevealLoad();
    lastSessionSig = sig;
    const gen = loadGen;
    loadAbort = typeof AbortController === 'function' ? new AbortController() : null;
    const startedAt = Date.now();
    try {
      setStatus('loading');
      const next = await loadSnapshot(session, {
        signal: loadAbort?.signal,
        onProgress(rows: RevealSnapshotRow[]) {
          if (gen !== loadGen) return;
          snapshot = Array.isArray(rows) ? rows : [];
          mergeRowsByCell(session);
          applyRows(snapshot);
          if (open) renderVisibility();
        },
      });
      if (gen !== loadGen) return;
      snapshot = Array.isArray(next) ? next : [];
      mergeRowsByCell(session);
      applyPickRefresh(session);
      if (snapshot.length) applyRows(snapshot);
      setStatus(snapshot.length ? 'ready' : 'hidden');
      if (open) renderVisibility();
      if (typeof onRevealTiming === 'function' && snapshot.length) {
        onRevealTiming({
          durationMs: Date.now() - startedAt,
          teamSize: snapshot.length,
        });
      }
    } catch {
      if (gen !== loadGen) return;
      setStatus(snapshot.length ? 'ready' : 'hidden');
    }
  }

  function setEnabled(next: boolean) {
    if (next === enabled) return;
    enabled = next;
    if (enabled) {
      if (!stopPhase) {
        stopPhase = subscribe(GAMEFLOW_PHASE_ROUTE, (phase) => {
          handlePhase(phase);
        });
      }
      return;
    }
    if (stopSession) {
      stopSession();
      stopSession = null;
    }
    if (stopPhase) {
      stopPhase();
      stopPhase = null;
    }
    lastPhase = '';
    clearReveal();
  }

  function setActiveTab(tab: TeamRevealTab | null | undefined) {
    activeTab = tab || 'scouting';
    if (activeTab === 'build' && buildPanel?.loadBuild) {
      void buildPanel.loadBuild();
    }
    renderVisibility();
  }

  function openCards(tab?: TeamRevealTab | null) {
    if (!enabled) return;
    if (tab) activeTab = tab;
    open = true;
    if (activeTab === 'build' && buildPanel?.loadBuild) {
      void buildPanel.loadBuild();
    }
    if (snapshot.length && needsReapply()) applyRows(snapshot);
    renderVisibility();
    if (statusPhase !== 'loading' && snapshot.length) setStatus('ready');
  }

  function closeCards() {
    open = false;
    renderVisibility();
    setStatus(statusPhase === 'loading' ? 'loading' : snapshot.length ? 'ready' : 'hidden');
  }

  function toggleCards(tab?: TeamRevealTab | null) {
    if (!enabled) return;
    if (open) {
      if (tab && tab !== activeTab) {
        setActiveTab(tab);
        return;
      }
      closeCards();
      return;
    }
    openCards(tab || activeTab || 'scouting');
  }

  function teardown() {
    setEnabled(false);
  }

  return {
    setEnabled,
    handleSession,
    toggleCards,
    closeCards,
    openCards,
    isOpen: () => open,
    getActiveTab: () => activeTab,
    setActiveTab,
    muteAll: handleMuteAll,
    teardown,
  };
}
