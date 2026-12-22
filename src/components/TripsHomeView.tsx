import React, { useEffect, useState } from 'react';
import {
  Archive,
  Calculator,
  Calendar,
  ChevronRight,
  Cloud,
  CloudOff,
  Compass,
  Download,
  Edit3,
  Eye,
  EyeOff,
  Lock,
  LogOut,
  MapPin,
  Moon,
  Plus,
  Settings,
  StickyNote,
  Sun,
  Trash2,
  Unlock,
  Upload,
} from 'lucide-react';
import { TripRepository } from '../data/tripRepository';
import { computeMemberSummaries, computeTripSummary } from '../domain/financialEngine';
import { syncPendingQueue } from '../services/firebaseSync';
import type { AppUser, Trip, TripNoteItem } from '../types/models';
import { formatCurrency, parseToPaise, SUPPORTED_CURRENCIES, toEditableAmount } from '../utils/currency';
import { getCurrentHistoryState, pushAppHistory } from '../utils/navigationHistory';
import { BudgetPlannerView } from './BudgetPlannerView';
import { NotepadPanel } from './NotepadPanel';

interface TripCardSummary {
  totalContributionsPaise: number;
  totalExpensesPaise: number;
  remainingGroupFundPaise: number;
}

export const TripsHomeView: React.FC<{
  user: AppUser;
  isOnline: boolean;
  theme: 'light' | 'dark';
  isReadOnly?: boolean;
  onAdminLogin: (id: string, pass: string) => Promise<boolean>;
  onAdminLogout: () => Promise<void>;
  onChangeAdminCredentials: (newId: string, newPass: string) => Promise<void>;
  onToggleTheme: () => void;
  onOpenTrip: (trip: Trip) => void;
  canInstallPwa: boolean;
  onInstallPwa: () => void;
}> = ({
  user,
  isOnline,
  theme,
  isReadOnly = true,
  onAdminLogin,
  onAdminLogout,
  onChangeAdminCredentials,
  onToggleTheme,
  onOpenTrip,
  canInstallPwa,
  onInstallPwa,
}) => {
  const [trips, setTrips] = useState<Trip[]>([]);
  const [summaries, setSummaries] = useState<Record<string, TripCardSummary>>({});
  const [homeSection, setHomeSection] = useState<'trips' | 'planner' | 'notepad'>(() => {
    if (typeof window === 'undefined') return 'trips';
    const sec = new URLSearchParams(window.location.search).get('section');
    if (sec === 'planner' || sec === 'notepad') return sec;
    return 'trips';
  });
  const [homeNotepadItems, setHomeNotepadItems] = useState<TripNoteItem[]>([]);
  const [pendingSync, setPendingSync] = useState(0);
  const [syncMessage, setSyncMessage] = useState<string | null>(null);
  const [deletedTripUndo, setDeletedTripUndo] = useState<Trip | null>(null);

  const [showTripModal, setShowTripModal] = useState(false);
  const [isSavingTrip, setIsSavingTrip] = useState(false);
  const [editingTrip, setEditingTrip] = useState<Trip | null>(null);
  const [showSettings, setShowSettings] = useState(false);
  const [confirmAction, setConfirmAction] = useState<{
    title: string;
    message: string;
    confirmLabel: string;
    onConfirm: () => Promise<void>;
  } | null>(null);
  const [showAdminModal, setShowAdminModal] = useState(false);
  const ignoringPopModalRef = React.useRef(false);
  const [adminId, setAdminId] = useState('');
  const [adminPass, setAdminPass] = useState('');
  const [showAdminPass, setShowAdminPass] = useState(false);
  const [adminError, setAdminError] = useState<string | null>(null);
  const [newAdminId, setNewAdminId] = useState('');
  const [newAdminPass, setNewAdminPass] = useState('');
  const [showNewAdminPass, setShowNewAdminPass] = useState(false);
  const [credStatus, setCredStatus] = useState<string | null>(null);

  useEffect(() => {
    const onPopState = () => {
      const params = new URLSearchParams(window.location.search);
      const sec = params.get('section');
      setHomeSection(sec === 'planner' ? 'planner' : sec === 'notepad' ? 'notepad' : 'trips');
      if (ignoringPopModalRef.current) {
        ignoringPopModalRef.current = false;
        return;
      }
      const modal = getCurrentHistoryState().modal;
      setShowTripModal(modal === 'trip');
      setShowSettings(modal === 'settings');
      setShowAdminModal(modal === 'admin');
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  const openHomeModal = (modalName: 'trip' | 'settings' | 'admin') => {
    if (modalName === 'trip') setShowTripModal(true);
    if (modalName === 'settings') setShowSettings(true);
    if (modalName === 'admin') setShowAdminModal(true);
    if (getCurrentHistoryState().modal !== modalName) {
      pushAppHistory({
        view: 'home',
        section: homeSection,
        modal: modalName,
      });
    }
  };

  const closeHomeModal = (modalName: 'trip' | 'settings' | 'admin') => {
    if (modalName === 'trip') setShowTripModal(false);
    if (modalName === 'settings') setShowSettings(false);
    if (modalName === 'admin') setShowAdminModal(false);
    if (getCurrentHistoryState().modal === modalName) {
      ignoringPopModalRef.current = true;
      window.history.back();
    }
  };

  const switchHomeSection = (nextSection: 'trips' | 'planner' | 'notepad') => {
    if (nextSection === homeSection) return;
    if (nextSection !== 'trips') {
      setHomeSection(nextSection);
      const params = new URLSearchParams(window.location.search);
      params.set('section', nextSection);
      pushAppHistory({ view: 'home', section: nextSection }, `?${params.toString()}`);
      return;
    }
    const current = getCurrentHistoryState();
    if (current.view === 'home' && current.section && current.section !== 'trips' && current.appDepth > 0) {
      window.history.go(-current.appDepth);
    } else {
      setHomeSection('trips');
      const params = new URLSearchParams(window.location.search);
      params.delete('section');
      const qs = params.toString();
      window.history.replaceState(null, '', qs ? `?${qs}` : window.location.pathname);
    }
  };

  // Form states
  const [name, setName] = useState('');
  const [startDate, setStartDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [endDate, setEndDate] = useState(() =>
    new Date(Date.now() + 3 * 86400000).toISOString().slice(0, 10)
  );
  const [currency, setCurrency] = useState('INR');
  const [budgetStr, setBudgetStr] = useState('');
  const [description, setDescription] = useState('');
  const [formError, setFormError] = useState<string | null>(null);

  const loadData = async () => {
    const [list, settings] = await Promise.all([
      TripRepository.getTrips(),
      TripRepository.getSettings(),
    ]);
    setTrips(list);
    setHomeNotepadItems(settings.homeNotepadItems ?? []);
    const pending = await TripRepository.getPendingSyncCount();
    setPendingSync(pending);

    const map: Record<string, TripCardSummary> = {};
    for (const t of list) {
      const b = await TripRepository.getTripBundle(t.id);
      const ms = computeMemberSummaries({
        members: b.members,
        contributions: b.contributions,
        expenses: b.expenses,
        splits: b.splits,
        settlements: b.settlements,
      });
      const ts = computeTripSummary({
        contributions: b.contributions,
        expenses: b.expenses,
        accounts: b.accounts,
        transactions: b.transactions,
        memberSummaries: ms,
      });
      map[t.id] = {
        totalContributionsPaise: ts.totalContributionsPaise,
        totalExpensesPaise: ts.totalExpensesPaise,
        remainingGroupFundPaise: ts.remainingGroupFundPaise,
      };
    }
    setSummaries(map);
  };

  useEffect(() => {
    void (async () => {
      await loadData();
      if (isOnline) {
        const res = await syncPendingQueue(true);
        if (res.syncedCount > 0) {
          await loadData();
        }
      }
    })();
  }, [isOnline]);

  const handleSync = async () => {
    const res = await syncPendingQueue(isOnline);
    setSyncMessage(res.message);
    await loadData();
  };

  const openCreateModal = () => {
    setEditingTrip(null);
    setName('');
    setStartDate(new Date().toISOString().slice(0, 10));
    setEndDate(new Date(Date.now() + 3 * 86400000).toISOString().slice(0, 10));
    setCurrency('INR');
    setBudgetStr('');
    setDescription('');
    setFormError(null);
    openHomeModal('trip');
  };

  const openEditModal = (t: Trip) => {
    setEditingTrip(t);
    setName(t.name);
    setStartDate(new Date(t.startDate).toISOString().slice(0, 10));
    setEndDate(new Date(t.endDate).toISOString().slice(0, 10));
    setCurrency(t.currency);
    setBudgetStr(t.budgetPaise ? toEditableAmount(t.budgetPaise) : '');
    setDescription(t.description);
    setFormError(null);
    openHomeModal('trip');
  };

  const handleSaveTrip = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSavingTrip) return;
    setFormError(null);
    setIsSavingTrip(true);
    try {
      const budgetPaise = budgetStr.trim() ? parseToPaise(budgetStr) : undefined;
      const startMs = new Date(startDate).getTime();
      const endMs = new Date(endDate).getTime();
      if (editingTrip) {
        await TripRepository.updateTrip(
          editingTrip.id,
          {
            name,
            destination: editingTrip.destination,
            startDate: startMs,
            endDate: endMs,
            description,
            currency,
            budgetPaise,
          },
          user.id
        );
      } else {
        await TripRepository.createTrip({
          name,
          destination: '',
          startDate: startMs,
          endDate: endMs,
          description,
          currency,
          budgetPaise,
          createdByUserId: user.id,
          creatorName: user.displayName,
        });
      }
      closeHomeModal('trip');
      void loadData().then(() => {
        if (isOnline) {
          void syncPendingQueue(true).then(() => loadData());
        }
      });
    } catch (err) {
      setFormError(err instanceof Error ? err.message : String(err));
    } finally {
      setIsSavingTrip(false);
    }
  };

  const filtered = trips.filter((t) => !t.isArchived);

  const handleExportBackup = async () => {
    const json = await TripRepository.exportAllJson();
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `trip-xpense-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="app-shell">
      <header className="top-bar home-header">
        <div className="home-brand">
          <div className="home-brand-icon" aria-hidden="true">
            <Compass size={20} />
          </div>
          <div className="top-bar-title">
            <h1>Trip Xpense</h1>
            <span>Plan Together. Spend Smarter. Settle Easier.</span>
          </div>
        </div>
        <div className="top-actions">
          {canInstallPwa && (
            <button className="icon-btn" onClick={onInstallPwa} title="Install App">
              <Download size={18} />
            </button>
          )}
          <button className="icon-btn" onClick={handleSync} title="Sync Now">
            {isOnline ? <Cloud size={18} /> : <CloudOff size={18} />}
            {pendingSync > 0 && <span className="badge-count">{pendingSync}</span>}
          </button>
          <button className="icon-btn" onClick={onToggleTheme} title="Toggle Theme">
            {theme === 'dark' ? <Sun size={18} /> : <Moon size={18} />}
          </button>
          <button className="icon-btn" onClick={() => openHomeModal('settings')} title="Settings">
            <Settings size={18} />
          </button>
          {isReadOnly ? (
            <button
              className="icon-btn"
              onClick={() => {
                setAdminId('');
                setAdminPass('');
                setAdminError(null);
                openHomeModal('admin');
              }}
              title="Admin Login"
            >
              <Lock size={18} />
            </button>
          ) : (
            <button
              className="icon-btn"
              onClick={onAdminLogout}
              title="Admin Logout"
            >
              <LogOut size={18} />
            </button>
          )}
        </div>
      </header>

      {syncMessage && (
        <div className="card" style={{ margin: '10px 16px 0', padding: '10px 14px', fontSize: 12 }}>
          <div className="row-between">
            <span>{syncMessage}</span>
            <button className="btn btn-sm btn-outline" onClick={() => setSyncMessage(null)}>
              Dismiss
            </button>
          </div>
        </div>
      )}

      {deletedTripUndo && (
        <div className="card" style={{ margin: '10px 16px 0', padding: '10px 14px', fontSize: 13 }}>
          <div className="row-between">
            <span>Deleted "{deletedTripUndo.name}"</span>
            <button
              className="btn btn-sm btn-teal"
              onClick={async () => {
                await TripRepository.restoreTrip(deletedTripUndo.id, user.id);
                setDeletedTripUndo(null);
                await loadData();
              }}
            >
              UNDO
            </button>
          </div>
        </div>
      )}

      <main className="content">
        <div className="home-seg-nav" role="tablist" aria-label="Home sections">
          <button
            type="button"
            role="tab"
            aria-selected={homeSection === 'trips'}
            className={`home-seg-btn ${homeSection === 'trips' ? 'active' : ''}`}
            onClick={() => switchHomeSection('trips')}
          >
            <Compass size={15} />
            <span>Trips</span>
            <span className="home-seg-count">{trips.filter((t) => !t.isArchived).length}</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={homeSection === 'planner'}
            className={`home-seg-btn ${homeSection === 'planner' ? 'active teal' : ''}`}
            onClick={() => switchHomeSection('planner')}
          >
            <Calculator size={15} />
            <span>Planner</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={homeSection === 'notepad'}
            className={`home-seg-btn ${homeSection === 'notepad' ? 'active teal' : ''}`}
            onClick={() => switchHomeSection('notepad')}
          >
            <StickyNote size={15} />
            <span>Notes</span>
            <span className="home-seg-count">{homeNotepadItems.filter((n) => !n.isDone).length}</span>
          </button>
        </div>

        {homeSection === 'planner' ? (
          <BudgetPlannerView isReadOnly={false} isOnline={isOnline} />
        ) : homeSection === 'notepad' ? (
          <NotepadPanel
            notes={homeNotepadItems}
            currency={user.defaultCurrency || 'INR'}
            onSaveNotes={async (nextNotes) => {
              setHomeNotepadItems(nextNotes);
              await TripRepository.saveHomeNotepadItems(nextNotes);
              const pending = await TripRepository.getPendingSyncCount();
              setPendingSync(pending);
              if (isOnline) {
                void syncPendingQueue(true).then(() => loadData());
              }
            }}
          />
        ) : filtered.length === 0 ? (
          <div className="home-empty-card">
            <div className="home-empty-icon">
              <Compass size={26} />
            </div>
            <h3 style={{ margin: '0 0 6px' }}>No trips yet</h3>
            <p className="text-muted" style={{ maxWidth: 320, margin: '0 auto' }}>
              Tap "New Trip" to manage group funds, cash/online balances, and settlements.
            </p>
          </div>
        ) : (
          <>
            {filtered.length > 0 && (() => {
              const totalFund = filtered.reduce(
                (acc, t) => acc + (summaries[t.id]?.totalContributionsPaise ?? 0),
                0
              );
              const totalExp = filtered.reduce(
                (acc, t) => acc + (summaries[t.id]?.totalExpensesPaise ?? 0),
                0
              );
              const totalRem = totalFund - totalExp;
              const overviewCur = filtered[0]?.currency || user.defaultCurrency || 'INR';
              return (
                <div className="home-overview-strip">
                  <div className="home-overview-tile">
                    <div className="home-overview-label">Total Fund</div>
                    <div className="home-overview-value">
                      {formatCurrency(totalFund, overviewCur)}
                    </div>
                  </div>
                  <div className="home-overview-tile">
                    <div className="home-overview-label">Total Spent</div>
                    <div className="home-overview-value">
                      {formatCurrency(totalExp, overviewCur)}
                    </div>
                  </div>
                  <div className="home-overview-tile">
                    <div className="home-overview-label">Balance</div>
                    <div className={`home-overview-value ${totalRem >= 0 ? 'teal' : 'text-error'}`}>
                      {formatCurrency(totalRem, overviewCur)}
                    </div>
                  </div>
                </div>
              );
            })()}

            {filtered.map((t) => {
              const sum = summaries[t.id];
              const fund = sum?.totalContributionsPaise ?? 0;
              const exp = sum?.totalExpensesPaise ?? 0;
              const rem = sum?.remainingGroupFundPaise ?? 0;
              const pct = fund > 0 ? Math.min(100, Math.round((exp / fund) * 100)) : 0;
              const progressClass = exp > fund && fund > 0 ? 'over' : pct >= 85 ? 'warn' : '';
              return (
                <div
                  key={t.id}
                  className={`trip-card status-${t.status}`}
                  onClick={() => onOpenTrip(t)}
                >
                  <div className="trip-card-head">
                    <div style={{ minWidth: 0 }}>
                      <h3 className="trip-card-title">{t.name}</h3>
                      <div className="trip-card-meta">
                        {t.destination && (
                          <span className="trip-meta-item">
                            <MapPin size={12} /> {t.destination}
                          </span>
                        )}
                        <span className="trip-meta-item">
                          <Calendar size={12} />
                          {new Date(t.startDate).toLocaleDateString()} –{' '}
                          {new Date(t.endDate).toLocaleDateString()}
                        </span>
                      </div>
                    </div>
                    <span className={`trip-status-pill status-${t.status}`}>
                      <span className="dot" />
                      {t.status}
                    </span>
                  </div>

                  {fund > 0 && (
                    <div className="trip-progress-wrap">
                      <div className="trip-progress-meta">
                        <span>Fund Usage</span>
                        <span>{pct}% spent</span>
                      </div>
                      <div className="trip-progress-track">
                        <div
                          className={`trip-progress-fill ${progressClass}`}
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </div>
                  )}

                  <div className="trip-stats-grid">
                    <div>
                      <div className="trip-stat-label">Group Fund</div>
                      <div className="trip-stat-value">{formatCurrency(fund, t.currency)}</div>
                    </div>
                    <div>
                      <div className="trip-stat-label">Expenses</div>
                      <div className="trip-stat-value">{formatCurrency(exp, t.currency)}</div>
                    </div>
                    <div style={{ textAlign: 'right' }}>
                      <div className="trip-stat-label">Remaining</div>
                      <div className={`trip-stat-value ${rem < 0 ? 'negative' : 'positive'}`}>
                        {formatCurrency(rem, t.currency)}
                      </div>
                    </div>
                  </div>

                  <div className="trip-card-footer">
                    {!isReadOnly && (
                      <div
                        style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}
                        onClick={(e) => e.stopPropagation()}
                      >
                        <button className="btn btn-sm btn-outline" onClick={() => openEditModal(t)}>
                          <Edit3 size={13} /> Edit
                        </button>
                        <button
                          className="btn btn-sm btn-outline"
                          onClick={async () => {
                            await TripRepository.updateTrip(
                              t.id,
                              { isArchived: !t.isArchived },
                              user.id
                            );
                            await loadData();
                          }}
                        >
                          <Archive size={13} /> {t.isArchived ? 'Unarchive' : 'Archive'}
                        </button>
                        <button
                          className="btn btn-sm btn-danger"
                          onClick={() =>
                            setConfirmAction({
                              title: 'Delete Trip?',
                              message: `Are you sure you want to delete "${t.name}"?`,
                              confirmLabel: 'Delete',
                              onConfirm: async () => {
                                await TripRepository.softDeleteTrip(t.id, user.id);
                                setDeletedTripUndo(t);
                                await loadData();
                              },
                            })
                          }
                        >
                          <Trash2 size={13} /> Delete
                        </button>
                      </div>
                    )}
                    <span className="trip-open-hint">
                      Open Trip <ChevronRight size={14} />
                    </span>
                  </div>
                </div>
              );
            })}
          </>
        )}
        <footer className="app-footer">
          Trip Xpense &bull; Created by <strong>Dhananjay Ranate</strong>
        </footer>
      </main>

      {!isReadOnly && homeSection === 'trips' && (
        <button className="fab" onClick={openCreateModal}>
          <Plus size={18} /> New Trip
        </button>
      )}

      {showTripModal && (
        <div className="modal-backdrop" onClick={() => closeHomeModal('trip')}>
          <div className="modal-sheet" onClick={(e) => e.stopPropagation()}>
            <h3 style={{ marginTop: 0 }}>{editingTrip ? 'Edit Trip' : 'Create New Trip'}</h3>
            {formError && <p className="text-error">{formError}</p>}
            <form onSubmit={handleSaveTrip}>
              <label className="label">Trip Name *</label>
              <input
                className="field"
                value={name}
                onChange={(e) => setName(e.target.value)}
                required
              />
              <div className="grid-2">
                <div>
                  <label className="label">Currency</label>
                  <select
                    className="field"
                    value={currency}
                    onChange={(e) => setCurrency(e.target.value)}
                  >
                    {Object.entries(SUPPORTED_CURRENCIES).map(([code, sym]) => (
                      <option key={code} value={code}>
                        {code} ({sym})
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="label">Target Budget (Optional)</label>
                  <input
                    className="field"
                    type="number"
                    step="0.01"
                    value={budgetStr}
                    onChange={(e) => setBudgetStr(e.target.value)}
                    placeholder="e.g. 20000"
                  />
                </div>
              </div>
              <div className="grid-2">
                <div>
                  <label className="label">Start Date</label>
                  <input
                    className="field"
                    type="date"
                    value={startDate}
                    onChange={(e) => setStartDate(e.target.value)}
                  />
                </div>
                <div>
                  <label className="label">End Date</label>
                  <input
                    className="field"
                    type="date"
                    value={endDate}
                    onChange={(e) => setEndDate(e.target.value)}
                  />
                </div>
              </div>
              <label className="label">Description</label>
              <textarea
                className="field"
                rows={2}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
              />
              <div className="row-between">
                <button
                  type="button"
                  className="btn btn-outline"
                  onClick={() => closeHomeModal('trip')}
                >
                  Cancel
                </button>
                <button type="submit" className="btn btn-primary" disabled={isSavingTrip}>
                  {isSavingTrip
                    ? 'Saving...'
                    : editingTrip
                      ? 'Save Changes'
                      : 'Create Trip'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {confirmAction && (
        <div className="modal-backdrop" onClick={() => setConfirmAction(null)}>
          <div className="modal-sheet" onClick={(e) => e.stopPropagation()}>
            <h3 style={{ marginTop: 0 }}>{confirmAction.title}</h3>
            <p className="text-muted" style={{ fontSize: 14, marginBottom: 16 }}>
              {confirmAction.message}
            </p>
            <div className="row-between">
              <button
                type="button"
                className="btn btn-outline"
                onClick={() => setConfirmAction(null)}
              >
                Cancel
              </button>
              <button
                type="button"
                className="btn btn-danger"
                onClick={async () => {
                  const action = confirmAction.onConfirm;
                  setConfirmAction(null);
                  await action();
                }}
              >
                {confirmAction.confirmLabel}
              </button>
            </div>
          </div>
        </div>
      )}

      {showSettings && (
        <div className="modal-backdrop" onClick={() => closeHomeModal('settings')}>
          <div className="modal-sheet" onClick={(e) => e.stopPropagation()}>
            <h3 style={{ marginTop: 0 }}>Settings & Backup</h3>
            <div className="card">
              <strong>{user.displayName}</strong>
              <div className="text-muted">{user.email}</div>
              <div className="text-muted" style={{ marginTop: 4 }}>
                Mode: {user.isFirebaseBacked ? 'Firebase Cloud + IndexedDB' : 'Offline IndexedDB'}
              </div>
            </div>
            <button
              className="btn btn-outline"
              style={{ width: '100%', marginBottom: 10 }}
              onClick={handleExportBackup}
            >
              <Download size={16} /> Export Full JSON Backup
            </button>
            {!isReadOnly && (
              <label
                className="btn btn-teal"
                style={{ width: '100%', marginBottom: 10, cursor: 'pointer' }}
              >
                <Upload size={16} /> Import JSON Backup
                <input
                  type="file"
                  accept=".json,application/json"
                  style={{ display: 'none' }}
                  onChange={async (e) => {
                    const file = e.target.files?.[0];
                    if (!file) return;
                    try {
                      const text = await file.text();
                      const count = await TripRepository.importAllJson(text);
                      closeHomeModal('settings');
                      setSyncMessage(`Restored ${count} records from backup.`);
                      await loadData();
                      if (isOnline) void syncPendingQueue(true).then(() => loadData());
                    } catch (err) {
                      window.alert(
                        err instanceof Error ? err.message : 'Invalid backup JSON file.'
                      );
                    }
                  }}
                />
              </label>
            )}
            {!isReadOnly && (() => {
              const archivedTrips = trips.filter((t) => t.isArchived);
              return (
                <div className="card" style={{ marginBottom: 10 }}>
                  <strong style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 8 }}>
                    <Archive size={16} color="var(--teal)" /> Archived Trips ({archivedTrips.length})
                  </strong>
                  {archivedTrips.length === 0 ? (
                    <div className="text-muted">No archived trips.</div>
                  ) : (
                    archivedTrips.map((t) => (
                      <div
                        key={t.id}
                        className="row-between"
                        style={{
                          padding: '8px 0',
                          borderTop: '1px solid var(--border)',
                          gap: 8,
                        }}
                      >
                        <div style={{ minWidth: 0 }}>
                          <strong style={{ display: 'block', fontSize: 13 }}>{t.name}</strong>
                          <span className="text-muted">
                            {new Date(t.startDate).toLocaleDateString()} –{' '}
                            {new Date(t.endDate).toLocaleDateString()}
                          </span>
                        </div>
                        <div style={{ display: 'flex', gap: 6, flexShrink: 0 }}>
                          <button
                            type="button"
                            className="btn btn-sm btn-teal"
                            onClick={async () => {
                              await TripRepository.updateTrip(
                                t.id,
                                { isArchived: false },
                                user.id
                              );
                              await loadData();
                            }}
                          >
                            Unarchive
                          </button>
                          <button
                            type="button"
                            className="btn btn-sm btn-danger"
                            onClick={() => {
                              closeHomeModal('settings');
                              setConfirmAction({
                                title: 'Delete Trip?',
                                message: `Are you sure you want to delete "${t.name}"?`,
                                confirmLabel: 'Delete',
                                onConfirm: async () => {
                                  await TripRepository.softDeleteTrip(t.id, user.id);
                                  setDeletedTripUndo(t);
                                  await loadData();
                                },
                              });
                            }}
                          >
                            <Trash2 size={13} />
                          </button>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              );
            })()}
            {!isReadOnly && (
              <div className="card" style={{ marginBottom: 10 }}>
                <strong style={{ display: 'block', marginBottom: 8 }}>
                  Change Admin ID & Password
                </strong>
                {credStatus && (
                  <p className="text-teal" style={{ fontSize: 12, marginTop: 0 }}>
                    {credStatus}
                  </p>
                )}
                <form
                  onSubmit={async (e) => {
                    e.preventDefault();
                    setCredStatus(null);
                    try {
                      await onChangeAdminCredentials(newAdminId, newAdminPass);
                      setNewAdminId('');
                      setNewAdminPass('');
                      setCredStatus('Admin ID & Password updated!');
                    } catch (err) {
                      setCredStatus(err instanceof Error ? err.message : String(err));
                    }
                  }}
                >
                  <label className="label">New Admin ID</label>
                  <input
                    className="field"
                    value={newAdminId}
                    onChange={(e) => setNewAdminId(e.target.value)}
                    placeholder="Enter new Admin ID"
                    required
                  />
                  <label className="label">New Password</label>
                  <div style={{ position: 'relative', marginBottom: 10 }}>
                    <input
                      className="field"
                      type={showNewAdminPass ? 'text' : 'password'}
                      value={newAdminPass}
                      onChange={(e) => setNewAdminPass(e.target.value)}
                      placeholder="Minimum 4 characters"
                      minLength={4}
                      required
                      style={{ marginBottom: 0, paddingRight: 42 }}
                    />
                    <button
                      type="button"
                      onClick={() => setShowNewAdminPass((v) => !v)}
                      title={showNewAdminPass ? 'Hide password' : 'Show password'}
                      style={{
                        position: 'absolute',
                        right: 8,
                        top: '50%',
                        transform: 'translateY(-50%)',
                        background: 'none',
                        border: 'none',
                        color: 'var(--text-muted)',
                        cursor: 'pointer',
                        display: 'inline-flex',
                        padding: 4,
                      }}
                    >
                      {showNewAdminPass ? <EyeOff size={18} /> : <Eye size={18} />}
                    </button>
                  </div>
                  <button type="submit" className="btn btn-primary" style={{ width: '100%' }}>
                    Update Admin Credentials
                  </button>
                </form>
              </div>
            )}
            <button
              className="btn btn-primary"
              style={{ width: '100%' }}
              onClick={() => closeHomeModal('settings')}
            >
              Close
            </button>
          </div>
        </div>
      )}

      {showAdminModal && (
        <div className="modal-backdrop" onClick={() => closeHomeModal('admin')}>
          <div className="modal-sheet" onClick={(e) => e.stopPropagation()}>
            <h3 style={{ marginTop: 0 }}>Admin Login</h3>
            <p className="text-muted">
              Enter Admin ID & Password to create, edit, or delete trips and expenses.
            </p>
            {adminError && <p className="text-error">{adminError}</p>}
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                setAdminError(null);
                const ok = await onAdminLogin(adminId, adminPass);
                if (ok) {
                  closeHomeModal('admin');
                } else {
                  setAdminError('Invalid Admin ID or Password.');
                }
              }}
            >
              <label className="label">Admin ID</label>
              <input
                className="field"
                value={adminId}
                onChange={(e) => setAdminId(e.target.value)}
                placeholder="Enter Admin ID"
                required
              />
              <label className="label">Password</label>
              <div style={{ position: 'relative', marginBottom: 10 }}>
                <input
                  className="field"
                  type={showAdminPass ? 'text' : 'password'}
                  value={adminPass}
                  onChange={(e) => setAdminPass(e.target.value)}
                  placeholder="Enter Password"
                  required
                  style={{ marginBottom: 0, paddingRight: 42 }}
                />
                <button
                  type="button"
                  onClick={() => setShowAdminPass((v) => !v)}
                  title={showAdminPass ? 'Hide password' : 'Show password'}
                  style={{
                    position: 'absolute',
                    right: 8,
                    top: '50%',
                    transform: 'translateY(-50%)',
                    background: 'none',
                    border: 'none',
                    color: 'var(--text-muted)',
                    cursor: 'pointer',
                    display: 'inline-flex',
                    padding: 4,
                  }}
                >
                  {showAdminPass ? <EyeOff size={18} /> : <Eye size={18} />}
                </button>
              </div>
              <div className="row-between">
                <button
                  type="button"
                  className="btn btn-outline"
                  onClick={() => closeHomeModal('admin')}
                >
                  Cancel
                </button>
                <button type="submit" className="btn btn-primary">
                  <Unlock size={16} /> Unlock Admin
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
