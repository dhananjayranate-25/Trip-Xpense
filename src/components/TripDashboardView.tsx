import React, { useEffect, useState } from 'react';
import {
  ArrowLeft,
  ArrowLeftRight,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  Edit3,
  Eye,
  FileDown,
  Handshake,
  Info,
  Plus,
  Receipt,
  Share2,
  Trash2,
  UserMinus,
  UserPlus,
} from 'lucide-react';
import { TripRepository } from '../data/tripRepository';
import {
  computeMemberSummaries,
  computeTripSummary,
  optimizeSettlements,
} from '../domain/financialEngine';
import {
  customSplit,
  equalSplit,
  percentageSplit,
  unequalWeightSplit,
  type SplitAllocation,
} from '../domain/splitCalculator';
import { exportCompleteTripPdf } from '../services/pdfReports';
import { syncPendingQueue } from '../services/firebaseSync';
import {
  CURRENT_ROUTE_VERSION,
  cacheSelectedPlace,
  computeShortestRoute,
  formatDuration,
  recalculateRouteFuel,
  switchRouteOption,
  type RoutePreference,
} from '../services/routePlanner';
import { LocationSearchInput } from './LocationSearchInput';
import { RouteMap } from './RouteMap';
import { RouteSummaryDetails } from './RouteSummaryDetails';
import type {
  Account,
  AccountTransaction,
  AuditLog,
  Contribution,
  Expense,
  ExpenseCategory,
  ExpenseSplit,
  MemberRole,
  PaymentMethod,
  PaymentSource,
  ReceiptRecord,
  Settlement,
  SplitMethod,
  Trip,
  TripMember,
  TripStatus,
} from '../types/models';
import { formatCurrency, parseToPaise, toEditableAmount } from '../utils/currency';
import { getCurrentHistoryState, pushAppHistory } from '../utils/navigationHistory';
import { CategoryDonutChart, DailyTrendChart, MemberBarChart } from './Charts';
import { MemberDashboardView } from './MemberDashboardView';
import { NotepadPanel } from './NotepadPanel';

const CATEGORIES: ExpenseCategory[] = [
  'hotel',
  'food',
  'petrol',
  'auto',
  'bus',
  'train',
  'flight',
  'shopping',
  'activities',
  'tickets',
  'parking',
  'medical',
  'other',
];

const PAYMENT_METHODS: { value: PaymentMethod; label: string }[] = [
  { value: 'cash', label: 'Cash' },
  { value: 'gpay', label: 'Google Pay' },
  { value: 'phonepe', label: 'PhonePe' },
  { value: 'paytm', label: 'Paytm' },
  { value: 'bank_transfer', label: 'Bank Transfer' },
  { value: 'card', label: 'Card' },
  { value: 'other', label: 'Other' },
];

