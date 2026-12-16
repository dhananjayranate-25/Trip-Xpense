import React, { useEffect, useState } from 'react';
import { AdminLockView } from './components/AdminLockView';
import { TripDashboardView } from './components/TripDashboardView';
import { TripsHomeView } from './components/TripsHomeView';
import { TripRepository } from './data/tripRepository';
import { getDb } from './db/indexedDb';
import { syncPendingQueue } from './services/firebaseSync';
import type { AppUser, Trip } from './types/models';
import { getCurrentHistoryState, pushAppHistory } from './utils/navigationHistory';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

const DEFAULT_LOCAL_USER: AppUser = {
  id: 'local-default-user',
  email: 'local@tripxpense.app',
  displayName: 'Owner',
  defaultCurrency: 'INR',
  isFirebaseBacked: false,
  createdAt: 0,
  updatedAt: 0,
};

const ADMIN_SESSION_KEY = 'tripxpense_admin_unlocked';

function getStoredAdminSession(): boolean | null {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return null;
    const val = window.localStorage.getItem(ADMIN_SESSION_KEY);
    if (val === 'true') return true;
    if (val === 'false') return false;
    return null;
  } catch {
    return null;
  }
}

function setStoredAdminSession(unlocked: boolean): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    window.localStorage.setItem(ADMIN_SESSION_KEY, unlocked ? 'true' : 'false');
  } catch {
    // Ignore storage errors in restricted contexts
  }
}

