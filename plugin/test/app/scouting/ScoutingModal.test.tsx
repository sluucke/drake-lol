import { describe, it, expect, vi } from 'vitest';
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { renderWithProviders } from '../renderWithProviders';
import { createDrakeStore } from '../../../src/app/store/createDrakeStore';
import { ScoutingModal } from '../../../src/app/overlays/scouting/ScoutingModal';
import type { TeamRevealState, TeamRevealTab } from '../../../src/app/store/teamRevealSlice';
import type { ScoutRow } from '../../../src/app/store/types';

const ROWS: ScoutRow[] = [
  { cellId: 0, riotId: 'Ally#ONE', matchesPending: false, recentGames: [] },
  { cellId: 1, riotId: 'Me#TAG', isLocalPlayer: true, matchesPending: false, recentGames: [] },
];

function makeActions() {
  return {
    closeScouting: vi.fn<() => void>(),
    setScoutingTab: vi.fn<(tab: TeamRevealTab) => void>(),
    muteScouting: vi.fn<() => Promise<void>>(async () => {}),
  };
}

function setup(view: Partial<TeamRevealState> = {}, locale?: string) {
  const store = createDrakeStore();
  if (locale) store.getState().setLocale(locale);
  store.getState().setTeamReveal({ enabled: true, open: true, rows: ROWS, ...view });
  const actions = makeActions();
  const utils = renderWithProviders(<ScoutingModal />, { store, actions });
  return { ...utils, store, actions };
}

describe('ScoutingModal', () => {
  it('renders the cards in a labelled dialog', () => {
    const { portalTarget } = setup({ side: { side: 'BLUE', color: 'blue' } });
    const dialog = within(portalTarget).getByRole('dialog', { name: 'Team Scouting' });
    expect(dialog.querySelectorAll('.drk-scout-card')).toHaveLength(2);
    expect(within(dialog).getByText('Blue Side').className).toContain('is-blue');
    expect(within(dialog).getByRole('tab', { name: 'Team Scouting' }).getAttribute('aria-selected')).toBe('true');
  });

  it('five rows render in one row', () => {
    const rows = Array.from({ length: 5 }, (_, i) => ({ cellId: i, riotId: `P${i}#T`, matchesPending: false, recentGames: [] }));
    const { portalTarget } = setup({ rows });
    const grid = portalTarget.querySelector<HTMLElement>('.drk-scout__grid')!;
    expect(grid.style.getPropertyValue('--drk-scout-cols')).toBe('5');
    expect(grid.querySelectorAll('.drk-scout-card')).toHaveLength(5);
  });

  it('six rows wrap to a second line', () => {
    const rows = Array.from({ length: 6 }, (_, i) => ({ cellId: i, riotId: `P${i}#T`, matchesPending: false, recentGames: [] }));
    const { portalTarget } = setup({ rows });
    const grid = portalTarget.querySelector<HTMLElement>('.drk-scout__grid')!;
    expect(grid.style.getPropertyValue('--drk-scout-cols')).toBe('5');
    expect(grid.querySelectorAll('.drk-scout-card')).toHaveLength(6);
  });

  it('shows the empty state', () => {
    const { portalTarget } = setup({ rows: [] });
    expect(within(portalTarget).getByText('No team scouting data available')).toBeTruthy();
  });

  it('switches tabs through the legacy module', () => {
    const { portalTarget, actions } = setup();
    fireEvent.click(within(portalTarget).getByRole('tab', { name: 'Build' }));
    expect(actions.setScoutingTab).toHaveBeenCalledWith('build');
  });

  it('mutes and reflects the mute state', () => {
    const { portalTarget, actions, store } = setup();
    fireEvent.click(within(portalTarget).getByRole('button', { name: 'Mute All' }));
    expect(actions.muteScouting).toHaveBeenCalledTimes(1);
    act(() => store.getState().setTeamReveal({ muteStatus: 'muting' }));
    expect(within(portalTarget).getByRole<HTMLButtonElement>('button', { name: 'Muting…' }).disabled).toBe(true);
    act(() => store.getState().setTeamReveal({ muteStatus: 'muted' }));
    expect(within(portalTarget).getByRole('button', { name: '✓ Muted' })).toBeTruthy();
  });

  it('closes through the legacy module', () => {
    const { portalTarget, actions } = setup();
    fireEvent.click(within(portalTarget).getByRole('button', { name: 'Close' }));
    expect(actions.closeScouting).toHaveBeenCalledTimes(1);
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(actions.closeScouting).toHaveBeenCalledTimes(2);
  });

  it('renders the native build tab', () => {
    const { portalTarget, store } = setup({ activeTab: 'build' });
    act(() =>
      store.getState().setBuild({ ...store.getState().build, championId: 0 }),
    );
    expect(within(portalTarget).getByText('Pick a champion to see build recommendations')).toBeTruthy();
    expect(portalTarget.querySelector('.drk-scout__legacy')).toBeNull();
    expect(screen.queryByText('Mute All')).toBeNull();
  });

  it('is translated', () => {
    const { portalTarget } = setup({}, 'pt_BR');
    expect(within(portalTarget).getByRole('dialog', { name: 'Scouting do time' })).toBeTruthy();
    expect(within(portalTarget).getByRole('button', { name: 'Silenciar todos' })).toBeTruthy();
  });

  it('renders nothing while closed', async () => {
    const { portalTarget, store } = setup();
    act(() => store.getState().setTeamReveal({ open: false }));
    await waitFor(() => expect(within(portalTarget).queryByRole('dialog')).toBeNull());
  });
});
