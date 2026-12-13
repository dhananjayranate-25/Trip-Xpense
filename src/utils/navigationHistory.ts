export interface AppHistoryState {
  appDepth: number;
  view: 'home' | 'trip';
  section?: 'trips' | 'planner' | 'notepad';
  tripId?: string;
  tab?: string;
  memberId?: string | null;
  modal?: string | null;
}

export function getCurrentHistoryState(): AppHistoryState {
  if (typeof window === 'undefined' || !window.history.state) {
    return { appDepth: 0, view: 'home', section: 'trips' };
  }
  const st = window.history.state as Partial<AppHistoryState>;
  return {
    appDepth: typeof st.appDepth === 'number' ? st.appDepth : 0,
    view: st.view === 'trip' ? 'trip' : 'home',
    section: st.section,
    tripId: st.tripId,
    tab: st.tab,
    memberId: st.memberId ?? null,
    modal: st.modal ?? null,
  };
}

export function pushAppHistory(
  patch: Omit<AppHistoryState, 'appDepth'>,
  url?: string
): void {
  if (typeof window === 'undefined') return;
  const current = getCurrentHistoryState();
  const next: AppHistoryState = {
    ...patch,
    appDepth: current.appDepth + 1,
  };
  window.history.pushState(next, '', url ?? window.location.href);
}
