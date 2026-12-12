import React, { useEffect, useState } from 'react';
import {
  Archive,
  Cloud,
  CloudOff,
  Download,
  Edit3,
  Lock,
  LogOut,
  Moon,
  Plus,
  RefreshCw,
  Settings,
  Sun,
  Trash2,
  Unlock,
  Upload,
} from 'lucide-react';
import { TripRepository } from '../data/tripRepository';
import { computeMemberSummaries, computeTripSummary } from '../domain/financialEngine';
import { syncPendingQueue } from '../services/firebaseSync';
import type { AppUser, Trip, TripStatus } from '../types/models';
import { formatCurrency, parseToPaise, SUPPORTED_CURRENCIES, toEditableAmount } from '../utils/currency';
import { BudgetPlannerView } from './BudgetPlannerView';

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
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<TripStatus | 'all'>('all');
  const [showArchived, setShowArchived] = useState(false);
  const [showBudgetPlanner, setShowBudgetPlanner] = useState(false);
  const [pendingSync, setPendingSync] = useState(0);
  const [syncMessage, setSyncMessage] = useState<string | null>(null);
  const [deletedTripUndo, setDeletedTripUndo] = useState<Trip | null>(null);

  const [showTripModal, setShowTripModal] = useState(false);
  const [editingTrip, setEditingTrip] = useState<Trip | null>(null);
  const [showSettings, setShowSettings] = useState(false);
  const [showAdminModal, setShowAdminModal] = useState(false);
  const [adminId, setAdminId] = useState('');
  const [adminPass, setAdminPass] = useState('');
  const [adminError, setAdminError] = useState<string | null>(null);
  const [newAdminId, setNewAdminId] = useState('');
  const [newAdminPass, setNewAdminPass] = useState('');
  const [credStatus, setCredStatus] = useState<string | null>(null);

  // Form states
  const [name, setName] = useState('');
  const [destination, setDestination] = useState('');
  const [startDate, setStartDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [endDate, setEndDate] = useState(() =>
    new Date(Date.now() + 3 * 86400000).toISOString().slice(0, 10)
  );
  const [currency, setCurrency] = useState('INR');
  const [budgetStr, setBudgetStr] = useState('');
  const [description, setDescription] = useState('');
  const [formError, setFormError] = useState<string | null>(null);

  const loadData = async () => {
    const list = await TripRepository.getTrips();
    setTrips(list);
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
    setDestination('');
    setStartDate(new Date().toISOString().slice(0, 10));
    setEndDate(new Date(Date.now() + 3 * 86400000).toISOString().slice(0, 10));
    setCurrency('INR');
    setBudgetStr('');
    setDescription('');
    setFormError(null);
    setShowTripModal(true);
  };

  const openEditModal = (t: Trip) => {
    setEditingTrip(t);
    setName(t.name);
    setDestination(t.destination);
    setStartDate(new Date(t.startDate).toISOString().slice(0, 10));
    setEndDate(new Date(t.endDate).toISOString().slice(0, 10));
    setCurrency(t.currency);
    setBudgetStr(t.budgetPaise ? toEditableAmount(t.budgetPaise) : '');
    setDescription(t.description);
    setFormError(null);
    setShowTripModal(true);
  };

  const handleSaveTrip = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    try {
      const budgetPaise = budgetStr.trim() ? parseToPaise(budgetStr) : undefined;
      const startMs = new Date(startDate).getTime();
      const endMs = new Date(endDate).getTime();
      if (editingTrip) {
        await TripRepository.updateTrip(
          editingTrip.id,
          {
            name,
            destination,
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
          destination,
          startDate: startMs,
          endDate: endMs,
          description,
          currency,
          budgetPaise,
          createdByUserId: user.id,
          creatorName: user.displayName,
        });
      }
      setShowTripModal(false);
      await loadData();
      if (isOnline) {
        void syncPendingQueue(true).then(() => loadData());
      }
    } catch (err) {
      setFormError(err instanceof Error ? err.message : String(err));
    }
  };

  const filtered = trips.filter((t) => {
    if (t.isArchived !== showArchived) return false;
    if (statusFilter !== 'all' && t.status !== statusFilter) return false;
    if (search.trim()) {
      const q = search.toLowerCase();
      return t.name.toLowerCase().includes(q) || t.destination.toLowerCase().includes(q);
    }
    return true;
  });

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
      <header className="top-bar">
        <div className="top-bar-title">
          <h1>Trip Xpense</h1>
          <span>Plan Together. Spend Smarter. Settle Easier.</span>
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
          <button className="icon-btn" onClick={() => setShowSettings(true)} title="Settings">
            <Settings size={18} />
          </button>
          {isReadOnly ? (
            <button
              className="icon-btn"
              onClick={() => {
                setAdminId('');
                setAdminPass('');
                setAdminError(null);
                setShowAdminModal(true);
              }}
              title="Admin Login"
            >
              <Lock size={18} />
            </button>
          ) : (
            <button
              className="icon-btn"
              onClick={onAdminLogout}
              title="Admin Logout (Lock to View-Only)"
            >
              <LogOut size={18} />
            </button>
          )}
        </div>
      </header>

      <div className={`status-banner ${isOnline ? 'online' : 'offline'}`}>
        <span>
          {isReadOnly ? 'View-Only Mode' : 'Admin Mode'} •{' '}
          {isOnline
            ? `Online (${pendingSync} pending)`
            : `Offline (${pendingSync} queued)`}
        </span>
        <div style={{ display: 'flex', gap: 6 }}>
          {isReadOnly && (
            <button
              className="btn btn-sm btn-primary"
              onClick={() => {
                setAdminId('');
                setAdminPass('');
                setAdminError(null);
                setShowAdminModal(true);
              }}
            >
              <Unlock size={12} /> Admin
            </button>
          )}
          <button className="btn btn-sm btn-outline" onClick={handleSync}>
            <RefreshCw size={12} /> Sync
          </button>
        </div>
      </div>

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
        <div
          className="grid-2"
          style={{ marginBottom: 12 }}
        >
          <button
            type="button"
            className={`btn ${!showBudgetPlanner ? 'btn-primary' : 'btn-outline'}`}
            onClick={() => setShowBudgetPlanner(false)}
          >
            Trips ({trips.filter((t) => !t.isArchived).length})
          </button>
          <button
            type="button"
            className={`btn ${showBudgetPlanner ? 'btn-teal' : 'btn-outline'}`}
            onClick={() => setShowBudgetPlanner(true)}
          >
            Budget Planner (All Members)
          </button>
        </div>

        {!showBudgetPlanner && (
          <>
            <input
              className="field"
              placeholder="Search trips by name or destination..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />

            <div className="chip-row">
              {(['all', 'upcoming', 'ongoing', 'completed', 'settled'] as const).map((s) => (
                <button
                  key={s}
                  className={`chip ${statusFilter === s && !showArchived ? 'active' : ''}`}
                  onClick={() => {
                    setStatusFilter(s);
                    setShowArchived(false);
                  }}
                >
                  {s === 'all' ? 'All' : s.charAt(0).toUpperCase() + s.slice(1)}
                </button>
              ))}
              <button
                className={`chip ${showArchived ? 'active' : ''}`}
                onClick={() => setShowArchived(!showArchived)}
              >
                Archived
              </button>
            </div>
          </>
        )}

        {showBudgetPlanner ? (
          <BudgetPlannerView isReadOnly={false} isOnline={isOnline} />
        ) : filtered.length === 0 ? (
          <div className="card" style={{ textAlign: 'center', padding: 36 }}>
            <h3 style={{ margin: '0 0 6px' }}>No trips yet</h3>
            <p className="text-muted">
              Tap "New Trip" to manage group funds, cash/online balances, and settlements.
            </p>
          </div>
        ) : (
          filtered.map((t) => {
            const sum = summaries[t.id];
            return (
              <div
                key={t.id}
                className="card"
                style={{ cursor: 'pointer' }}
                onClick={() => onOpenTrip(t)}
              >
                <div className="row-between">
                  <div>
                    <strong style={{ fontSize: 16 }}>{t.name}</strong>
                    <div className="text-muted">
                      {t.destination} • {new Date(t.startDate).toLocaleDateString()} –{' '}
                      {new Date(t.endDate).toLocaleDateString()}
                    </div>
                  </div>
                  <span className="chip active">{t.status.toUpperCase()}</span>
                </div>

                <div
                  className="row-between"
                  style={{ marginTop: 12, paddingTop: 10, borderTop: '1px solid var(--border)' }}
                >
                  <div>
                    <div className="text-muted">Group Fund</div>
                    <strong>
                      {formatCurrency(sum?.totalContributionsPaise ?? 0, t.currency)}
                    </strong>
                  </div>
                  <div>
                    <div className="text-muted">Expenses</div>
                    <strong>{formatCurrency(sum?.totalExpensesPaise ?? 0, t.currency)}</strong>
                  </div>
                  <div>
                    <div className="text-muted">Remaining</div>
                    <strong className="text-teal">
                      {formatCurrency(sum?.remainingGroupFundPaise ?? 0, t.currency)}
                    </strong>
                  </div>
                </div>

                {!isReadOnly && (
                  <div
                    style={{ display: 'flex', gap: 8, marginTop: 10 }}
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
                      onClick={async () => {
                        await TripRepository.softDeleteTrip(t.id, user.id);
                        setDeletedTripUndo(t);
                        await loadData();
                      }}
                    >
                      <Trash2 size={13} /> Delete
                    </button>
                  </div>
                )}
              </div>
            );
          })
        )}
      </main>

      {!isReadOnly && !showBudgetPlanner && (
        <button className="fab" onClick={openCreateModal}>
          <Plus size={18} /> New Trip
        </button>
      )}

      {showTripModal && (
        <div className="modal-backdrop" onClick={() => setShowTripModal(false)}>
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
              <label className="label">Destination *</label>
              <input
                className="field"
                value={destination}
                onChange={(e) => setDestination(e.target.value)}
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
                  onClick={() => setShowTripModal(false)}
                >
                  Cancel
                </button>
                <button type="submit" className="btn btn-primary">
                  {editingTrip ? 'Save Changes' : 'Create Trip'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {showSettings && (
        <div className="modal-backdrop" onClick={() => setShowSettings(false)}>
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
                      setShowSettings(false);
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
                  <input
                    className="field"
                    type="password"
                    value={newAdminPass}
                    onChange={(e) => setNewAdminPass(e.target.value)}
                    placeholder="Minimum 4 characters"
                    minLength={4}
                    required
                  />
                  <button type="submit" className="btn btn-primary" style={{ width: '100%' }}>
                    Update Admin Credentials
                  </button>
                </form>
              </div>
            )}
            <button
              className="btn btn-primary"
              style={{ width: '100%' }}
              onClick={() => setShowSettings(false)}
            >
              Close
            </button>
          </div>
        </div>
      )}

      {showAdminModal && (
        <div className="modal-backdrop" onClick={() => setShowAdminModal(false)}>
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
                  setShowAdminModal(false);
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
              <input
                className="field"
                type="password"
                value={adminPass}
                onChange={(e) => setAdminPass(e.target.value)}
                placeholder="Enter Password"
                required
              />
              <div className="row-between">
                <button
                  type="button"
                  className="btn btn-outline"
                  onClick={() => setShowAdminModal(false)}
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