export const TripDashboardView: React.FC<{
  tripId: string;
  initialTrip?: Trip;
  userId: string;
  isReadOnly?: boolean;
  onBack: () => void;
}> = ({ tripId, initialTrip, userId, isReadOnly = false, onBack }) => {
  const [tab, setTab] = useState<
    'overview' | 'expenses' | 'funds' | 'settlements' | 'analytics' | 'planner' | 'notepad'
  >(() => {
    const t = new URLSearchParams(window.location.search).get('tab');
    if (
      t === 'expenses' ||
      t === 'funds' ||
      t === 'settlements' ||
      t === 'analytics' ||
      t === 'planner' ||
      t === 'notepad'
    ) {
      return t;
    }
    return 'overview';
  });
  const [trip, setTrip] = useState<Trip | null>(initialTrip ?? null);
  const [members, setMembers] = useState<TripMember[]>([]);
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [contributions, setContributions] = useState<Contribution[]>([]);
  const [transactions, setTransactions] = useState<AccountTransaction[]>([]);
  const [expenses, setExpenses] = useState<Expense[]>([]);
  const [splits, setSplits] = useState<ExpenseSplit[]>([]);
  const [settlements, setSettlements] = useState<Settlement[]>([]);
  const [receipts, setReceipts] = useState<ReceiptRecord[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLog[]>([]);

  const [selectedMemberId, setSelectedMemberId] = useState<string | null>(() => {
    return new URLSearchParams(window.location.search).get('member');
  });

  type TripTab =
    | 'overview'
    | 'expenses'
    | 'funds'
    | 'settlements'
    | 'analytics'
    | 'planner'
    | 'notepad';
  type TripModal = 'add_member' | 'add_contrib' | 'transfer' | 'add_expense' | 'settle' | 'receipt';
  const ignoringPopModalRef = React.useRef(false);

  useEffect(() => {
    const onPopState = () => {
      const params = new URLSearchParams(window.location.search);
      const t = params.get('tab');
      if (
        t === 'expenses' ||
        t === 'funds' ||
        t === 'settlements' ||
        t === 'analytics' ||
        t === 'planner' ||
        t === 'notepad'
      ) {
        setTab(t);
      } else {
        setTab('overview');
      }
      setSelectedMemberId(params.get('member'));
      if (ignoringPopModalRef.current) {
        ignoringPopModalRef.current = false;
        return;
      }
      const modalName = getCurrentHistoryState().modal;
      if (
        modalName === 'add_member' ||
        modalName === 'add_contrib' ||
        modalName === 'transfer' ||
        modalName === 'add_expense' ||
        modalName === 'settle' ||
        modalName === 'receipt'
      ) {
        setModal(modalName);
      } else {
        setModal(null);
      }
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  const navigateTab = (nextTab: TripTab) => {
    if (nextTab === tab && !selectedMemberId) return;
    setTab(nextTab);
    setSelectedMemberId(null);
    const params = new URLSearchParams(window.location.search);
    params.set('trip', tripId);
    params.set('tab', nextTab);
    params.delete('member');
    pushAppHistory(
      { view: 'trip', tripId, tab: nextTab, memberId: null },
      `?${params.toString()}`
    );
  };

  const openMember = (memberId: string) => {
    setSelectedMemberId(memberId);
    const params = new URLSearchParams(window.location.search);
    params.set('trip', tripId);
    params.set('tab', tab);
    params.set('member', memberId);
    pushAppHistory(
      { view: 'trip', tripId, tab, memberId },
      `?${params.toString()}`
    );
  };

  const closeMember = () => {
    const current = getCurrentHistoryState();
    if (current.memberId && current.appDepth > 0) {
      window.history.back();
      return;
    }
    setSelectedMemberId(null);
    const params = new URLSearchParams(window.location.search);
    params.delete('member');
    window.history.replaceState(current, '', `?${params.toString()}`);
  };

  const openModal = (name: TripModal) => {
    setModal(name);
    if (getCurrentHistoryState().modal !== name) {
      pushAppHistory({
        view: 'trip',
        tripId,
        tab,
        memberId: selectedMemberId,
        modal: name,
      });
    }
  };

  const closeModal = () => {
    const current = getCurrentHistoryState();
    setModal(null);
    if (current.modal) {
      ignoringPopModalRef.current = true;
      window.history.back();
    }
  };
  const [expenseSearch, setExpenseSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<ExpenseCategory | 'all'>('all');
  const [memberFilter, setMemberFilter] = useState<string>('all');
  const [dateFilter, setDateFilter] = useState<string>('');
  const [expandedExpenseSplitId, setExpandedExpenseSplitId] = useState<string | null>(null);
  const [deletedExpenseUndo, setDeletedExpenseUndo] = useState<Expense | null>(null);

  // Modals
  const [modal, setModal] = useState<
    null | 'add_member' | 'add_contrib' | 'transfer' | 'add_expense' | 'settle' | 'receipt'
  >(null);
  const [modalError, setModalError] = useState<string | null>(null);
  const [confirmAction, setConfirmAction] = useState<{
    title: string;
    message: string;
    confirmLabel: string;
    onConfirm: () => Promise<void>;
  } | null>(null);
  const [activeReceipt, setActiveReceipt] = useState<ReceiptRecord | null>(null);

  // Add / Edit Member state
  const [editingMemberId, setEditingMemberId] = useState<string | null>(null);
  const [mName, setMName] = useState('');
  const [mPhone, setMPhone] = useState('');
  const [mRole, setMRole] = useState<MemberRole>('member');
  const [mInitAmt, setMInitAmt] = useState('0');
  const [mInitMethod, setMInitMethod] = useState<PaymentMethod>('cash');

  // Add / Edit Expense state
  const [editingExpenseId, setEditingExpenseId] = useState<string | null>(null);

  // Add / Edit Contribution state
  const [editingContributionId, setEditingContributionId] = useState<string | null>(null);
  const [cMemberId, setCMemberId] = useState('');
  const [cAmount, setCAmount] = useState('');
  const [cMethod, setCMethod] = useState<PaymentMethod>('gpay');
  const [cDesc, setCDesc] = useState('Extra Contribution');

  // Cash & Online direct balance state
  const [cashInput, setCashInput] = useState('');
  const [onlineInput, setOnlineInput] = useState('');

  // Add Expense state
  const [eTitle, setETitle] = useState('');
  const [eAmount, setEAmount] = useState('');
  const [eCategory, setECategory] = useState<ExpenseCategory>('');
  const [eDate, setEDate] = useState(() => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  });
  const [editingExpenseOriginalDate, setEditingExpenseOriginalDate] = useState<number | null>(null);
  const [eSource, setESource] = useState<PaymentSource | 'multi_payer'>('common_fund');
  const [eMethod, setEMethod] = useState<PaymentMethod>('cash');
  const [ePaidBy, setEPaidBy] = useState('');
  const [ePayerAmounts, setEPayerAmounts] = useState<Record<string, string>>({});
  const [eSplitMethod, setESplitMethod] = useState<SplitMethod>('equal');
  const [eSelectedMembers, setESelectedMembers] = useState<string[]>([]);
  const [eCustomInputs, setECustomInputs] = useState<Record<string, string>>({});
  const [eReceiptFile, setEReceiptFile] = useState<{
    fileName: string;
    mimeType: string;
    dataBlob: Blob;
    dataUrl: string;
  } | null>(null);

  // Budget Planner state
  const [editingPlannedId, setEditingPlannedId] = useState<string | null>(null);
  const [pTitle, setPTitle] = useState('');
  const [pAmount, setPAmount] = useState('');
  const [pPeople, setPPeople] = useState('');
  const [pIsPerPerson, setPIsPerPerson] = useState(false);

  // Trip Route Planner state
  const [trStart, setTrStart] = useState('');
  const [trStopInput, setTrStopInput] = useState('');
  const [trStops, setTrStops] = useState<string[]>([]);
  const [trReturn, setTrReturn] = useState(false);
  const [trMileage, setTrMileage] = useState('18');
  const [trPetrolPrice, setTrPetrolPrice] = useState('112');
  const [trLoading, setTrLoading] = useState(false);
  const [trError, setTrError] = useState<string | null>(null);
  const [trPreference, setTrPreference] = useState<RoutePreference>('shortest');
  const [showTrQuickKmCalc, setShowTrQuickKmCalc] = useState(false);
  const [trManualKm, setTrManualKm] = useState('');

  // Settle state
  const [sCustomMode, setSCustomMode] = useState(false);
  const [sFromId, setSFromId] = useState('');
  const [sToId, setSToId] = useState('');
  const [sAmount, setSAmount] = useState('');
  const [sMethod, setSMethod] = useState<PaymentMethod>('gpay');

  // Adjust payers on above balances state
  const [adjOtherPayers, setAdjOtherPayers] = useState<Record<string, string>>({});
  const [showOptimizedSuggestions, setShowOptimizedSuggestions] = useState(false);
  const [showMultiPayerSplit, setShowMultiPayerSplit] = useState(false);

  const loadBundle = async (withBackgroundSync = true) => {
    const b = await TripRepository.getTripBundle(tripId);
    setTrip(b.trip ?? null);
    setMembers(b.members);
    setAccounts(b.accounts);
    setContributions(b.contributions);
    setTransactions(b.transactions);
    setExpenses(b.expenses);
    setSplits(b.splits);
    setSettlements(b.settlements);
    setReceipts(b.receipts);
    setAuditLogs(b.auditLogs);
    if (b.trip?.plannedRoutePlan && !trStart) {
      const rp = b.trip.plannedRoutePlan;
      setTrStart(rp.startSpot);
      setTrStops(rp.stops);
      setTrReturn(rp.returnToStart);
      setTrMileage(String(rp.mileageKmPerL));
      setTrPetrolPrice(String(rp.petrolPricePerL));
    }

    if (withBackgroundSync && typeof navigator !== 'undefined' && navigator.onLine) {
      void syncPendingQueue(true).then(async (res) => {
        if (res.syncedCount > 0) {
          const fresh = await TripRepository.getTripBundle(tripId);
          setTrip(fresh.trip ?? null);
          setMembers(fresh.members);
          setAccounts(fresh.accounts);
          setContributions(fresh.contributions);
          setTransactions(fresh.transactions);
          setExpenses(fresh.expenses);
          setSplits(fresh.splits);
          setSettlements(fresh.settlements);
          setReceipts(fresh.receipts);
          setAuditLogs(fresh.auditLogs);
        }
      });
    }
  };

  useEffect(() => {
    void loadBundle(true);
  }, [tripId]);

  if (!trip) {
    return (
      <div className="app-shell">
        <header className="top-bar">
          <button className="icon-btn" onClick={onBack}>
            <ArrowLeft size={20} />
          </button>
          <h1>Loading trip...</h1>
        </header>
      </div>
    );
  }

  const activeMembers = members.filter((m) => m.isActive);
  const hasOwner = activeMembers.some((m) => m.role === 'owner');
  const hasAdmin = activeMembers.some((m) => m.role === 'admin');
  const memberSummaries = computeMemberSummaries({
    members,
    contributions,
    expenses,
    splits,
    settlements,
  });
  const summary = computeTripSummary({
    contributions,
    expenses,
    accounts,
    transactions,
    memberSummaries,
    manualCashPaise: trip?.manualCashPaise,
    manualOnlinePaise: trip?.manualOnlinePaise,
    manualCashOnlineSetAt: trip?.manualCashOnlineSetAt,
  });
  const suggestions = optimizeSettlements(memberSummaries);
  const memberNameById = Object.fromEntries(members.map((m) => [m.id, m.fullName]));
  const receiptById = Object.fromEntries(receipts.map((r) => [r.id, r]));

  if (selectedMemberId) {
    const ms = memberSummaries.find((m) => m.memberId === selectedMemberId);
    if (ms) {
      return (
        <MemberDashboardView
          trip={trip}
          member={ms}
          contributions={contributions}
          expenses={expenses}
          splits={splits}
          memberNameById={memberNameById}
          onBack={closeMember}
        />
      );
    }
  }

  const usedCategories = Array.from(
    new Set(
      expenses
        .map((e) => e.category.trim().toLowerCase())
        .filter((c) => c.length > 0)
    )
  );
  const canEdit = !isReadOnly && !trip.isLocked;
  const cur = trip.currency;
  const budgetRatio =
    trip.budgetPaise && trip.budgetPaise > 0
      ? Math.min(1.5, summary.totalExpensesPaise / trip.budgetPaise)
      : null;

  const filteredExpenses = expenses.filter((e) => {
    if (categoryFilter !== 'all' && e.category !== categoryFilter) return false;
    if (memberFilter !== 'all' && e.paidByMemberId !== memberFilter) return false;
    if (dateFilter) {
      const expDay = new Date(e.expenseDate).toISOString().slice(0, 10);
      if (expDay !== dateFilter) return false;
    }
    if (expenseSearch.trim() && !e.title.toLowerCase().includes(expenseSearch.toLowerCase())) {
      return false;
    }
    return true;
  });

  const toLocalDateInput = (ms: number): string => {
    const d = new Date(ms);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  };

  const parseDateInputToMs = (dateStr: string, referenceMs: number): number => {
    const parts = dateStr.split('-').map(Number);
    if (parts.length !== 3 || parts.some((n) => !Number.isFinite(n))) {
      return referenceMs;
    }
    const [year, month, day] = parts;
    const ref = new Date(referenceMs);
    return new Date(
      year,
      month - 1,
      day,
      ref.getHours(),
      ref.getMinutes(),
      ref.getSeconds(),
      ref.getMilliseconds()
    ).getTime();
  };

  const openExpenseModal = () => {
    if (activeMembers.length === 0) return;
    setEditingExpenseId(null);
    setEditingExpenseOriginalDate(null);
    setETitle('');
    setEAmount('');
    setECategory('');
    setEDate(toLocalDateInput(Date.now()));
    setESource('common_fund');
    setEMethod('cash');
    setEPaidBy(activeMembers[0].id);
    setEPayerAmounts({});
    setESplitMethod('equal');
    setESelectedMembers(activeMembers.map((m) => m.id));
    setECustomInputs({});
    setEReceiptFile(null);
    setModalError(null);
    openModal('add_expense');
  };

  const openEditExpenseModal = (exp: Expense) => {
    setEditingExpenseId(exp.id);
    setEditingExpenseOriginalDate(exp.expenseDate);
    setETitle(exp.title);
    setEAmount(toEditableAmount(exp.amountPaise));
    setECategory(exp.category);
    setEDate(toLocalDateInput(exp.expenseDate));
    setESource(exp.paymentSource);
    setEMethod(exp.paymentMethod);
    setEPaidBy(exp.paidByMemberId ?? activeMembers[0]?.id ?? '');
    setEPayerAmounts({});
    setESplitMethod(exp.splitMethod);
    const expSplits = splits.filter((s) => s.expenseId === exp.id);
    setESelectedMembers(expSplits.map((s) => s.memberId));
    setECustomInputs(
      Object.fromEntries(expSplits.map((s) => [s.memberId, toEditableAmount(s.sharePaise)]))
    );
    setEReceiptFile(null);
    setModalError(null);
    openModal('add_expense');
  };

  const handleReceiptPick = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      setEReceiptFile({
        fileName: file.name,
        mimeType: file.type || 'image/jpeg',
        dataBlob: file,
        dataUrl: String(reader.result),
      });
    };
    reader.readAsDataURL(file);
  };

  const handleSaveExpense = async (ev: React.FormEvent) => {
    ev.preventDefault();
    setModalError(null);
    try {
      const totalPaise = parseToPaise(eAmount);
      let computedSplits: SplitAllocation[];
      if (eSplitMethod === 'equal') {
        computedSplits = equalSplit(
          totalPaise,
          activeMembers.map((m) => m.id)
        );
      } else if (eSplitMethod === 'selected_members') {
        computedSplits = equalSplit(totalPaise, eSelectedMembers);
      } else if (eSplitMethod === 'custom') {
        const map: Record<string, number> = {};
        for (const m of activeMembers) {
          const val = eCustomInputs[m.id]?.trim();
          map[m.id] = val ? parseToPaise(val) : 0;
        }
        computedSplits = customSplit(totalPaise, map);
      } else if (eSplitMethod === 'percentage') {
        const map: Record<string, number> = {};
        for (const m of activeMembers) {
          const pct = Number.parseFloat(eCustomInputs[m.id] || '0');
          map[m.id] = Math.round(pct * 100);
        }
        computedSplits = percentageSplit(totalPaise, map);
      } else {
        const map: Record<string, number> = {};
        for (const m of activeMembers) {
          map[m.id] = Number.parseInt(eCustomInputs[m.id] || '0', 10) || 0;
        }
        computedSplits = unequalWeightSplit(totalPaise, map);
      }

      if (editingExpenseId) {
        if (eSource === 'multi_payer') {
          throw new Error('Select Common Group Fund or Personal Member when editing an expense.');
        }
        const originalDateStr =
          editingExpenseOriginalDate !== null ? toLocalDateInput(editingExpenseOriginalDate) : '';
        const updatedDateMs =
          editingExpenseOriginalDate !== null && eDate === originalDateStr
            ? editingExpenseOriginalDate
            : parseDateInputToMs(eDate, editingExpenseOriginalDate ?? Date.now());
        await TripRepository.updateExpense({
          tripId: trip.id,
          expenseId: editingExpenseId,
          title: eTitle,
          category: eCategory.trim().toLowerCase(),
          amountPaise: totalPaise,
          paymentMethod: eMethod,
          paymentSource: eSource,
          paidByMemberId: eSource === 'personal_member' ? ePaidBy : undefined,
          splitMethod: eSplitMethod,
          splits: computedSplits,
          expenseDate: updatedDateMs,
          actorUserId: userId,
        });
      } else if (eSource === 'multi_payer') {
        const payers = activeMembers
          .map((m) => ({
            memberId: m.id,
            amountPaise: ePayerAmounts[m.id]?.trim() ? parseToPaise(ePayerAmounts[m.id]) : 0,
          }))
          .filter((p) => p.amountPaise > 0);

        if (payers.length === 0) {
          throw new Error('Enter the paid amount for at least one member.');
        }
        const paidSum = payers.reduce((acc, p) => acc + p.amountPaise, 0);
        if (paidSum !== totalPaise) {
          throw new Error(
            `Payers total (${formatCurrency(paidSum, cur)}) must equal bill amount (${formatCurrency(totalPaise, cur)}).`
          );
        }

        const now = Date.now();
        const chosenDateMs = eDate === toLocalDateInput(now) ? now : parseDateInputToMs(eDate, now);
        const dup = await TripRepository.hasPotentialDuplicateExpense(
          trip.id,
          eTitle,
          totalPaise,
          chosenDateMs
        );
        if (dup && !window.confirm('A similar expense was recently recorded. Save anyway?')) {
          return;
        }

        const weightMap = Object.fromEntries(computedSplits.map((s) => [s.memberId, s.sharePaise]));
        for (const p of payers) {
          const payerSplits =
            payers.length === 1
              ? computedSplits
              : unequalWeightSplit(p.amountPaise, weightMap);
          const payerLabel =
            payers.length === 1
              ? eTitle.trim()
              : `${eTitle.trim()} (${memberNameById[p.memberId] ?? 'Member'})`;
          await TripRepository.addExpense({
            tripId: trip.id,
            title: payerLabel,
            category: eCategory.trim().toLowerCase(),
            amountPaise: p.amountPaise,
            paymentMethod: eMethod,
            paymentSource: 'personal_member',
            paidByMemberId: p.memberId,
            splitMethod: payers.length === 1 ? eSplitMethod : 'custom',
            splits: payerSplits,
            expenseDate: chosenDateMs,
            receiptFile: eReceiptFile ?? undefined,
            actorUserId: userId,
          });
        }
      } else {
        const now = Date.now();
        const chosenDateMs = eDate === toLocalDateInput(now) ? now : parseDateInputToMs(eDate, now);
        const dup = await TripRepository.hasPotentialDuplicateExpense(
          trip.id,
          eTitle,
          totalPaise,
          chosenDateMs
        );
        if (dup && !window.confirm('A similar expense was recently recorded. Save anyway?')) {
          return;
        }

        await TripRepository.addExpense({
          tripId: trip.id,
          title: eTitle,
          category: eCategory.trim().toLowerCase(),
          amountPaise: totalPaise,
          paymentMethod: eMethod,
          paymentSource: eSource,
          paidByMemberId: eSource === 'personal_member' ? ePaidBy : undefined,
          splitMethod: eSplitMethod,
          splits: computedSplits,
          expenseDate: chosenDateMs,
          receiptFile: eReceiptFile ?? undefined,
          actorUserId: userId,
        });
      }

      closeModal();
      await loadBundle();
    } catch (err) {
      setModalError(err instanceof Error ? err.message : String(err));
    }
  };

  return (
    <div className="app-shell">
      <header className="top-bar">
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
          <button className="icon-btn" onClick={onBack} aria-label="Back">
            <ArrowLeft size={20} />
          </button>
          <div className="top-bar-title">
            <h1>{trip.name}</h1>
            <span>
              {trip.destination ? `${trip.destination} • ` : ''}
              {trip.status.toUpperCase()}
            </span>
          </div>
        </div>
        <div className="top-actions">
          {!isReadOnly && (
            <select
              aria-label="Trip Status"
              value={trip.status}
              onChange={async (e) => {
                await TripRepository.updateTrip(
                  trip.id,
                  { status: e.target.value as TripStatus },
                  userId
                );
                await loadBundle();
              }}
              style={{
                background: 'rgba(255,255,255,0.14)',
                color: '#fff',
                border: 'none',
                borderRadius: 8,
                padding: '6px 8px',
                fontSize: 12,
              }}
            >
              <option value="upcoming" style={{ color: '#000' }}>Upcoming</option>
              <option value="ongoing" style={{ color: '#000' }}>Ongoing</option>
              <option value="completed" style={{ color: '#000' }}>Completed</option>
              <option value="settled" style={{ color: '#000' }}>Settled</option>
            </select>
          )}
          {!isReadOnly && (
            <button
              className="icon-btn"
              title="Share Read-Only Link with Friends"
              onClick={async () => {
                const url = `${window.location.origin}/?trip=${trip.id}&mode=view`;
                if (navigator.share) {
                  try {
                    await navigator.share({
                      title: `${trip.name} — View Only`,
                      text: `View ${trip.name} expenses & settlement (Read-Only):`,
                      url,
                    });
                    return;
                  } catch {
                    // fallback to clipboard
                  }
                }
                await navigator.clipboard?.writeText(url);
                window.alert(`Read-Only Link Copied!\n\n${url}`);
              }}
            >
              <Eye size={18} />
            </button>
          )}
          <button
            className="icon-btn"
            title="Download Trip PDF"
            onClick={() =>
              exportCompleteTripPdf({
                trip,
                summary,
                members: memberSummaries,
                contributions,
                expenses,
                splits,
                settlements,
                suggestions,
                action: 'download',
              })
            }
          >
            <FileDown size={19} />
          </button>
          <button
            className="icon-btn"
            title="Share Trip PDF"
            onClick={() =>
              exportCompleteTripPdf({
                trip,
                summary,
                members: memberSummaries,
                contributions,
                expenses,
                splits,
                settlements,
                suggestions,
                action: 'share',
              })
            }
          >
            <Share2 size={19} />
          </button>
        </div>
      </header>

      <nav className="tabs">
        {(
          [
            ['overview', 'Overview'],
            ['expenses', 'Expenses'],
            ['funds', 'Funds & Members'],
            ['settlements', 'Settlements'],
            ['analytics', 'Analytics'],
            ['planner', 'Budget Planner'],
            ['notepad', 'Notepad'],
          ] as const
        ).map(([key, label]) => (
          <button
            key={key}
            className={`tab-btn ${tab === key ? 'active' : ''}`}
            onClick={() => navigateTab(key)}
          >
            {label}
          </button>
        ))}
      </nav>

      {isReadOnly && (
        <div className="status-banner online">
          <span>Read-Only View (Friends Mode) • Only Admin can edit</span>
        </div>
      )}

      {deletedExpenseUndo && (
        <div className="card" style={{ margin: '10px 16px 0', padding: '10px 14px', fontSize: 13 }}>
          <div className="row-between">
            <span>Deleted "{deletedExpenseUndo.title}"</span>
            <button
              className="btn btn-sm btn-teal"
              onClick={async () => {
                await TripRepository.restoreExpense(trip.id, deletedExpenseUndo.id, userId);
                setDeletedExpenseUndo(null);
                await loadBundle();
              }}
            >
              UNDO
            </button>
          </div>
        </div>
      )}

      <main className="content">
        {tab === 'overview' && (
          <>
            <div className="hero-card">
              <div className="row-between">
                <span style={{ fontSize: 13, color: '#CBD5E1' }}>Remaining Group Fund</span>
                <span
                  style={{
                    fontSize: 11,
                    padding: '3px 8px',
                    borderRadius: 12,
                    background: summary.isReconciled
                      ? 'rgba(22, 163, 74, 0.35)'
                      : 'rgba(220, 38, 38, 0.35)',
                  }}
                >
                  {summary.isReconciled ? 'Ledger Reconciled' : 'Discrepancy'}
                </span>
              </div>
              <div className="hero-amount">
                {formatCurrency(summary.remainingGroupFundPaise, cur)}
              </div>
              <div className="grid-2">
                <div className="hero-pill">
                  <div className="hero-pill-label">Available Cash</div>
                  <div className="hero-pill-value">
                    {formatCurrency(summary.availableCommonCashPaise, cur)}
                  </div>
                </div>
                <div className="hero-pill">
                  <div className="hero-pill-label">Available Online</div>
                  <div className="hero-pill-value">
                    {formatCurrency(summary.availableCommonOnlinePaise, cur)}
                  </div>
                </div>
              </div>
            </div>

            <div className="grid-2">
              <div className="card">
                <div className="text-muted">Total Contributions</div>
                <strong className="text-success" style={{ fontSize: 18 }}>
                  {formatCurrency(summary.totalContributionsPaise, cur)}
                </strong>
              </div>
              <div className="card">
                <div className="text-muted">Total Expenses</div>
                <strong style={{ fontSize: 18, color: 'var(--warning)' }}>
                  {formatCurrency(summary.totalExpensesPaise, cur)}
                </strong>
              </div>
              <div className="card">
                <div className="text-muted">Pending Settlements</div>
                <strong style={{ fontSize: 18, color: 'var(--royal)' }}>
                  {formatCurrency(summary.totalPendingSettlementsPaise, cur)}
                </strong>
              </div>
              <div className="card">
                <div className="text-muted">Active Members</div>
                <strong className="text-teal" style={{ fontSize: 18 }}>
                  {activeMembers.length}
                </strong>
              </div>
            </div>

            {budgetRatio !== null && (
              <div className="card">
                <div className="row-between" style={{ marginBottom: 6 }}>
                  <strong>Budget Alert & Tracking</strong>
                  <strong className={budgetRatio >= 0.9 ? 'text-error' : 'text-teal'}>
                    {Math.round(budgetRatio * 100)}% used
                  </strong>
                </div>
                <div
                  style={{
                    height: 8,
                    background: 'var(--border)',
                    borderRadius: 8,
                    overflow: 'hidden',
                  }}
                >
                  <div
                    style={{
                      width: `${Math.min(100, budgetRatio * 100)}%`,
                      height: '100%',
                      background: budgetRatio >= 0.9 ? 'var(--error)' : 'var(--teal)',
                    }}
                  />
                </div>
              </div>
            )}

            <h3 style={{ margin: '14px 0 8px' }}>Quick Actions</h3>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <button
                className="btn btn-outline btn-sm"
                onClick={() => navigateTab('planner')}
              >
                Budget Planner
              </button>
              {canEdit && (
                <>
                  <button
                    className="btn btn-outline btn-sm"
                    onClick={() => {
                      setEditingMemberId(null);
                      setMName('');
                      setMPhone('');
                      setMRole('member');
                      setMInitAmt('0');
                      setMInitMethod('cash');
                      setModalError(null);
                      openModal('add_member');
                    }}
                  >
                    <UserPlus size={15} /> Add Member
                  </button>
                  <button
                    className="btn btn-outline btn-sm"
                    onClick={() => {
                      if (activeMembers.length === 0) return;
                      setEditingContributionId(null);
                      setCMemberId(activeMembers[0].id);
                      setCAmount('');
                      setCMethod('gpay');
                      setCDesc('Extra Contribution');
                      setModalError(null);
                      openModal('add_contrib');
                    }}
                  >
                    <Plus size={15} /> Add Contribution
                  </button>
                  <button
                    className="btn btn-outline btn-sm"
                    onClick={() => {
                      setCashInput(toEditableAmount(summary.availableCommonCashPaise));
                      setOnlineInput(toEditableAmount(summary.availableCommonOnlinePaise));
                      setModalError(null);
                      openModal('transfer');
                    }}
                  >
                    <ArrowLeftRight size={15} /> Cash & Online
                  </button>
                </>
              )}
            </div>
          </>
        )}

        {tab === 'expenses' && (
          <>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <input
                className="field"
                style={{ flex: 1, minWidth: 140 }}
                placeholder="Search expenses..."
                value={expenseSearch}
                onChange={(e) => setExpenseSearch(e.target.value)}
              />
              <select
                className="field"
                style={{ width: 120 }}
                value={memberFilter}
                onChange={(e) => setMemberFilter(e.target.value)}
              >
                <option value="all">All Members</option>
                {members.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.fullName}
                  </option>
                ))}
              </select>
              <input
                className="field"
                type="date"
                aria-label="Filter by date"
                style={{ width: 140 }}
                value={dateFilter}
                onChange={(e) => setDateFilter(e.target.value)}
              />
              {dateFilter && (
                <button
                  className="btn btn-sm btn-outline"
                  style={{ height: 42 }}
                  onClick={() => setDateFilter('')}
                >
                  Clear
                </button>
              )}
            </div>
            {usedCategories.length > 0 && (
              <div className="chip-row">
                <button
                  className={`chip ${categoryFilter === 'all' ? 'active' : ''}`}
                  onClick={() => setCategoryFilter('all')}
                >
                  All
                </button>
                {usedCategories.map((c) => (
                  <button
                    key={c}
                    className={`chip ${categoryFilter === c ? 'active' : ''}`}
                    onClick={() => setCategoryFilter(categoryFilter === c ? 'all' : c)}
                    style={{ textTransform: 'capitalize' }}
                  >
                    {c}
                  </button>
                ))}
              </div>
            )}

            {filteredExpenses.length === 0 ? (
              <div className="card text-muted">No expenses recorded yet.</div>
            ) : (
              filteredExpenses.map((e) => {
                const payer =
                  e.paymentSource === 'common_fund'
                    ? e.paidByMemberId
                      ? `Common Fund (by ${memberNameById[e.paidByMemberId] ?? 'Member'})`
                      : 'Common Fund'
                    : `Paid by ${memberNameById[e.paidByMemberId ?? ''] ?? 'Member'}`;
                const expSplits = splits.filter((s) => s.expenseId === e.id);
                const rec = e.receiptId ? receiptById[e.receiptId] : undefined;
                const isSplitExpanded = expandedExpenseSplitId === e.id;

                return (
                  <div key={e.id} className="card">
                    <div className="row-between">
                      <div>
                        <strong>{e.title}</strong>
                        <div
                          className="text-muted"
                          style={{
                            textTransform: 'capitalize',
                            display: 'flex',
                            alignItems: 'center',
                            gap: 6,
                            flexWrap: 'wrap',
                          }}
                        >
                          <span>
                            {e.category ? `${e.category} • ` : ''}
                            {payer} ({e.paymentMethod}) • Split: {expSplits.length}
                          </span>
                          {expSplits.length > 0 && (
                            <button
                              type="button"
                              className="btn btn-sm btn-outline"
                              style={{ padding: '2px 6px', fontSize: 11 }}
                              title="Show included members"
                              onClick={(ev) => {
                                ev.stopPropagation();
                                setExpandedExpenseSplitId(isSplitExpanded ? null : e.id);
                              }}
                            >
                              <Info size={12} />
                            </button>
                          )}
                        </div>
                        <div className="text-muted">
                          {new Date(e.expenseDate).toLocaleString()}
                        </div>
                      </div>
                      <div style={{ textAlign: 'right' }}>
                        <strong style={{ fontSize: 16 }}>
                          {expSplits.length > 0
                            ? `${formatCurrency(e.amountPaise, cur)} / ${expSplits.length}`
                            : formatCurrency(e.amountPaise, cur)}
                        </strong>
                        <div style={{ display: 'flex', gap: 6, marginTop: 6, justifyContent: 'flex-end' }}>
                          {rec && (
                            <button
                              className="btn btn-sm btn-outline"
                              onClick={() => {
                                setActiveReceipt(rec);
                                openModal('receipt');
                              }}
                            >
                              <Receipt size={13} />
                            </button>
                          )}
                          {canEdit && (
                            <button
                              className="btn btn-sm btn-outline"
                              title="Edit Expense"
                              onClick={() => openEditExpenseModal(e)}
                            >
                              <Edit3 size={13} />
                            </button>
                          )}
                          {canEdit && (
                            <button
                              className="btn btn-sm btn-danger"
                              title="Delete Expense"
                              onClick={() =>
                                setConfirmAction({
                                  title: 'Delete Expense?',
                                  message: `Are you sure you want to delete "${e.title}" (${formatCurrency(e.amountPaise, cur)})?`,
                                  confirmLabel: 'Delete',
                                  onConfirm: async () => {
                                    await TripRepository.softDeleteExpense(trip.id, e.id, userId);
                                    setDeletedExpenseUndo(e);
                                    await loadBundle();
                                  },
                                })
                              }
                            >
                              <Trash2 size={13} />
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                    {isSplitExpanded && expSplits.length > 0 && (
                      <div
                        className="text-muted"
                        style={{
                          marginTop: 8,
                          paddingTop: 8,
                          borderTop: '1px solid var(--border)',
                          fontSize: 12,
                        }}
                      >
                        <strong>Included ({expSplits.length}): </strong>
                        {expSplits
                          .map(
                            (s) =>
                              `${memberNameById[s.memberId] ?? 'Member'} (${formatCurrency(s.sharePaise, cur)})`
                          )
                          .join(', ')}
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </>
        )}

        {tab === 'funds' && (
          <>
            <div className="row-between" style={{ marginBottom: 8 }}>
              <h3 style={{ margin: 0 }}>Trip Members</h3>
              {canEdit && (
                <button
                  className="btn btn-sm btn-primary"
                  onClick={() => {
                    setEditingMemberId(null);
                    setMName('');
                    setMPhone('');
                    setMRole('member');
                    setMInitAmt('0');
                    setMInitMethod('cash');
                    setModalError(null);
                    openModal('add_member');
                  }}
                >
                  <UserPlus size={14} /> Add Member
                </button>
              )}
            </div>
            {memberSummaries.map((m) => (
              <div
                key={m.memberId}
                className="card row-between"
                style={{ cursor: 'pointer' }}
                onClick={() => openMember(m.memberId)}
              >
                <div>
                  <strong>{m.fullName}</strong>{' '}
                  <span className="text-muted">({m.role})</span>
                  <div className="text-muted">
                    Contributed: {formatCurrency(m.totalContributionPaise, cur)} •{' '}
                    {m.personalPaymentsMadePaise > 0 && (
                      <>
                        <span style={{ fontWeight: 700, color: 'var(--royal)' }}>
                          Paid: {formatCurrency(m.personalPaymentsMadePaise, cur)}
                        </span>{' '}
                        •{' '}
                      </>
                    )}
                    Share: {formatCurrency(m.totalExpenseSharePaise, cur)} •{' '}
                    <span
                      style={{
                        fontWeight: 700,
                        color: m.netBalancePaise >= 0 ? 'var(--teal)' : 'var(--error)',
                      }}
                    >
                      {m.netBalancePaise >= 0
                        ? `Receive/Left: ${formatCurrency(m.netBalancePaise, cur)}`
                        : `To Pay: ${formatCurrency(-m.netBalancePaise, cur)}`}
                    </span>
                  </div>
                </div>
                <div
                  style={{ display: 'flex', alignItems: 'center', gap: 6 }}
                  onClick={(e) => e.stopPropagation()}
                >
                  {m.isActive && canEdit && (
                    <button
                      className="btn btn-sm btn-outline"
                      title="Edit Member"
                      onClick={() => {
                        const raw = members.find((x) => x.id === m.memberId);
                        const initContrib = contributions.find(
                          (c) => !c.isDeleted && c.memberId === m.memberId && c.isInitial
                        );
                        setEditingMemberId(m.memberId);
                        setMName(m.fullName);
                        setMPhone(raw?.phone ?? '');
                        setMRole(m.role);
                        setMInitAmt(
                          initContrib ? String(initContrib.amountPaise / 100) : '0'
                        );
                        setMInitMethod(initContrib ? initContrib.paymentMethod : 'cash');
                        setModalError(null);
                        openModal('add_member');
                      }}
                    >
                      <Edit3 size={14} />
                    </button>
                  )}
                  {m.isActive && canEdit && (
                    <button
                      className="btn btn-sm btn-danger"
                      title="Remove Member (Preserves History)"
                      onClick={() =>
                        setConfirmAction({
                          title: 'Remove Member?',
                          message: `Are you sure you want to remove "${m.fullName}" from this trip? Their past expense history will be kept.`,
                          confirmLabel: 'Remove',
                          onConfirm: async () => {
                            await TripRepository.removeMember(trip.id, m.memberId, userId);
                            await loadBundle();
                          },
                        })
                      }
                    >
                      <UserMinus size={14} />
                    </button>
                  )}
                  <ChevronRight size={18} onClick={() => openMember(m.memberId)} />
                </div>
              </div>
            ))}

            <div className="row-between" style={{ margin: '16px 0 8px' }}>
              <h3 style={{ margin: 0 }}>Contributions ({contributions.length})</h3>
              {canEdit && (
                <button
                  className="btn btn-sm btn-outline"
                  onClick={() => {
                    if (activeMembers.length === 0) return;
                    setEditingContributionId(null);
                    setCMemberId(activeMembers[0].id);
                    setCAmount('');
                    setCMethod('gpay');
                    setCDesc('Extra Contribution');
                    setModalError(null);
                    openModal('add_contrib');
                  }}
                >
                  <Plus size={14} /> Add Contribution
                </button>
              )}
            </div>
            {contributions.length === 0 ? (
              <div className="card text-muted">No contributions recorded yet.</div>
            ) : (
              contributions.map((c) => (
                <div key={c.id} className="card row-between">
                  <div>
                    <strong>{memberNameById[c.memberId] ?? 'Member'}</strong>{' '}
                    <span className="text-muted">({c.paymentMethod})</span>
                    <div className="text-muted">
                      {c.description} • {new Date(c.contributedAt).toLocaleDateString()}
                    </div>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                    <strong className="text-success">{formatCurrency(c.amountPaise, cur)}</strong>
                    {canEdit && (
                      <>
                        <button
                          className="btn btn-sm btn-outline"
                          title="Edit Contribution"
                          onClick={() => {
                            setEditingContributionId(c.id);
                            setCMemberId(c.memberId);
                            setCAmount(toEditableAmount(c.amountPaise));
                            setCMethod(c.paymentMethod);
                            setCDesc(c.description);
                            setModalError(null);
                            openModal('add_contrib');
                          }}
                        >
                          <Edit3 size={13} />
                        </button>
                        <button
                          className="btn btn-sm btn-danger"
                          title="Delete Contribution"
                          onClick={() =>
                            setConfirmAction({
                              title: 'Delete Contribution?',
                              message: `Are you sure you want to delete this contribution of ${formatCurrency(c.amountPaise, cur)} by ${memberNameById[c.memberId] ?? 'Member'}?`,
                              confirmLabel: 'Delete',
                              onConfirm: async () => {
                                await TripRepository.softDeleteContribution(trip.id, c.id, userId);
                                await loadBundle();
                              },
                            })
                          }
                        >
                          <Trash2 size={13} />
                        </button>
                      </>
                    )}
                  </div>
                </div>
              ))
            )}

            <div className="row-between" style={{ margin: '16px 0 8px' }}>
              <h3 style={{ margin: 0 }}>Account Transaction Ledger</h3>
              {canEdit && (
                <button
                  className="btn btn-sm btn-outline"
                  onClick={() => {
                    setCashInput(toEditableAmount(summary.availableCommonCashPaise));
                    setOnlineInput(toEditableAmount(summary.availableCommonOnlinePaise));
                    setModalError(null);
                    openModal('transfer');
                  }}
                >
                  <ArrowLeftRight size={14} /> Cash & Online
                </button>
              )}
            </div>
            {transactions.length === 0 ? (
              <div className="card text-muted">No ledger transactions yet.</div>
            ) : (
              transactions.slice(0, 30).map((tx) => (
                <div key={tx.id} className="card row-between">
                  <div>
                    <strong>{tx.description}</strong>
                    <div className="text-muted" style={{ textTransform: 'capitalize' }}>
                      {tx.transactionType.replace('_', ' ')} • {tx.paymentMethod} •{' '}
                      {new Date(tx.occurredAt).toLocaleDateString()}
                    </div>
                  </div>
                  <strong>{formatCurrency(tx.amountPaise, cur)}</strong>
                </div>
              ))
            )}
          </>
        )}

        {tab === 'settlements' && (
          <>
            <h3 style={{ margin: '0 0 8px' }}>Who Paid & Net Balances</h3>
            {memberSummaries.map((m) => (
              <div key={m.memberId} className="card row-between" style={{ padding: '10px 14px' }}>
                <div>
                  <strong>{m.fullName}</strong>
                  <div className="text-muted">
                    Contributed: {formatCurrency(m.totalContributionPaise, cur)} • Paid:{' '}
                    {formatCurrency(m.personalPaymentsMadePaise, cur)} • Share:{' '}
                    {formatCurrency(m.totalExpenseSharePaise, cur)}
                  </div>
                </div>
                <strong className={m.netBalancePaise >= 0 ? 'text-success' : 'text-error'}>
                  {m.netBalancePaise > 0
                    ? `Receive ${formatCurrency(m.netBalancePaise, cur)}`
                    : m.netBalancePaise < 0
                      ? `Pay ${formatCurrency(-m.netBalancePaise, cur)}`
                      : 'Settled'}
                </strong>
              </div>
            ))}

            <div className="card" style={{ marginTop: 16 }}>
              <div
                className="row-between"
                style={{ cursor: 'pointer' }}
                onClick={() => setShowOptimizedSuggestions((v) => !v)}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                  {showOptimizedSuggestions ? <ChevronUp size={18} /> : <ChevronDown size={18} />}
                  <h3 style={{ margin: 0 }}>Optimized Settlement Suggestions</h3>
                </div>
                {showOptimizedSuggestions && (
                  <button
                    className="btn btn-sm btn-teal"
                    onClick={async (ev) => {
                      ev.stopPropagation();
                      const lines = [
                        `*Trip Xpense - ${trip.name}*`,
                        `Total Expenses: ${formatCurrency(summary.totalExpensesPaise, cur)}`,
                        '',
                        '*Settlements:*',
                        ...(suggestions.length === 0
                          ? ['All balances settled!']
                          : suggestions.map(
                              (s) =>
                                `• ${s.fromMemberName} -> ${s.toMemberName}: ${formatCurrency(s.amountPaise, cur)}`
                            )),
                      ].join('\n');
                      if (navigator.share) {
                        try {
                          await navigator.share({ title: `${trip.name} Settlements`, text: lines });
                          return;
                        } catch {
                          // fallback to WhatsApp URL
                        }
                      }
                      window.open(`https://wa.me/?text=${encodeURIComponent(lines)}`, '_blank');
                    }}
                  >
                    <Share2 size={14} /> Share on WhatsApp
                  </button>
                )}
              </div>
              {showOptimizedSuggestions && (
                <div style={{ marginTop: 10 }}>
                  {suggestions.length === 0 ? (
                    <div className="text-muted">All member balances are settled!</div>
                  ) : (
                    suggestions.map((s, idx) => (
                      <div
                        key={idx}
                        className="row-between"
                        style={{
                          padding: '8px 0',
                          borderTop: idx > 0 ? '1px solid var(--border)' : 'none',
                        }}
                      >
                        <div>
                          <strong>
                            {s.fromMemberName} → {s.toMemberName}
                          </strong>
                          <div className="text-muted">
                            Suggested: {formatCurrency(s.amountPaise, cur)}
                          </div>
                        </div>
                        {canEdit && (
                          <button
                            className="btn btn-sm btn-teal"
                            onClick={() => {
                              setSCustomMode(false);
                              setSFromId(s.fromMemberId);
                              setSToId(s.toMemberId);
                              setSAmount(toEditableAmount(s.amountPaise));
                              setSMethod('gpay');
                              setModalError(null);
                              openModal('settle');
                            }}
                          >
                            <Handshake size={14} /> Settle
                          </button>
                        )}
                      </div>
                    ))
                  )}
                </div>
              )}
            </div>

            <div className="card" style={{ marginTop: 12 }}>
              <div
                className="row-between"
                style={{ cursor: 'pointer' }}
                onClick={() => setShowMultiPayerSplit((v) => !v)}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                  {showMultiPayerSplit ? <ChevronUp size={18} /> : <ChevronDown size={18} />}
                  <h3 style={{ margin: 0 }}>Split Payment Among Multiple Payers</h3>
                </div>
                {showMultiPayerSplit && (
                  <button
                    type="button"
                    className="btn btn-sm btn-outline"
                    onClick={(ev) => {
                      ev.stopPropagation();
                      setAdjOtherPayers({});
                    }}
                  >
                    Reset
                  </button>
                )}
              </div>

              {showMultiPayerSplit && (() => {
                const safeToPaise = (val: string) => {
                  try {
                    return val.trim() ? parseToPaise(val) : 0;
                  } catch {
                    return 0;
                  }
                };
                const totalPersonalPaidPaise = memberSummaries.reduce(
                  (sum, m) => sum + m.personalPaymentsMadePaise,
                  0
                );
                const actualPaidMap = Object.fromEntries(
                  memberSummaries.map((m) => [m.memberId, safeToPaise(adjOtherPayers[m.memberId] ?? '')])
                );
                const enteredPaidTotalPaise = Object.values(actualPaidMap).reduce(
                  (a, b) => a + b,
                  0
                );

                const isReady =
                  totalPersonalPaidPaise > 0 && enteredPaidTotalPaise === totalPersonalPaidPaise;

                const adjustedSummaries = memberSummaries.map((m) => {
                  const baseWithoutPersonalPaid =
                    m.netBalancePaise - m.personalPaymentsMadePaise;
                  const net = baseWithoutPersonalPaid + (actualPaidMap[m.memberId] ?? 0);
                  return {
                    ...m,
                    netBalancePaise: net,
                    amountToReceivePaise: net > 0 ? net : 0,
                    amountToPayPaise: net < 0 ? -net : 0,
                  };
                });

                const adjustedTransfers = isReady ? optimizeSettlements(adjustedSummaries) : [];

                return (
                  <>
                    <strong style={{ display: 'block', fontSize: 13, margin: '8px 0 6px' }}>
                      Who Actually Paid?
                    </strong>
                    {memberSummaries.map((m) => (
                      <div key={m.memberId} className="row-between" style={{ gap: 8, marginBottom: 6 }}>
                        <div>
                          <span style={{ fontSize: 13, fontWeight: 600 }}>{m.fullName}</span>
                          <span className="text-muted" style={{ fontSize: 11, marginLeft: 6 }}>
                            (Share: {formatCurrency(m.totalExpenseSharePaise, cur)})
                          </span>
                        </div>
                        <input
                          className="field"
                          type="number"
                          step="0.01"
                          placeholder="0"
                          style={{ width: 130, marginBottom: 0 }}
                          value={adjOtherPayers[m.memberId] ?? ''}
                          onChange={(e) =>
                            setAdjOtherPayers({
                              ...adjOtherPayers,
                              [m.memberId]: e.target.value,
                            })
                          }
                        />
                      </div>
                    ))}

                    <div
                      className={isReady ? 'text-success' : 'text-muted'}
                      style={{ fontSize: 12, fontWeight: 600, marginTop: 4 }}
                    >
                      Entered Paid: {formatCurrency(enteredPaidTotalPaise, cur)} /{' '}
                      {formatCurrency(totalPersonalPaidPaise, cur)}
                    </div>

                    {isReady && (
                      <div style={{ marginTop: 10, paddingTop: 10, borderTop: '1px solid var(--border)' }}>
                        <div className="row-between" style={{ marginBottom: 8 }}>
                          <strong style={{ fontSize: 13 }}>Updated Who Pays Whom</strong>
                          {adjustedTransfers.length > 0 && (
                            <button
                              type="button"
                              className="btn btn-sm btn-teal"
                              onClick={async () => {
                                const lines = [
                                  `*${trip.name} — Updated Settlements*`,
                                  ...adjustedTransfers.map(
                                    (t) =>
                                      `• ${t.fromMemberName} -> ${t.toMemberName}: ${formatCurrency(t.amountPaise, cur)}`
                                  ),
                                ].join('\n');
                                if (navigator.share) {
                                  try {
                                    await navigator.share({
                                      title: `${trip.name} Settlements`,
                                      text: lines,
                                    });
                                    return;
                                  } catch {
                                    // fallback
                                  }
                                }
                                window.open(`https://wa.me/?text=${encodeURIComponent(lines)}`, '_blank');
                              }}
                            >
                              <Share2 size={13} /> Share
                            </button>
                          )}
                        </div>
                        {adjustedTransfers.length === 0 ? (
                          <div className="text-muted" style={{ fontSize: 13 }}>
                            All balances settled!
                          </div>
                        ) : (
                          adjustedTransfers.map((t, idx) => (
                            <div
                              key={idx}
                              className="row-between"
                              style={{
                                padding: '6px 0',
                                borderBottom:
                                  idx < adjustedTransfers.length - 1
                                    ? '1px solid var(--border)'
                                    : 'none',
                              }}
                            >
                              <div>
                                <strong>
                                  {t.fromMemberName} → {t.toMemberName}
                                </strong>
                                <div className="text-muted" style={{ fontSize: 12 }}>
                                  {formatCurrency(t.amountPaise, cur)}
                                </div>
                              </div>
                              {canEdit && (
                                <button
                                  type="button"
                                  className="btn btn-sm btn-teal"
                                  onClick={() => {
                                    setSCustomMode(false);
                                    setSFromId(t.fromMemberId);
                                    setSToId(t.toMemberId);
                                    setSAmount(toEditableAmount(t.amountPaise));
                                    setSMethod('gpay');
                                    setModalError(null);
                                    openModal('settle');
                                  }}
                                >
                                  <Handshake size={13} /> Settle
                                </button>
                              )}
                            </div>
                          ))
                        )}
                      </div>
                    )}
                  </>
                );
              })()}
            </div>

            <div className="row-between" style={{ margin: '16px 0 8px' }}>
              <h3 style={{ margin: 0 }}>Recorded Settlements</h3>
              {canEdit && activeMembers.length >= 2 && (
                <button
                  className="btn btn-sm btn-outline"
                  onClick={() => {
                    setSCustomMode(true);
                    setSFromId(activeMembers[0].id);
                    setSToId(activeMembers[1].id);
                    setSAmount('');
                    setSMethod('gpay');
                    setModalError(null);
                    openModal('settle');
                  }}
                >
                  <Plus size={14} /> Record Settlement
                </button>
              )}
            </div>
            {settlements.length === 0 ? (
              <div className="card text-muted">No settlements recorded yet.</div>
            ) : (
              settlements.map((st) => (
                <div key={st.id} className="card row-between">
                  <div>
                    <strong>
                      {memberNameById[st.fromMemberId] ?? 'Member'} →{' '}
                      {memberNameById[st.toMemberId] ?? 'Member'}
                    </strong>
                    <div className="text-muted">
                      {st.paymentMethod} •{' '}
                      {st.settledAt ? new Date(st.settledAt).toLocaleDateString() : ''}
                    </div>
                  </div>
                  <strong className="text-success">{formatCurrency(st.amountPaise, cur)}</strong>
                </div>
              ))
            )}
          </>
        )}

        {tab === 'analytics' && (() => {
          const totalCashSpent = expenses
            .filter((e) => e.paymentMethod === 'cash')
            .reduce((s, e) => s + e.amountPaise, 0);
          const totalOnlineSpent = expenses
            .filter((e) => e.paymentMethod !== 'cash')
            .reduce((s, e) => s + e.amountPaise, 0);
          const totalCashContributed = contributions
            .filter((c) => c.paymentMethod === 'cash')
            .reduce((s, c) => s + c.amountPaise, 0);
          const totalOnlineContributed = contributions
            .filter((c) => c.paymentMethod !== 'cash')
            .reduce((s, c) => s + c.amountPaise, 0);

          // Group expenses by day (YYYY-MM-DD)
          const dayMap: Record<
            string,
            {
              totalPaise: number;
              cashPaise: number;
              onlinePaise: number;
              memberShares: Record<string, number>;
              memberPaid: Record<string, number>;
              titles: string[];
            }
          > = {};

          for (const e of expenses) {
            const key = new Date(e.expenseDate).toISOString().slice(0, 10);
            if (!dayMap[key]) {
              dayMap[key] = {
                totalPaise: 0,
                cashPaise: 0,
                onlinePaise: 0,
                memberShares: {},
                memberPaid: {},
                titles: [],
              };
            }
            const d = dayMap[key];
            d.totalPaise += e.amountPaise;
            if (e.paymentMethod === 'cash') d.cashPaise += e.amountPaise;
            else d.onlinePaise += e.amountPaise;
            d.titles.push(`${e.title} (${formatCurrency(e.amountPaise, cur)})`);

            if (e.paymentSource === 'personal_member' && e.paidByMemberId) {
              d.memberPaid[e.paidByMemberId] =
                (d.memberPaid[e.paidByMemberId] ?? 0) + e.amountPaise;
            }

            const expSplits = splits.filter((s) => s.expenseId === e.id);
            for (const sp of expSplits) {
              d.memberShares[sp.memberId] =
                (d.memberShares[sp.memberId] ?? 0) + sp.sharePaise;
            }
          }

          const dailyEntries = Object.entries(dayMap).sort((a, b) =>
            b[0].localeCompare(a[0])
          );

          return (
            <>
              <div className="card">
                <h3 style={{ marginTop: 0 }}>Full Trip Cash vs Online Summary</h3>
                <div className="grid-2">
                  <div
                    style={{
                      padding: 10,
                      borderRadius: 12,
                      background: 'var(--surface-alt)',
                      border: '1px solid var(--border)',
                    }}
                  >
                    <div className="text-muted">Total Cash Spent</div>
                    <strong style={{ fontSize: 16, color: 'var(--warning)' }}>
                      {formatCurrency(totalCashSpent, cur)}
                    </strong>
                    <div className="text-muted" style={{ marginTop: 4 }}>
                      Contributed: {formatCurrency(totalCashContributed, cur)}
                    </div>
                    <div className="text-muted">
                      Available: {formatCurrency(summary.availableCommonCashPaise, cur)}
                    </div>
                  </div>
                  <div
                    style={{
                      padding: 10,
                      borderRadius: 12,
                      background: 'var(--surface-alt)',
                      border: '1px solid var(--border)',
                    }}
                  >
                    <div className="text-muted">Total Online Spent</div>
                    <strong style={{ fontSize: 16, color: 'var(--royal)' }}>
                      {formatCurrency(totalOnlineSpent, cur)}
                    </strong>
                    <div className="text-muted" style={{ marginTop: 4 }}>
                      Contributed: {formatCurrency(totalOnlineContributed, cur)}
                    </div>
                    <div className="text-muted">
                      Available: {formatCurrency(summary.availableCommonOnlinePaise, cur)}
                    </div>
                  </div>
                </div>
                <div
                  className="row-between"
                  style={{
                    marginTop: 10,
                    paddingTop: 8,
                    borderTop: '1px solid var(--border)',
                    fontSize: 14,
                  }}
                >
                  <strong>Total Trip Spending (Cash + Online)</strong>
                  <strong className="text-teal">
                    {formatCurrency(totalCashSpent + totalOnlineSpent, cur)}
                  </strong>
                </div>
              </div>

              <div className="card">
                <h3 style={{ marginTop: 0 }}>Daily Expense Summary (Group & Individual)</h3>
                {dailyEntries.length === 0 ? (
                  <p className="text-muted">No expenses recorded yet.</p>
                ) : (
                  dailyEntries.map(([day, info]) => {
                    const label = new Date(day).toLocaleDateString('en-IN', {
                      day: '2-digit',
                      month: 'short',
                      year: 'numeric',
                    });
                    const involvedIds = Array.from(
                      new Set([
                        ...Object.keys(info.memberShares),
                        ...Object.keys(info.memberPaid),
                      ])
                    );

                    return (
                      <div
                        key={day}
                        style={{
                          padding: 12,
                          borderRadius: 12,
                          background: 'var(--surface-alt)',
                          border: '1px solid var(--border)',
                          marginBottom: 10,
                        }}
                      >
                        <div className="row-between" style={{ marginBottom: 4 }}>
                          <strong>{label}</strong>
                          <strong className="text-teal">
                            Group: {formatCurrency(info.totalPaise, cur)}
                          </strong>
                        </div>
                        <div className="text-muted" style={{ marginBottom: 6 }}>
                          Cash: {formatCurrency(info.cashPaise, cur)} • Online:{' '}
                          {formatCurrency(info.onlinePaise, cur)}
                        </div>
                        <div className="text-muted" style={{ marginBottom: 8, fontSize: 11 }}>
                          {info.titles.join(' • ')}
                        </div>
                        <div
                          style={{
                            borderTop: '1px solid var(--border)',
                            paddingTop: 6,
                            fontSize: 12,
                          }}
                        >
                          <strong style={{ display: 'block', marginBottom: 4 }}>
                            Individual Breakdown:
                          </strong>
                          {involvedIds.map((mid) => {
                            const share = info.memberShares[mid] ?? 0;
                            const paid = info.memberPaid[mid] ?? 0;
                            return (
                              <div key={mid} className="row-between" style={{ padding: '2px 0' }}>
                                <span>{memberNameById[mid] ?? 'Member'}</span>
                                <span>
                                  {paid > 0 && (
                                    <span style={{ color: 'var(--royal)', marginRight: 8 }}>
                                      Paid: {formatCurrency(paid, cur)}
                                    </span>
                                  )}
                                  <strong>Share: {formatCurrency(share, cur)}</strong>
                                </span>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    );
                  })
                )}
              </div>

              <div className="card">
                <h3 style={{ marginTop: 0 }}>Category-wise Expenses</h3>
                <CategoryDonutChart expenses={expenses} currency={cur} />
              </div>

              <div className="card">
                <h3 style={{ marginTop: 0 }}>Member-wise Paid vs Expense Share</h3>
                <MemberBarChart members={memberSummaries} currency={cur} />
              </div>

              <div className="card">
                <h3 style={{ marginTop: 0 }}>Daily Expense Trend</h3>
                <DailyTrendChart expenses={expenses} currency={cur} />
              </div>

              <h3 style={{ margin: '14px 0 8px' }}>Audit History ({auditLogs.length})</h3>
              {auditLogs.length === 0 ? (
                <div className="card text-muted">No audit history recorded yet.</div>
              ) : (
                auditLogs.slice(0, 50).map((log) => (
                  <div key={log.id} className="card" style={{ padding: '10px 14px' }}>
                    <div className="row-between" style={{ marginBottom: 4 }}>
                      <span
                        className="chip active"
                        style={{ fontSize: 10, padding: '2px 8px', textTransform: 'uppercase' }}
                      >
                        {log.entityType} • {log.action.replace('_', ' ')}
                      </span>
                      <span className="text-muted">
                        {new Date(log.createdAt).toLocaleString()}
                      </span>
                    </div>
                    <div style={{ fontSize: 13, fontWeight: 600 }}>
                      {log.summary.replace(/(\d+)\s*paise/g, (_, p) =>
                        formatCurrency(Number(p), cur)
                      )}
                    </div>
                  </div>
                ))
              )}
            </>
          );
        })()}

        {tab === 'planner' && (() => {
          const items = trip.plannedBudgetItems ?? [];
          const peopleCount = Math.max(
            1,
            Number.parseInt(pPeople, 10) || activeMembers.length || 1
          );
          const calcForCount = (n: number) => {
            const safeN = Math.max(1, n);
            let total = 0;
            for (const it of items) {
              total += it.isPerPerson ? it.amountPaise * safeN : it.amountPaise;
            }
            return {
              n: safeN,
              totalPaise: total,
              perHeadPaise: Math.round(total / safeN),
            };
          };
          const currentEst = calcForCount(peopleCount);
          const minusOneEst = peopleCount > 1 ? calcForCount(peopleCount - 1) : null;
          const plusOneEst = calcForCount(peopleCount + 1);
          const totalEstPaise = currentEst.totalPaise;
          const perHeadPaise = currentEst.perHeadPaise;

          const presets = [
            'Petrol',
            'Toll',
            'Hotel Stay',
            'Lunch',
            'Dinner',
            'Police Fine',
            'Water Bottle',
            'Snacks',
          ];

          const saveItems = async (nextItems: typeof items) => {
            await TripRepository.updateTrip(
              trip.id,
              { plannedBudgetItems: nextItems },
              userId
            );
            await loadBundle();
          };

          return (
            <>
              <div className="hero-card">
                <div className="row-between">
                  <span style={{ fontSize: 13, color: '#CBD5E1' }}>
                    Estimated Trip Budget (Calculator Only)
                  </span>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                    <button
                      type="button"
                      className="icon-btn"
                      style={{ padding: '4px 10px', fontWeight: 700 }}
                      onClick={() =>
                        setPPeople(String(Math.max(1, peopleCount - 1)))
                      }
                    >
                      -
                    </button>
                    <span style={{ fontWeight: 700, fontSize: 13 }}>
                      {peopleCount} Persons
                    </span>
                    <button
                      type="button"
                      className="icon-btn"
                      style={{ padding: '4px 10px', fontWeight: 700 }}
                      onClick={() => setPPeople(String(peopleCount + 1))}
                    >
                      +
                    </button>
                  </div>
                </div>
                <div className="hero-amount">{formatCurrency(totalEstPaise, cur)}</div>
                <div className="grid-2">
                  <div className="hero-pill">
                    <div className="hero-pill-label">People Count</div>
                    <div className="hero-pill-value">{peopleCount}</div>
                  </div>
                  <div className="hero-pill">
                    <div className="hero-pill-label">Estimated Per Head</div>
                    <div className="hero-pill-value">{formatCurrency(perHeadPaise, cur)}</div>
                  </div>
                </div>
              </div>

              {items.length > 0 && (
                <div className="card">
                  <strong style={{ display: 'block', marginBottom: 8 }}>
                    If 1 Person Changes (Total & Per Head)
                  </strong>
                  <div
                    style={{
                      display: 'grid',
                      gridTemplateColumns: minusOneEst ? 'repeat(3, 1fr)' : 'repeat(2, 1fr)',
                      gap: 8,
                    }}
                  >
                    {minusOneEst && (
                      <div
                        style={{
                          padding: 10,
                          borderRadius: 10,
                          background: 'var(--surface-alt)',
                          border: '1px solid var(--border)',
                          textAlign: 'center',
                        }}
                      >
                        <div className="text-muted">{minusOneEst.n} Persons (-1)</div>
                        <strong style={{ display: 'block', fontSize: 13 }}>
                          {formatCurrency(minusOneEst.perHeadPaise, cur)}/head
                        </strong>
                        <span className="text-muted">
                          Total: {formatCurrency(minusOneEst.totalPaise, cur)}
                        </span>
                      </div>
                    )}
                    <div
                      style={{
                        padding: 10,
                        borderRadius: 10,
                        background: 'rgba(13, 148, 136, 0.12)',
                        border: '1px solid var(--teal)',
                        textAlign: 'center',
                      }}
                    >
                      <div className="text-teal" style={{ fontSize: 11, fontWeight: 700 }}>
                        {currentEst.n} Persons
                      </div>
                      <strong style={{ display: 'block', fontSize: 14 }}>
                        {formatCurrency(currentEst.perHeadPaise, cur)}/head
                      </strong>
                      <span className="text-muted">
                        Total: {formatCurrency(currentEst.totalPaise, cur)}
                      </span>
                    </div>
                    <div
                      style={{
                        padding: 10,
                        borderRadius: 10,
                        background: 'var(--surface-alt)',
                        border: '1px solid var(--border)',
                        textAlign: 'center',
                      }}
                    >
                      <div className="text-muted">{plusOneEst.n} Persons (+1)</div>
                      <strong style={{ display: 'block', fontSize: 13 }}>
                        {formatCurrency(plusOneEst.perHeadPaise, cur)}/head
                      </strong>
                      <span className="text-muted">
                        Total: {formatCurrency(plusOneEst.totalPaise, cur)}
                      </span>
                    </div>
                  </div>
                </div>
              )}

              {items.length > 0 && (
                <div className="card">
                  <strong style={{ display: 'block', marginBottom: 8 }}>
                    Member-wise Estimated Per Head ({peopleCount} Members)
                  </strong>
                  {Array.from({ length: peopleCount }, (_, idx) => (
                    <div key={idx} className="row-between" style={{ padding: '4px 0', fontSize: 13 }}>
                      <span>Member {idx + 1}</span>
                      <strong className="text-teal">
                        {formatCurrency(perHeadPaise, cur)}
                      </strong>
                    </div>
                  ))}
                </div>
              )}

              {canEdit && (
                <div className="card">
                  <p className="text-muted" style={{ marginTop: 0 }}>
                    Pre-trip planning calculator — does not affect actual Cash/Online balances or
                    Settlements.
                  </p>

                  <div className="chip-row">
                    {presets.map((preset) => (
                      <button
                        key={preset}
                        type="button"
                        className={`chip ${pTitle === preset ? 'active' : ''}`}
                        onClick={() => setPTitle(preset)}
                      >
                        {preset}
                      </button>
                    ))}
                  </div>

                  <form
                    onSubmit={async (e) => {
                      e.preventDefault();
                      if (!pTitle.trim() || !pAmount.trim()) return;
                      try {
                        const amt = parseToPaise(pAmount);
                        if (amt <= 0) return;
                        const next = editingPlannedId
                          ? items.map((it) =>
                              it.id === editingPlannedId
                                ? {
                                    ...it,
                                    title: pTitle.trim(),
                                    amountPaise: amt,
                                    isPerPerson: pIsPerPerson,
                                  }
                                : it
                            )
                          : [
                              ...items,
                              {
                                id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
                                title: pTitle.trim(),
                                amountPaise: amt,
                                isPerPerson: pIsPerPerson,
                              },
                            ];
                        setEditingPlannedId(null);
                        setPTitle('');
                        setPAmount('');
                        setPIsPerPerson(false);
                        await saveItems(next);
                      } catch (err) {
                        window.alert(err instanceof Error ? err.message : String(err));
                      }
                    }}
                  >
                    <div className="grid-2">
                      <div>
                        <label className="label">Item / Expense Name</label>
                        <input
                          className="field"
                          value={pTitle}
                          onChange={(e) => setPTitle(e.target.value)}
                          placeholder="e.g. Petrol, Toll, Snacks..."
                          required
                        />
                      </div>
                      <div>
                        <label className="label">
                          {pIsPerPerson ? 'Amount Per Person' : 'Total Group Amount'}
                        </label>
                        <input
                          className="field"
                          type="number"
                          step="0.01"
                          value={pAmount}
                          onChange={(e) => setPAmount(e.target.value)}
                          placeholder="e.g. 1500"
                          required
                        />
                      </div>
                    </div>
                    <div className="chip-row" style={{ marginBottom: 10 }}>
                      <button
                        type="button"
                        className={`chip ${!pIsPerPerson ? 'active' : ''}`}
                        onClick={() => setPIsPerPerson(false)}
                      >
                        Fixed Group Cost
                      </button>
                      <button
                        type="button"
                        className={`chip ${pIsPerPerson ? 'active' : ''}`}
                        onClick={() => setPIsPerPerson(true)}
                      >
                        Per Person (× {peopleCount})
                      </button>
                    </div>
                    <div className="row-between">
                      <div style={{ width: 130 }}>
                        <input
                          className="field"
                          type="number"
                          min={1}
                          value={pPeople}
                          onChange={(e) => setPPeople(e.target.value)}
                          placeholder={`People (${activeMembers.length || 1})`}
                          style={{ marginBottom: 0 }}
                        />
                      </div>
                      <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                        {editingPlannedId && (
                          <button
                            type="button"
                            className="btn btn-sm btn-outline"
                            onClick={() => {
                              setEditingPlannedId(null);
                              setPTitle('');
                              setPAmount('');
                              setPIsPerPerson(false);
                            }}
                          >
                            Cancel
                          </button>
                        )}
                        <button type="submit" className="btn btn-teal">
                          <Plus size={16} /> {editingPlannedId ? 'Save Item' : 'Add Estimate'}
                        </button>
                      </div>
                    </div>
                  </form>
                </div>
              )}

              <div className="row-between" style={{ marginBottom: 8 }}>
                <h3 style={{ margin: 0 }}>Planned Items ({items.length})</h3>
                {items.length > 0 && canEdit && (
                  <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                    <button
                      type="button"
                      className="btn btn-sm btn-outline"
                      style={{ color: '#DC2626', borderColor: '#FCA5A5' }}
                      onClick={async () => {
                        if (!window.confirm('Clear all planned budget items?')) return;
                        await saveItems([]);
                      }}
                    >
                      <Trash2 size={13} /> Clear All
                    </button>
                    <button
                      className="btn btn-sm btn-primary"
                      onClick={async () => {
                        await TripRepository.updateTrip(
                          trip.id,
                          { budgetPaise: totalEstPaise },
                          userId
                        );
                        await loadBundle();
                        window.alert(
                          `Trip target budget set to ${formatCurrency(totalEstPaise, cur)}`
                        );
                      }}
                    >
                      Set as Target Budget
                    </button>
                  </div>
                )}
              </div>

              {items.length === 0 ? (
                <div className="card text-muted">
                  Tap a preset above (Petrol, Toll, Hotel Stay, Lunch, Dinner, Police Fine, Water
                  Bottle, Snacks) or type any custom item to estimate your trip cost.
                </div>
              ) : (
                items.map((it) => {
                  const effective = it.isPerPerson
                    ? it.amountPaise * peopleCount
                    : it.amountPaise;
                  return (
                    <div key={it.id} className="card row-between">
                      <div>
                        <strong>{it.title}</strong>
                        <div className="text-muted">
                          {it.isPerPerson
                            ? `${formatCurrency(it.amountPaise, cur)} × ${peopleCount} persons`
                            : 'Fixed Group Cost'}
                        </div>
                      </div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                        <strong>{formatCurrency(effective, cur)}</strong>
                        {canEdit && (
                          <>
                            <button
                              className="btn btn-sm btn-outline"
                              title="Edit Item"
                              onClick={() => {
                                setEditingPlannedId(it.id);
                                setPTitle(it.title);
                                setPAmount(toEditableAmount(it.amountPaise));
                                setPIsPerPerson(Boolean(it.isPerPerson));
                              }}
                            >
                              <Edit3 size={13} />
                            </button>
                            <button
                              className="btn btn-sm btn-danger"
                              title="Delete Item"
                              onClick={() => saveItems(items.filter((x) => x.id !== it.id))}
                            >
                              <Trash2 size={13} />
                            </button>
                          </>
                        )}
                      </div>
                    </div>
                  );
                })
              )}

              <div className="card" style={{ marginTop: 14 }}>
                <strong style={{ display: 'block', marginBottom: 6 }}>
                  Smart Spot & Route Map (Free)
                </strong>
                <p className="text-muted" style={{ marginTop: 0 }}>
                  Find shortest highway route, compare order, and detect tolls.
                </p>
                {canEdit && (
                  <>
                    {trError && <p className="text-error">{trError}</p>}
                    <label className="label">Starting Point</label>
                    <LocationSearchInput
                      value={trStart}
                      onChange={setTrStart}
                      onSelect={(sg) => setTrStart(sg.label)}
                      placeholder="e.g. Pune, Ujjain, Mumbai Airport"
                    />
                    <label className="label">Add Spot to Visit</label>
                    <LocationSearchInput
                      clearOnSelect
                      value={trStopInput}
                      onChange={setTrStopInput}
                      onSelect={(sg) => {
                        setTrStops((prev) => [...prev, sg.label]);
                      }}
                      placeholder="e.g. Mahakaleshwar Temple, Lonavala, Goa Beach"
                      rightAction={
                        <button
                          type="button"
                          className="btn btn-outline"
                          style={{ height: 42, marginBottom: 8 }}
                          onClick={() => {
                            if (!trStopInput.trim()) return;
                            setTrStops([...trStops, trStopInput.trim()]);
                            setTrStopInput('');
                          }}
                        >
                          <Plus size={16} />
                        </button>
                      }
                    />
                    {trStops.length > 0 && (
                      <div className="chip-row" style={{ marginBottom: 10 }}>
                        {trStops.map((s, idx) => (
                          <div
                            key={`${s}-${idx}`}
                            className="chip active"
                            style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}
                          >
                            <span>{idx + 1}. {s}</span>
                            {idx > 0 && (
                              <button
                                type="button"
                                title="Move stop earlier"
                                onClick={() => {
                                  const next = [...trStops];
                                  [next[idx - 1], next[idx]] = [next[idx], next[idx - 1]];
                                  setTrStops(next);
                                }}
                                style={{ background: 'none', border: 'none', color: 'inherit', cursor: 'pointer', padding: 0, fontWeight: 700 }}
                              >
                                ←
                              </button>
                            )}
                            {idx < trStops.length - 1 && (
                              <button
                                type="button"
                                title="Move stop later"
                                onClick={() => {
                                  const next = [...trStops];
                                  [next[idx], next[idx + 1]] = [next[idx + 1], next[idx]];
                                  setTrStops(next);
                                }}
                                style={{ background: 'none', border: 'none', color: 'inherit', cursor: 'pointer', padding: 0, fontWeight: 700 }}
                              >
                                →
                              </button>
                            )}
                            <button
                              type="button"
                              title="Remove stop"
                              onClick={() => setTrStops(trStops.filter((_, i) => i !== idx))}
                              style={{ background: 'none', border: 'none', color: 'inherit', cursor: 'pointer', padding: 0, fontWeight: 700 }}
                            >
                              ×
                            </button>
                          </div>
                        ))}
                      </div>
                    )}
                    <div className="grid-2">
                      <div>
                        <label className="label">Mileage (km/L)</label>
                        <input
                          className="field"
                          type="number"
                          step="0.1"
                          value={trMileage}
                          onChange={(e) => setTrMileage(e.target.value)}
                        />
                      </div>
                      <div>
                        <label className="label">Petrol Price (₹/L)</label>
                        <input
                          className="field"
                          type="number"
                          step="0.1"
                          value={trPetrolPrice}
                          onChange={(e) => setTrPetrolPrice(e.target.value)}
                        />
                      </div>
                    </div>
                    <div className="row-between" style={{ marginBottom: 10 }}>
                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'center' }}>
                        <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 13 }}>
                          <input
                            type="checkbox"
                            checked={trReturn}
                            onChange={(e) => setTrReturn(e.target.checked)}
                          />
                          Round Trip
                        </label>
                        <select
                          aria-label="Route optimization preference"
                          value={trPreference}
                          onChange={(e) => setTrPreference(e.target.value as RoutePreference)}
                          style={{
                            fontSize: 12,
                            padding: '4px 8px',
                            borderRadius: 8,
                            border: '1px solid var(--border)',
                            background: 'var(--surface-alt)',
                            color: 'var(--text)',
                          }}
                        >
                          <option value="shortest">Shortest Distance</option>
                          <option value="fastest">Fastest Time</option>
                        </select>
                      </div>
                      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                        <button
                          type="button"
                          className="btn btn-outline"
                          onClick={() => setShowTrQuickKmCalc((prev) => !prev)}
                        >
                          Quick KM Calc
                        </button>
                        <button
                          type="button"
                          className="btn btn-primary"
                          disabled={trLoading}
                          onClick={async () => {
                            setTrError(null);
                            setTrLoading(true);
                            try {
                              const rp = trip.plannedRoutePlan;
                              const startToUse = trStart.trim() || rp?.startSpot || '';
                              const stopsToUse = trStopInput.trim()
                                ? [...trStops, trStopInput.trim()]
                                : trStops.length > 0
                                  ? trStops
                                  : rp?.stops ?? [];
                              if (trStopInput.trim()) {
                                setTrStops(stopsToUse);
                                setTrStopInput('');
                              }
                              if (!trStart.trim() && startToUse) setTrStart(startToUse);
                              if (trStops.length === 0 && stopsToUse.length > 0) setTrStops(stopsToUse);

                              const mileageNum = Number.parseFloat(trMileage) || 18;
                              const priceNum = Number.parseFloat(trPetrolPrice) || 112;

                              const sameRouteAsSaved =
                                rp &&
                                rp.routeVersion === CURRENT_ROUTE_VERSION &&
                                (rp.alternatives?.length ?? 0) > 0 &&
                                (rp.routePreference ?? 'shortest') === trPreference &&
                                rp.startSpot.trim().toLowerCase() === startToUse.trim().toLowerCase() &&
                                rp.returnToStart === trReturn &&
                                rp.stops.length === stopsToUse.length &&
                                rp.stops.every(
                                  (s, idx) => s.trim().toLowerCase() === stopsToUse[idx].trim().toLowerCase()
                                );

                              const summary = sameRouteAsSaved
                                ? recalculateRouteFuel(rp, mileageNum, priceNum)
                                : await computeShortestRoute({
                                    startSpot: startToUse,
                                    stops: stopsToUse,
                                    returnToStart: trReturn,
                                    mileageKmPerL: mileageNum,
                                    petrolPricePerL: priceNum,
                                    routePreference: trPreference,
                                  });
                              await TripRepository.updateTrip(
                                trip.id,
                                { plannedRoutePlan: summary },
                                userId
                              );
                              await loadBundle();
                            } catch (err) {
                              setTrError(err instanceof Error ? err.message : String(err));
                            } finally {
                              setTrLoading(false);
                            }
                          }}
                        >
                          {trLoading ? 'Calculating...' : 'Optimize Route & Map'}
                        </button>
                      </div>
                    </div>

                    {showTrQuickKmCalc && (() => {
                      const km = Number.parseFloat(trManualKm) || 0;
                      const mileageNum = Number.parseFloat(trMileage) || 0;
                      const priceNum = Number.parseFloat(trPetrolPrice) || 0;
                      const valid = km > 0 && mileageNum > 0 && priceNum > 0;
                      const liters = valid ? Math.round((km / mileageNum) * 10) / 10 : 0;
                      const paise = valid ? Math.round((km / mileageNum) * priceNum * 100) : 0;
                      return (
                        <div
                          style={{
                            marginBottom: 10,
                            padding: 10,
                            borderRadius: 10,
                            background: 'var(--surface-alt)',
                            border: '1px solid var(--border)',
                          }}
                        >
                          <div className="row-between" style={{ gap: 8, flexWrap: 'wrap' }}>
                            <div style={{ flex: '1 1 160px' }}>
                              <label className="label" style={{ marginBottom: 4 }}>
                                Total Distance (km)
                              </label>
                              <input
                                className="field"
                                type="number"
                                step="0.1"
                                min="0"
                                placeholder="e.g. 150"
                                value={trManualKm}
                                onChange={(e) => setTrManualKm(e.target.value)}
                                style={{ marginBottom: 0 }}
                              />
                            </div>
                            <div style={{ textAlign: 'right', minWidth: 140 }}>
                              <div className="text-muted" style={{ fontSize: 12 }}>
                                Fuel: <strong>{liters} L</strong>
                              </div>
                              <strong className="text-teal" style={{ fontSize: 15 }}>
                                {formatCurrency(paise, cur)}
                              </strong>
                            </div>
                          </div>
                          {valid && (
                            <div style={{ marginTop: 8, display: 'flex', justifyContent: 'flex-end' }}>
                              <button
                                type="button"
                                className="btn btn-sm btn-teal"
                                onClick={() =>
                                  saveItems([
                                    ...items,
                                    {
                                      id: `${Date.now()}-petrol-km`,
                                      title: `Petrol (${km} km)`,
                                      amountPaise: paise,
                                      isPerPerson: false,
                                    },
                                  ])
                                }
                              >
                                + Add Petrol to Plan
                              </button>
                            </div>
                          )}
                        </div>
                      );
                    })()}
                  </>
                )}

                {trip.plannedRoutePlan && (() => {
                  const appendSpotToTripRoute = async (
                    spotLabel: string,
                    place?: { label: string; lat: number; lon: number }
                  ) => {
                    const clean = spotLabel.trim();
                    if (!clean || !trip.plannedRoutePlan) return;
                    if (place) cacheSelectedPlace(place);
                    const rp = trip.plannedRoutePlan;
                    const nextStops = [...rp.stops, clean];
                    setTrStops(nextStops);
                    setTrLoading(true);
                    setTrError(null);
                    try {
                      const updated = await computeShortestRoute({
                        startSpot: rp.startSpot,
                        stops: nextStops,
                        returnToStart: rp.returnToStart,
                        mileageKmPerL: rp.mileageKmPerL,
                        petrolPricePerL: rp.petrolPricePerL,
                        routePreference: rp.routePreference ?? trPreference,
                      });
                      await TripRepository.updateTrip(
                        trip.id,
                        { plannedRoutePlan: updated },
                        userId
                      );
                      await loadBundle();
                    } catch (err) {
                      setTrError(err instanceof Error ? err.message : String(err));
                    } finally {
                      setTrLoading(false);
                    }
                  };

                  return (
                  <div
                    style={{
                      padding: 12,
                      borderRadius: 12,
                      background: 'var(--surface-alt)',
                      border: '1px solid var(--border)',
                    }}
                  >
                    <RouteMap
                      routePlan={trip.plannedRoutePlan}
                      onAddWaypoint={
                        !canEdit
                          ? undefined
                          : (place) => appendSpotToTripRoute(place.label, place)
                      }
                    />

                    {trip.plannedRoutePlan.originalDistanceKm !== undefined && (
                      <div
                        style={{
                          padding: 10,
                          borderRadius: 10,
                          background: 'var(--surface)',
                          border: '1px solid var(--border)',
                          marginBottom: 10,
                          fontSize: 12,
                        }}
                      >
                        <strong style={{ display: 'block', marginBottom: 4 }}>
                          Your Order vs Suggested Best Order
                        </strong>
                        <div className="row-between">
                          <span className="text-muted">Your Order:</span>
                          <span>
                            {trip.plannedRoutePlan.originalDistanceKm} km •{' '}
                            {formatDuration(trip.plannedRoutePlan.originalDurationMinutes ?? 0)} •{' '}
                            {formatCurrency(trip.plannedRoutePlan.originalPetrolPaise ?? 0, cur)}
                          </span>
                        </div>
                        <div className="row-between" style={{ marginTop: 2 }}>
                          <span className="text-teal" style={{ fontWeight: 700 }}>
                            Suggested Best:
                          </span>
                          <strong className="text-teal">
                            {trip.plannedRoutePlan.totalDistanceKm} km •{' '}
                            {formatDuration(trip.plannedRoutePlan.totalDurationMinutes)} •{' '}
                            {formatCurrency(trip.plannedRoutePlan.estimatedPetrolPaise, cur)}
                          </strong>
                        </div>
                        {(trip.plannedRoutePlan.savedKm ?? 0) > 0 ? (
                          <div
                            style={{
                              marginTop: 6,
                              paddingTop: 6,
                              borderTop: '1px solid var(--border)',
                              color: 'var(--success)',
                              fontWeight: 700,
                            }}
                          >
                            Savings: {trip.plannedRoutePlan.savedKm} km •{' '}
                            {formatDuration(trip.plannedRoutePlan.savedMinutes ?? 0)} •{' '}
                            {formatCurrency(trip.plannedRoutePlan.savedPetrolPaise ?? 0, cur)} Petrol
                          </div>
                        ) : (
                          <div className="text-muted" style={{ marginTop: 4 }}>
                            Your typed order is already the shortest route!
                          </div>
                        )}
                      </div>
                    )}

                    {(trip.plannedRoutePlan.alternatives?.length ?? 0) > 1 ? (
                      <div className="chip-row" style={{ marginBottom: 8 }}>
                        {trip.plannedRoutePlan.alternatives!.map((opt, idx) => {
                          const isSel = (trip.plannedRoutePlan!.selectedOptionIndex ?? 0) === idx;
                          return (
                            <button
                              key={idx}
                              type="button"
                              disabled={trLoading}
                              className={`chip ${isSel ? 'active' : ''}`}
                              onClick={async () => {
                                if (isSel) return;
                                setTrLoading(true);
                                try {
                                  const updated = await switchRouteOption(
                                    trip.plannedRoutePlan!,
                                    idx
                                  );
                                  await TripRepository.updateTrip(
                                    trip.id,
                                    { plannedRoutePlan: updated },
                                    userId
                                  );
                                  await loadBundle();
                                } finally {
                                  setTrLoading(false);
                                }
                              }}
                            >
                              {idx === 0 ? 'Option 1 (Best)' : `Option ${idx + 1}`} •{' '}
                              {opt.totalDistanceKm} km
                            </button>
                          );
                        })}
                      </div>
                    ) : (
                      canEdit &&
                      trip.plannedRoutePlan.stops.length >= 2 && (
                        <div className="chip-row" style={{ marginBottom: 8 }}>
                          <span className="chip active">
                            Option 1 (Best) • {trip.plannedRoutePlan.totalDistanceKm} km
                          </span>
                          <button
                            type="button"
                            className="chip"
                            disabled={trLoading}
                            onClick={async () => {
                              setTrLoading(true);
                              try {
                                const rp = trip.plannedRoutePlan!;
                                const summary = await computeShortestRoute({
                                  startSpot: rp.startSpot,
                                  stops: rp.stops,
                                  returnToStart: rp.returnToStart,
                                  mileageKmPerL: rp.mileageKmPerL,
                                  petrolPricePerL: rp.petrolPricePerL,
                                });
                                await TripRepository.updateTrip(
                                  trip.id,
                                  { plannedRoutePlan: summary },
                                  userId
                                );
                                await loadBundle();
                              } finally {
                                setTrLoading(false);
                              }
                            }}
                          >
                            {trLoading ? 'Loading...' : '+ Load Option 2 & 3'}
                          </button>
                        </div>
                      )
                    )}

                    <RouteSummaryDetails routePlan={trip.plannedRoutePlan} currency={cur} />
                    <div style={{ display: 'flex', gap: 8, marginTop: 10, flexWrap: 'wrap' }}>
                      <a
                        href={trip.plannedRoutePlan.googleMapsUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="btn btn-sm btn-outline"
                        style={{ textDecoration: 'none' }}
                      >
                        Open in Google Maps
                      </a>
                      {canEdit && (
                        <button
                          type="button"
                          className="btn btn-sm btn-teal"
                          onClick={() =>
                            saveItems([
                              ...items,
                              {
                                id: `${Date.now()}-petrol`,
                                title: `Petrol (${trip.plannedRoutePlan!.totalDistanceKm} km)`,
                                amountPaise: trip.plannedRoutePlan!.estimatedPetrolPaise,
                                isPerPerson: false,
                              },
                            ])
                          }
                        >
                          + Add Petrol to Plan
                        </button>
                      )}
                      {canEdit && (
                        <button
                          type="button"
                          className="btn btn-sm btn-outline"
                          style={{ color: '#DC2626', borderColor: '#FCA5A5' }}
                          onClick={async () => {
                            if (!window.confirm('Delete saved route plan?')) return;
                            await TripRepository.updateTrip(
                              trip.id,
                              { plannedRoutePlan: undefined },
                              userId
                            );
                            await loadBundle();
                          }}
                        >
                          <Trash2 size={14} /> Delete Route
                        </button>
                      )}
                    </div>
                  </div>
                  );
                })()}
              </div>
            </>
          );
        })()}

        {tab === 'notepad' && (
          <NotepadPanel
            notes={trip.notepadItems ?? []}
            currency={cur}
            memberSuggestions={activeMembers.map((m) => m.fullName)}
            onSaveNotes={async (nextNotes) => {
              setTrip({ ...trip, notepadItems: nextNotes });
              await TripRepository.updateTrip(trip.id, { notepadItems: nextNotes }, userId);
              await loadBundle(true);
            }}
            onConvertToExpense={
              canEdit
                ? (n) => {
                    openExpenseModal();
                    setETitle(n.title);
                    if (n.amountPaise && n.amountPaise > 0) {
                      setEAmount(toEditableAmount(n.amountPaise));
                    }
                    if (n.paidBy) {
                      const matched = activeMembers.find(
                        (m) => m.fullName.toLowerCase() === n.paidBy!.trim().toLowerCase()
                      );
                      if (matched) {
                        setESource('personal_member');
                        setEPaidBy(matched.id);
                      }
                    }
                  }
                : undefined
            }
          />
        )}
      </main>

      {canEdit && tab !== 'planner' && (
        <button className="fab" onClick={openExpenseModal}>
          <Plus size={18} /> Add Expense
        </button>
      )}

      {modal === 'add_member' && (
        <div className="modal-backdrop" onClick={closeModal}>
          <div className="modal-sheet" onClick={(e) => e.stopPropagation()}>
            <h3 style={{ marginTop: 0 }}>{editingMemberId ? 'Edit Member' : 'Add Trip Member'}</h3>
            {modalError && <p className="text-error">{modalError}</p>}
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                setModalError(null);
                try {
                  if (editingMemberId) {
                    const initPaise = mInitAmt.trim() ? parseToPaise(mInitAmt) : 0;
                    await TripRepository.updateMember({
                      tripId: trip.id,
                      memberId: editingMemberId,
                      fullName: mName,
                      phone: mPhone,
                      role: mRole,
                      actorUserId: userId,
                    });
                    const existingInit = contributions.find(
                      (c) => !c.isDeleted && c.memberId === editingMemberId && c.isInitial
                    );
                    if (existingInit) {
                      if (initPaise <= 0) {
                        await TripRepository.softDeleteContribution(
                          trip.id,
                          existingInit.id,
                          userId
                        );
                      } else if (
                        initPaise !== existingInit.amountPaise ||
                        mInitMethod !== existingInit.paymentMethod
                      ) {
                        await TripRepository.updateContribution({
                          tripId: trip.id,
                          contributionId: existingInit.id,
                          memberId: editingMemberId,
                          amountPaise: initPaise,
                          paymentMethod: mInitMethod,
                          description: existingInit.description || 'Initial Contribution',
                          actorUserId: userId,
                        });
                      }
                    } else if (initPaise > 0) {
                      await TripRepository.addContribution({
                        tripId: trip.id,
                        memberId: editingMemberId,
                        amountPaise: initPaise,
                        paymentMethod: mInitMethod,
                        isInitial: true,
                        description: 'Initial Contribution',
                        actorUserId: userId,
                      });
                    }
                  } else {
                    const initPaise = mInitAmt.trim() ? parseToPaise(mInitAmt) : 0;
                    await TripRepository.addMember({
                      tripId: trip.id,
                      fullName: mName,
                      phone: mPhone,
                      role: mRole,
                      initialContributionPaise: initPaise,
                      initialPaymentMethod: mInitMethod,
                      actorUserId: userId,
                    });
                  }
                  closeModal();
                  await loadBundle();
                } catch (err) {
                  setModalError(err instanceof Error ? err.message : String(err));
                }
              }}
            >
              <label className="label">Full Name *</label>
              <input className="field" value={mName} onChange={(e) => setMName(e.target.value)} required />
              <label className="label">Phone (Optional)</label>
              <input className="field" value={mPhone} onChange={(e) => setMPhone(e.target.value)} />
              <label className="label">Role</label>
              <select
                className="field"
                value={
                  !editingMemberId &&
                  ((hasOwner && mRole === 'owner') || (hasAdmin && mRole === 'admin'))
                    ? 'member'
                    : mRole
                }
                onChange={(e) => setMRole(e.target.value as MemberRole)}
              >
                {(!hasOwner || (editingMemberId && mRole === 'owner')) && (
                  <option value="owner">Owner</option>
                )}
                {(!hasAdmin || (editingMemberId && mRole === 'admin')) && (
                  <option value="admin">Admin</option>
                )}
                <option value="member">Member</option>
                <option value="viewer">Viewer</option>
              </select>
              <div className="grid-2">
                <div>
                  <label className="label">Initial Contribution</label>
                  <input
                    className="field"
                    type="number"
                    step="0.01"
                    value={mInitAmt}
                    onChange={(e) => setMInitAmt(e.target.value)}
                  />
                </div>
                <div>
                  <label className="label">Payment Method</label>
                  <select
                    className="field"
                    value={mInitMethod}
                    onChange={(e) => setMInitMethod(e.target.value as PaymentMethod)}
                  >
                    {PAYMENT_METHODS.map((pm) => (
                      <option key={pm.value} value={pm.value}>
                        {pm.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              <div className="row-between">
                <button type="button" className="btn btn-outline" onClick={closeModal}>
                  Cancel
                </button>
                <button type="submit" className="btn btn-primary">
                  {editingMemberId ? 'Save Changes' : 'Add Member'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {modal === 'add_contrib' && (
        <div className="modal-backdrop" onClick={closeModal}>
          <div className="modal-sheet" onClick={(e) => e.stopPropagation()}>
            <h3 style={{ marginTop: 0 }}>
              {editingContributionId ? 'Edit Contribution' : 'Add Contribution'}
            </h3>
            {modalError && <p className="text-error">{modalError}</p>}
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                setModalError(null);
                try {
                  if (editingContributionId) {
                    await TripRepository.updateContribution({
                      tripId: trip.id,
                      contributionId: editingContributionId,
                      memberId: cMemberId,
                      amountPaise: parseToPaise(cAmount),
                      paymentMethod: cMethod,
                      description: cDesc,
                      actorUserId: userId,
                    });
                  } else {
                    await TripRepository.addContribution({
                      tripId: trip.id,
                      memberId: cMemberId,
                      amountPaise: parseToPaise(cAmount),
                      paymentMethod: cMethod,
                      description: cDesc,
                      actorUserId: userId,
                    });
                  }
                  closeModal();
                  await loadBundle();
                } catch (err) {
                  setModalError(err instanceof Error ? err.message : String(err));
                }
              }}
            >
              <label className="label">Member</label>
              <select
                className="field"
                value={cMemberId}
                onChange={(e) => setCMemberId(e.target.value)}
              >
                {activeMembers.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.fullName}
                  </option>
                ))}
              </select>
              <label className="label">Amount *</label>
              <input
                className="field"
                type="number"
                step="0.01"
                value={cAmount}
                onChange={(e) => setCAmount(e.target.value)}
                required
              />
              <label className="label">Payment Method</label>
              <select
                className="field"
                value={cMethod}
                onChange={(e) => setCMethod(e.target.value as PaymentMethod)}
              >
                {PAYMENT_METHODS.map((pm) => (
                  <option key={pm.value} value={pm.value}>
                    {pm.label}
                  </option>
                ))}
              </select>
              <label className="label">Description</label>
              <input className="field" value={cDesc} onChange={(e) => setCDesc(e.target.value)} />
              <div className="row-between">
                <button type="button" className="btn btn-outline" onClick={closeModal}>
                  Cancel
                </button>
                <button type="submit" className="btn btn-primary">
                  Save Contribution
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

      {modal === 'transfer' && (
        <div className="modal-backdrop" onClick={closeModal}>
          <div className="modal-sheet" onClick={(e) => e.stopPropagation()}>
            <h3 style={{ marginTop: 0 }}>Cash & Online Balance</h3>
            <p className="text-muted" style={{ fontSize: 13, marginTop: -4, marginBottom: 12 }}>
              Enter how much money is currently in Cash and how much is Online. You can change these anytime.
            </p>
            {modalError && <p className="text-error">{modalError}</p>}
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                setModalError(null);
                try {
                  const cashPaise = cashInput.trim() === '' ? 0 : parseToPaise(cashInput);
                  const onlinePaise = onlineInput.trim() === '' ? 0 : parseToPaise(onlineInput);
                  await TripRepository.updateTripCashOnline({
                    tripId: trip.id,
                    cashPaise,
                    onlinePaise,
                    actorUserId: userId,
                  });
                  closeModal();
                  await loadBundle();
                } catch (err) {
                  setModalError(err instanceof Error ? err.message : String(err));
                }
              }}
            >
              <label className="label">Cash Amount ({cur})</label>
              <input
                className="field"
                type="number"
                step="0.01"
                placeholder="e.g. 3000"
                value={cashInput}
                onChange={(e) => setCashInput(e.target.value)}
              />
              <label className="label">Online Amount ({cur})</label>
              <input
                className="field"
                type="number"
                step="0.01"
                placeholder="e.g. 2000"
                value={onlineInput}
                onChange={(e) => setOnlineInput(e.target.value)}
              />
              <div
                className="card"
                style={{ padding: '10px 12px', marginBottom: 12, fontSize: 13 }}
              >
                <div className="row-between">
                  <span className="text-muted">Cash + Online Total</span>
                  <strong>
                    {formatCurrency(
                      (cashInput.trim() === '' ? 0 : Math.round(Number(cashInput) * 100) || 0) +
                        (onlineInput.trim() === '' ? 0 : Math.round(Number(onlineInput) * 100) || 0),
                      cur
                    )}
                  </strong>
                </div>
                <div className="row-between" style={{ marginTop: 4 }}>
                  <span className="text-muted">Remaining Group Fund</span>
                  <strong>{formatCurrency(summary.remainingGroupFundPaise, cur)}</strong>
                </div>
              </div>
              <div className="row-between" style={{ gap: 8, flexWrap: 'wrap' }}>
                <button type="button" className="btn btn-outline" onClick={closeModal}>
                  Cancel
                </button>
                <div style={{ display: 'flex', gap: 8 }}>
                  {(trip.manualCashPaise !== undefined || trip.manualOnlinePaise !== undefined) && (
                    <button
                      type="button"
                      className="btn btn-outline btn-sm"
                      onClick={async () => {
                        setModalError(null);
                        try {
                          await TripRepository.updateTripCashOnline({
                            tripId: trip.id,
                            cashPaise: undefined,
                            onlinePaise: undefined,
                            actorUserId: userId,
                          });
                          closeModal();
                          await loadBundle();
                        } catch (err) {
                          setModalError(err instanceof Error ? err.message : String(err));
                        }
                      }}
                    >
                      Auto
                    </button>
                  )}
                  <button type="submit" className="btn btn-primary">
                    Save Cash & Online
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}

      {modal === 'add_expense' && (
        <div className="modal-backdrop" onClick={closeModal}>
          <div className="modal-sheet" onClick={(e) => e.stopPropagation()}>
            <h3 style={{ marginTop: 0 }}>{editingExpenseId ? 'Edit Expense' : 'Add Expense'}</h3>
            {modalError && <p className="text-error">{modalError}</p>}
            <form onSubmit={handleSaveExpense}>
              <label className="label">Expense Title *</label>
              <input
                className="field"
                value={eTitle}
                onChange={(e) => setETitle(e.target.value)}
                required
              />
              <div className="grid-2">
                <div>
                  <label className="label">Amount *</label>
                  <input
                    className="field"
                    type="number"
                    step="0.01"
                    value={eAmount}
                    onChange={(e) => setEAmount(e.target.value)}
                    required
                  />
                </div>
                <div>
                  <label className="label">Category (Select or Type Custom)</label>
                  <input
                    className="field"
                    list="expense-category-list"
                    value={eCategory}
                    onChange={(e) => setECategory(e.target.value)}
                    placeholder="Select or type category (optional)"
                  />
                  <datalist id="expense-category-list">
                    {CATEGORIES.map((c) => (
                      <option key={c} value={c.toUpperCase()} />
                    ))}
                  </datalist>
                </div>
              </div>
              <div className="grid-2">
                <div>
                  <label className="label">Payment Source</label>
                  <select
                    className="field"
                    value={eSource}
                    onChange={(e) => setESource(e.target.value as PaymentSource | 'multi_payer')}
                  >
                    <option value="common_fund">Common Group Fund</option>
                    <option value="personal_member">Personal Member</option>
                    {!editingExpenseId && (
                      <option value="multi_payer">Multiple Members (Split Payers)</option>
                    )}
                  </select>
                </div>
                <div>
                  <label className="label">Payment Method</label>
                  <select
                    className="field"
                    value={eMethod}
                    onChange={(e) => setEMethod(e.target.value as PaymentMethod)}
                  >
                    {PAYMENT_METHODS.map((pm) => (
                      <option key={pm.value} value={pm.value}>
                        {pm.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              {eSource === 'personal_member' && (
                <>
                  <label className="label">Paid By</label>
                  <select
                    className="field"
                    value={ePaidBy}
                    onChange={(e) => setEPaidBy(e.target.value)}
                  >
                    {activeMembers.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.fullName}
                      </option>
                    ))}
                  </select>
                </>
              )}
              {eSource === 'multi_payer' && (
                <div className="card" style={{ marginBottom: 10, padding: 10 }}>
                  <div className="row-between" style={{ marginBottom: 8 }}>
                    <strong style={{ fontSize: 13 }}>Who Paid & How Much?</strong>
                    <button
                      type="button"
                      className="btn btn-sm btn-outline"
                      onClick={() => {
                        const billPaise = eAmount.trim() ? parseToPaise(eAmount) : 0;
                        if (billPaise <= 0 || activeMembers.length === 0) return;
                        const selected = activeMembers.filter(
                          (m) => Number.parseFloat(ePayerAmounts[m.id] || '0') > 0
                        );
                        const target =
                          selected.length >= 2 ? selected : activeMembers.slice(0, Math.min(2, activeMembers.length));
                        const eq = equalSplit(
                          billPaise,
                          target.map((m) => m.id)
                        );
                        setEPayerAmounts(
                          Object.fromEntries(eq.map((s) => [s.memberId, toEditableAmount(s.sharePaise)]))
                        );
                      }}
                    >
                      Split Payers Equally
                    </button>
                  </div>
                  {activeMembers.map((m) => (
                    <div
                      key={m.id}
                      className="row-between"
                      style={{ gap: 8, marginBottom: 6 }}
                    >
                      <span style={{ fontSize: 13, fontWeight: 600 }}>{m.fullName}</span>
                      <input
                        className="field"
                        type="number"
                        step="0.01"
                        placeholder="0"
                        style={{ width: 130, marginBottom: 0 }}
                        value={ePayerAmounts[m.id] ?? ''}
                        onChange={(e) =>
                          setEPayerAmounts({ ...ePayerAmounts, [m.id]: e.target.value })
                        }
                      />
                    </div>
                  ))}
                  {(() => {
                    const paidSum = activeMembers.reduce((acc, m) => {
                      const v = Number.parseFloat(ePayerAmounts[m.id] || '0');
                      return acc + (Number.isFinite(v) && v > 0 ? Math.round(v * 100) : 0);
                    }, 0);
                    const billPaise = (() => {
                      try {
                        return eAmount.trim() ? parseToPaise(eAmount) : 0;
                      } catch {
                        return 0;
                      }
                    })();
                    const matches = billPaise > 0 && paidSum === billPaise;
                    return (
                      <div
                        className={matches ? 'text-success' : 'text-muted'}
                        style={{ fontSize: 12, fontWeight: 600, marginTop: 4 }}
                      >
                        Paid Total: {formatCurrency(paidSum, cur)} / {formatCurrency(billPaise, cur)}
                      </div>
                    );
                  })()}
                </div>
              )}
              <div className="grid-2">
                <div>
                  <label className="label">Split Method</label>
                  <select
                    className="field"
                    value={eSplitMethod}
                    onChange={(e) => setESplitMethod(e.target.value as SplitMethod)}
                  >
                    <option value="equal">Equal Split</option>
                    <option value="selected_members">Selected Members</option>
                    <option value="custom">Custom Split</option>
                  </select>
                </div>
                <div>
                  <label className="label">Date *</label>
                  <input
                    className="field"
                    type="date"
                    value={eDate}
                    onChange={(e) => setEDate(e.target.value)}
                    required
                  />
                </div>
              </div>

              {eSplitMethod === 'selected_members' && (
                <div className="chip-row">
                  {activeMembers.map((m) => {
                    const checked = eSelectedMembers.includes(m.id);
                    return (
                      <button
                        key={m.id}
                        type="button"
                        className={`chip ${checked ? 'active' : ''}`}
                        onClick={() =>
                          setESelectedMembers(
                            checked
                              ? eSelectedMembers.filter((id) => id !== m.id)
                              : [...eSelectedMembers, m.id]
                          )
                        }
                      >
                        {m.fullName}
                      </button>
                    );
                  })}
                </div>
              )}

              {(eSplitMethod === 'custom' ||
                eSplitMethod === 'percentage' ||
                eSplitMethod === 'unequal') &&
                activeMembers.map((m) => (
                  <div key={m.id}>
                    <label className="label">
                      {m.fullName}{' '}
                      {eSplitMethod === 'percentage'
                        ? '(%)'
                        : eSplitMethod === 'unequal'
                          ? '(Weight)'
                          : '(Amount)'}
                    </label>
                    <input
                      className="field"
                      type="number"
                      step="0.01"
                      value={eCustomInputs[m.id] ?? ''}
                      onChange={(e) =>
                        setECustomInputs({ ...eCustomInputs, [m.id]: e.target.value })
                      }
                    />
                  </div>
                ))}

              <label className="label">Attach Receipt Image (Optional)</label>
              <input
                className="field"
                type="file"
                accept="image/*"
                onChange={handleReceiptPick}
              />

              <div className="row-between">
                <button type="button" className="btn btn-outline" onClick={closeModal}>
                  Cancel
                </button>
                <button type="submit" className="btn btn-primary">
                  Save Expense
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {modal === 'settle' && (
        <div className="modal-backdrop" onClick={closeModal}>
          <div className="modal-sheet" onClick={(e) => e.stopPropagation()}>
            <h3 style={{ marginTop: 0 }}>
              {sCustomMode
                ? 'Record Settlement'
                : `Settle: ${memberNameById[sFromId]} → ${memberNameById[sToId]}`}
            </h3>
            {modalError && <p className="text-error">{modalError}</p>}
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                setModalError(null);
                try {
                  if (sFromId === sToId) {
                    throw new Error('Payer and receiver cannot be the same member.');
                  }
                  await TripRepository.recordSettlement({
                    tripId: trip.id,
                    fromMemberId: sFromId,
                    toMemberId: sToId,
                    amountPaise: parseToPaise(sAmount),
                    paymentMethod: sMethod,
                    actorUserId: userId,
                  });
                  closeModal();
                  await loadBundle();
                } catch (err) {
                  setModalError(err instanceof Error ? err.message : String(err));
                }
              }}
            >
              {sCustomMode && (
                <div className="grid-2">
                  <div>
                    <label className="label">From (Payer)</label>
                    <select
                      className="field"
                      value={sFromId}
                      onChange={(e) => setSFromId(e.target.value)}
                    >
                      {activeMembers.map((m) => (
                        <option key={m.id} value={m.id}>
                          {m.fullName}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="label">To (Receiver)</label>
                    <select
                      className="field"
                      value={sToId}
                      onChange={(e) => setSToId(e.target.value)}
                    >
                      {activeMembers.map((m) => (
                        <option key={m.id} value={m.id}>
                          {m.fullName}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              )}
              <label className="label">Amount (Full or Partial)</label>
              <input
                className="field"
                type="number"
                step="0.01"
                value={sAmount}
                onChange={(e) => setSAmount(e.target.value)}
                required
              />
              <label className="label">Payment Method</label>
              <select
                className="field"
                value={sMethod}
                onChange={(e) => setSMethod(e.target.value as PaymentMethod)}
              >
                {PAYMENT_METHODS.map((pm) => (
                  <option key={pm.value} value={pm.value}>
                    {pm.label}
                  </option>
                ))}
              </select>
              <div className="row-between">
                <button type="button" className="btn btn-outline" onClick={closeModal}>
                  Cancel
                </button>
                <button type="submit" className="btn btn-teal">
                  Confirm Settlement
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {modal === 'receipt' && activeReceipt && (
        <div className="modal-backdrop" onClick={closeModal}>
          <div className="modal-sheet" onClick={(e) => e.stopPropagation()}>
            <h3 style={{ marginTop: 0 }}>Cached Receipt ({activeReceipt.fileName})</h3>
            {activeReceipt.dataUrl && (
              <img
                src={activeReceipt.dataUrl}
                alt={activeReceipt.fileName}
                style={{ width: '100%', borderRadius: 12, marginBottom: 12 }}
              />
            )}
            <button className="btn btn-primary" style={{ width: '100%' }} onClick={closeModal}>
              Close
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
