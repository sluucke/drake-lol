export interface WhatsNewItem {
  title: string;
  body: string;
  highlight?: boolean;
  screen?: string;
}

export interface WhatsNewEntry {
  version: string;
  items: WhatsNewItem[];
}

export interface VersionedEntry {
  version: string;
}

export interface WhatsNewHistory<E extends VersionedEntry = WhatsNewEntry> {
  kind: 'missed' | 'recent';
  entries: E[];
}

export const WHATS_NEW: WhatsNewEntry[] = [
  {
    version: '0.4.7',
    items: [
      {
        title: 'Team scouting fits on one row',
        highlight: true,
        body: 'The five scouting cards now fit side by side, taller and easier to read. A second row only appears when the lobby has more than five players.',
      },
      {
        title: 'See who is behind a hidden name',
        highlight: true,
        body: 'In lobbies with hidden names, your teammates show their Riot ID and the hidden name sits on the line under it. Scouting cards show it too, and names stay on the right player after a dodge.',
      },
      {
        title: 'Dodge in ranked',
        highlight: true,
        body: 'In ranked and flex, Dodge closes the client, which is the only way to leave, and Drake opens League again for you. The usual dodge penalty still applies. The button also stays under the Drake window now.',
      },
    ],
  },
  {
    version: '0.4.6',
    items: [
      {
        title: 'Bulk disenchant',
        highlight: true,
        body: 'On the Loot screen, the new button above the help icon lets you filter champion and skin shards, see the essence you will get, review the selection and disenchant everything at once. It works in streaming mode too.',
      },
      {
        title: 'Dodge works again',
        highlight: true,
        body: 'The Dodge button takes you out of champ select again. The usual dodge penalty still applies.',
      },
    ],
  },
  {
    version: '0.4.5',
    items: [
      {
        title: 'Smoother required updates',
        highlight: true,
        body: 'After you click Update now, Drake shows each step, restarts with the new version and reloads the client for you. If the update does not finish, it tells you why and lets you try again.',
      },
      {
        title: 'Credits links open again',
        body: 'The links on the Credits page open in your browser again.',
      },
    ],
  },
  {
    version: '0.4.4',
    items: [
      {
        title: 'Catch up on what you missed',
        highlight: true,
        body: "If you skip an update, What's New now also lists the versions you missed, with the important changes spelled out. Otherwise it shows the last few releases.",
      },
    ],
  },
  {
    version: '0.4.3',
    items: [
      {
        title: 'Smoother start inside other loaders',
        body: 'Drake no longer reports a temporary error while it prepares the plugins folder of another loader, such as SkLoL.',
        screen: 'settings',
      },
    ],
  },
  {
    version: '0.4.2',
    items: [
      {
        title: 'Drake works inside SkLoL',
        highlight: true,
        body: "Drake now loads inside SkLoL and other Pengu-based loaders that keep their plugins in their own folder, and shows the loader's real name. If the loader needs administrator rights, Drake asks once.",
      },
      {
        title: 'Required updates',
        highlight: true,
        body: 'When an update is required, Drake tells you right in the client and pauses until you install it. League keeps working in the meantime.',
        screen: 'settings',
      },
    ],
  },
  {
    version: '0.4.1',
    items: [
      {
        title: 'Drake speaks more languages',
        highlight: true,
        body: 'Spanish, Turkish, Russian and Swedish join English and Brazilian Portuguese. Drake follows the League client language, and Swedish can be picked in Settings.',
        screen: 'settings',
      },
    ],
  },
  {
    version: '0.4.0',
    items: [
      {
        title: 'A brand-new Drake',
        highlight: true,
        body: 'Every screen was rebuilt with a refined hextech look, smoother animations and clearer layouts — the panel, Team Scouting, the Build tab, the champ select docks and the social bar button.',
        screen: 'auto-accept',
      },
      {
        title: 'Drake speaks your language',
        body: 'Drake follows the League client language by default, and you can pick another one in Settings. English and Brazilian Portuguese are fully translated; other languages fall back to English for now.',
        screen: 'settings',
      },
      {
        title: 'Streaming mode',
        highlight: true,
        body: 'Turn it on (or leave it on Auto) in Settings and Drake moves into its own window that OBS, Streamlabs and Discord cannot capture — you still see everything, your stream sees nothing. Team reveal stays off while it is active.',
        screen: 'settings',
      },
      {
        title: 'Quitting Drake really turns it off',
        highlight: true,
        body: 'Quit in the tray now removes Drake from the League client and reloads it clean, so nothing keeps loading after Drake is closed. Open Drake again and it switches itself back on.',
      },
      {
        title: 'Anonymous usage stats',
        body: 'Drake now counts how many people use it: an anonymous install ID, the Drake version and your League server region. No summoner name, account or match data. You can turn it off under Settings → Updates.',
        screen: 'settings',
      },
    ],
  },
  {
    version: '0.3.25',
    items: [
      {
        title: 'Lobby reveal regions fixed',
        body: 'External lobby reveal (Porofessor / OP.GG) now maps Riot platform ids correctly — e.g. LA2 → las — and OP.GG uses the current /lol/multisearch URL. Reported by Julio Maggioni.',
        screen: 'queue',
      },
    ],
  },
  {
    version: '0.3.24',
    items: [
      {
        title: 'Dropdowns actually work now',
        body: 'Rank, Region, and every other dropdown in Drake (Queue settings, Profile) responded to clicks unreliably or not at all for some users — replaced with a dropdown Drake fully controls, so picking an option always sticks.',
        screen: 'queue',
      },
      {
        title: 'Fixed Recent W/L, KDA, and Last 12h showing 0',
        body: 'A queue-detection bug could zero out a teammate’s recent stats in Team Reveal. Fixed at the source.',
        screen: 'queue',
      },
      {
        title: 'Build Panel, redesigned',
        body: 'If you missed it: champ select builds from OP.GG — runes, items by phase, skill order, matchups, and top players — now laid out closer to what you’d see on Mobalytics, with one-click Apply actions and Create Item Set. Open it from Ctrl+Shift+D.',
        screen: 'queue',
      },
    ],
  },
  {
    version: '0.3.23',
    items: [
      {
        title: 'Team reveal match history via tray proxy',
        body: 'Champ select scouting fetches recent games through the Drake tray proxy so W/L and Last 5 load reliably alongside names and ranks.',
        screen: 'queue',
      },
      {
        title: 'Match loading skeletons',
        body: 'Opening Team Scouting while matches are still loading shows skeletons instead of empty 0W/0L placeholders.',
        screen: 'queue',
      },
    ],
  },
  {
    version: '0.3.22',
    items: [
      {
        title: 'Build panel',
        body: 'Champ select builds from OP.GG: runes, items, skill order, summoner spells, matchups, and top players — with Apply actions and Create Item Set.',
        screen: 'queue',
      },
      {
        title: 'Tighter build layout',
        body: 'Summoner Spells sit under Skill Order so the right column fills and you scroll less to see the full loadout.',
        screen: 'queue',
      },
    ],
  },
  {
    version: '0.3.21',
    items: [
      {
        title: 'Chat reveal waits for connect',
        body: 'Team reveal keeps retrying until champ select chat connects, then posts the name map and rewrites authors.',
        screen: 'queue',
      },
    ],
  },
  {
    version: '0.3.20',
    items: [
      {
        title: 'Reveal names in champ select chat',
        body: 'Team reveal posts a private name map in chat and rewrites message authors to Riot IDs while you are in champ select.',
        screen: 'queue',
      },
      {
        title: 'Credits',
        body: 'A ? next to Close opens credits for Drake and the tools that inspired it.',
      },
      {
        title: 'Fresh lobby W/L each queue',
        body: 'Match history is fetched without HTTP cache so your W/L updates after the last game.',
        screen: 'queue',
      },
      {
        title: 'Update prompt when auto-update is off',
        body: 'Starting Drake asks whether to install a newer release if automatic updates are disabled.',
        screen: 'settings',
      },
    ],
  },
  {
    version: '0.3.19',
    items: [
      {
        title: 'Reveal follows swaps with you',
        body: 'In-client team reveal remaps names when you trade cells with an ally, including when their identity is still obfuscated.',
        screen: 'queue',
      },
      {
        title: 'Auto Ban clear control',
        body: 'Selected ban shows as a chip with icon and ✕ — no need to search the champion again to deselect.',
        screen: 'auto-ban',
      },
      {
        title: 'Cancel Queue leaves search',
        body: 'Cancel Queue declines the ready check and also exits matchmaking search so you are fully out of queue.',
      },
    ],
  },
  {
    version: '0.3.18',
    items: [
      {
        title: 'Auto Pick by role',
        body: 'Choose up to 2 champions for Top, Jungle, Mid, ADC, and Support. Picks wait until your role is assigned — old global picks were cleared.',
        screen: 'auto-pick',
      },
      {
        title: 'Lobby reveal resets between games',
        body: 'Ally names from the last lobby no longer stick when you queue again; scrub only rewrites rows that still show our reveal.',
        screen: 'queue',
      },
    ],
  },
  {
    version: '0.3.17',
    items: [
      {
        title: 'Welcome tour',
        body: 'First open shows a short welcome with an optional spotlight tour of the Ctrl+D screens. Skip anytime.',
      },
      {
        title: 'What\'s New',
        body: 'After an update, Ctrl+D opens a changelog. Reopen it anytime from the sidebar; feature rows jump to that screen.',
        screen: 'whats-new',
      },
      {
        title: 'Reveal follows role swaps',
        body: 'In-client team reveal remaps names when players trade cells in champ select.',
        screen: 'queue',
      },
      {
        title: 'Ranked pool controls',
        body: 'Choose Solo+Flex, current queue, or any queue for recent games, plus sample size, last-5 pool, and fetch concurrency.',
        screen: 'queue',
      },
    ],
  },
  {
    version: '0.3.16',
    items: [
      {
        title: 'Pick WR on cards',
        body: 'Reveal cards show games and win rate for the champion they locked.',
        screen: 'queue',
      },
      {
        title: 'Champ select dodge',
        body: 'Optional in-client dodge button (on by default) from Queue settings.',
        screen: 'queue',
      },
    ],
  },
];