export const App: React.FC = () => {
  const [user, setUser] = useState<AppUser>(DEFAULT_LOCAL_USER);
  const [selectedTrip, setSelectedTrip] = useState<Trip | null>(null);
  const [isAdminUnlocked, setIsAdminUnlocked] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    const linkViewOnly = new URLSearchParams(window.location.search).get('mode') === 'view';
    if (linkViewOnly) return false;
    return getStoredAdminSession() === true;
  });
  const [forceViewLink, setForceViewLink] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    return new URLSearchParams(window.location.search).get('mode') === 'view';
  });
  const [isOnline, setIsOnline] = useState<boolean>(
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );
  const [theme, setTheme] = useState<'light' | 'dark'>('light');
  const [installPrompt, setInstallPrompt] = useState<BeforeInstallPromptEvent | null>(null);

  useEffect(() => {
    const boot = async () => {
      const db = await getDb();
      const [users, settings] = await Promise.all([
        db.getAll('users'),
        TripRepository.getSettings(),
      ]);

      if (users.length > 0) {
        setUser(users[0]);
      } else {
        const now = Date.now();
        await TripRepository.saveUser({
          ...DEFAULT_LOCAL_USER,
          createdAt: now,
          updatedAt: now,
        });
      }

      const resolvedTheme =
        settings.theme === 'dark' ||
        (settings.theme === 'system' &&
          window.matchMedia('(prefers-color-scheme: dark)').matches)
          ? 'dark'
          : 'light';
      setTheme(resolvedTheme);
      document.documentElement.setAttribute('data-theme', resolvedTheme);

      const urlParams = new URLSearchParams(window.location.search);
      const deepLinkTripId = urlParams.get('trip');
      const linkViewOnly = urlParams.get('mode') === 'view';
      setForceViewLink(linkViewOnly);
      const storedSession = getStoredAdminSession();
      const resolvedAdmin = linkViewOnly
        ? false
        : storedSession !== null
          ? storedSession
          : Boolean(settings.isAdminUnlocked);
      if (!linkViewOnly && storedSession === null && settings.isAdminUnlocked) {
        setStoredAdminSession(true);
      }
      setIsAdminUnlocked(resolvedAdmin);

      if (deepLinkTripId) {
        const localTrip = await db.get('trips', deepLinkTripId);
        if (localTrip && !localTrip.isDeleted) {
          setSelectedTrip(localTrip);
        }
      }

      void TripRepository.cleanupLegacyLocalTraveler();
      if (navigator.onLine) {
        void syncPendingQueue(true).then(async () => {
          if (deepLinkTripId) {
            const t = await db.get('trips', deepLinkTripId);
            if (t && !t.isDeleted) setSelectedTrip(t);
          }
        });
      }
    };
    void boot();

    const onOnline = () => {
      setIsOnline(true);
      void syncPendingQueue(true);
    };
    const onOffline = () => setIsOnline(false);
    const onBeforeInstall = (e: Event) => {
      e.preventDefault();
      setInstallPrompt(e as BeforeInstallPromptEvent);
    };
    const onPopState = () => {
      const tripId = new URLSearchParams(window.location.search).get('trip');
      if (!tripId) {
        setSelectedTrip(null);
        return;
      }
      setSelectedTrip((prev) => {
        if (prev?.id === tripId) return prev;
        void getDb().then(async (db) => {
          const t = await db.get('trips', tripId);
          if (t && !t.isDeleted) {
            setSelectedTrip(t);
          } else {
            setSelectedTrip(null);
          }
        });
        return prev;
      });
    };

    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    window.addEventListener('beforeinstallprompt', onBeforeInstall);
    window.addEventListener('popstate', onPopState);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
      window.removeEventListener('beforeinstallprompt', onBeforeInstall);
      window.removeEventListener('popstate', onPopState);
    };
  }, []);

  const toggleTheme = async () => {
    const next = theme === 'dark' ? 'light' : 'dark';
    setTheme(next);
    document.documentElement.setAttribute('data-theme', next);
    await TripRepository.saveSettings({ theme: next });
  };

  const handleInstallPwa = async () => {
    if (!installPrompt) return;
    await installPrompt.prompt();
    await installPrompt.userChoice;
    setInstallPrompt(null);
  };

  const isReadOnly = forceViewLink || !isAdminUnlocked;

  const handleAdminUnlock = async (id: string, pass: string): Promise<boolean> => {
    const settings = await TripRepository.getSettings();
    const expectedId =
      settings.adminId || (import.meta.env.VITE_ADMIN_ID as string | undefined) || 'dhanu';
    const expectedPass =
      settings.adminPassword ||
      (import.meta.env.VITE_ADMIN_PASSWORD as string | undefined) ||
      'Trip@123';
    if (id.trim() === expectedId && pass === expectedPass) {
      setIsAdminUnlocked(true);
      setForceViewLink(false);
      setStoredAdminSession(true);
      await TripRepository.saveSettings({ isAdminUnlocked: true });
      return true;
    }
    return false;
  };

  const handleChangeAdminCredentials = async (newId: string, newPass: string) => {
    await TripRepository.updateAdminCredentials(newId, newPass);
    if (navigator.onLine) {
      void syncPendingQueue(true);
    }
  };

  const handleAdminLogout = async () => {
    setIsAdminUnlocked(false);
    setStoredAdminSession(false);
    await TripRepository.saveSettings({ isAdminUnlocked: false });
  };

  const openTrip = (trip: Trip) => {
    setSelectedTrip(trip);
    const params = new URLSearchParams(window.location.search);
    params.set('trip', trip.id);
    params.set('tab', 'overview');
    params.delete('member');
    params.delete('section');
    pushAppHistory(
      { view: 'trip', tripId: trip.id, tab: 'overview', memberId: null },
      `?${params.toString()}`
    );
  };

  const closeTrip = () => {
    const current = getCurrentHistoryState();
    if (current.appDepth > 0) {
      window.history.go(-current.appDepth);
      return;
    }
    setSelectedTrip(null);
    const params = new URLSearchParams(window.location.search);
    params.delete('trip');
    params.delete('tab');
    params.delete('member');
    const qs = params.toString();
    window.history.replaceState(null, '', qs ? `?${qs}` : window.location.pathname);
  };

  if (!isAdminUnlocked && !forceViewLink) {
    return <AdminLockView onAdminLogin={handleAdminUnlock} />;
  }

  if (selectedTrip) {
    return (
      <TripDashboardView
        tripId={selectedTrip.id}
        initialTrip={selectedTrip}
        userId={user.id}
        isReadOnly={isReadOnly}
        onBack={closeTrip}
      />
    );
  }

  return (
    <TripsHomeView
      user={user}
      isOnline={isOnline}
      theme={theme}
      isReadOnly={isReadOnly}
      onAdminLogin={handleAdminUnlock}
      onAdminLogout={handleAdminLogout}
      onChangeAdminCredentials={handleChangeAdminCredentials}
      onToggleTheme={toggleTheme}
      onOpenTrip={openTrip}
      canInstallPwa={installPrompt !== null}
      onInstallPwa={handleInstallPwa}
    />
  );
};