export function compareSemver(a: string | null | undefined, b: string | null | undefined): number {
  const pa = String(a || '').split('.').map((n) => Number(n) || 0);
  const pb = String(b || '').split('.').map((n) => Number(n) || 0);
  const len = Math.max(pa.length, pb.length);
  for (let i = 0; i < len; i += 1) {
    const d = (pa[i] || 0) - (pb[i] || 0);
    if (d) return d < 0 ? -1 : 1;
  }
  return 0;
}

export const HISTORY_LIMIT = 3;
export const MISSED_LIMIT = 6;

export function whatsNewHistory<E extends VersionedEntry>(
  entries: readonly E[] | null | undefined,
  version: string | null | undefined,
  seenVersion: string | null | undefined,
): WhatsNewHistory<E> {
  const list = Array.isArray(entries) ? entries : [];
  const current = pickWhatsNew(list, version);
  const older = list
    .filter((e) => !current || compareSemver(e.version, current.version) < 0)
    .sort((a, b) => compareSemver(b.version, a.version));
  const missed = seenVersion ? older.filter((e) => compareSemver(e.version, seenVersion) > 0) : [];
  if (missed.length) return { kind: 'missed', entries: missed.slice(0, MISSED_LIMIT) };
  return { kind: 'recent', entries: older.slice(0, HISTORY_LIMIT) };
}

export function pickWhatsNew<E extends VersionedEntry>(entries: readonly E[] | null | undefined, version: string | null | undefined): E | null {
  const list = Array.isArray(entries) ? entries : [];
  const exact = list.find((e) => e.version === version);
  if (exact) return exact;
  let best: E | null = null;
  for (const e of list) {
    if (compareSemver(e.version, version) <= 0) {
      if (!best || compareSemver(e.version, best.version) > 0) best = e;
    }
  }
  return best;
}
