import React, { useEffect, useState } from 'react';
import { Edit3, FileDown, MapPin, Navigation, Plus, Share2, Trash2, UserMinus, UserPlus } from 'lucide-react';
import { v4 as uuidv4 } from 'uuid';
import { TripRepository } from '../data/tripRepository';
import { syncPendingQueue } from '../services/firebaseSync';
import { exportBudgetPlanPdf } from '../services/pdfReports';
import {
  cacheSelectedPlace,
  computeShortestRoute,
  formatDuration,
  recalculateRouteFuel,
  switchRouteOption,
  type RoutePreference,
} from '../services/routePlanner';
import type { BudgetPlan, PlannedBudgetItem } from '../types/models';
import { formatCurrency, parseToPaise, toEditableAmount } from '../utils/currency';
import { getCurrentHistoryState, pushAppHistory } from '../utils/navigationHistory';
import { LocationSearchInput } from './LocationSearchInput';
import { RouteMap } from './RouteMap';

const PRESETS = [
  'Petrol',
  'Toll',
  'Hotel Stay',
  'Lunch',
  'Dinner',
  'Police Fine',
  'Water Bottle',
  'Snacks',
];

export const BudgetPlannerView: React.FC<{
  isReadOnly: boolean;
  isOnline: boolean;
}> = ({ isReadOnly, isOnline }) => {
  const [plans, setPlans] = useState<BudgetPlan[]>([]);
  const [selectedPlanId, setSelectedPlanId] = useState<string | null>(null);

  // Create / Rename plan
  const [showPlanModal, setShowPlanModal] = useState(false);
  const ignoringPopModalRef = React.useRef(false);

  useEffect(() => {
    const onPopState = () => {
      if (ignoringPopModalRef.current) {
        ignoringPopModalRef.current = false;
        return;
      }
      setShowPlanModal(getCurrentHistoryState().modal === 'plan');
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  const openPlanModal = () => {
    setShowPlanModal(true);
    const current = getCurrentHistoryState();
    if (current.modal !== 'plan') {
      pushAppHistory({
        view: current.view,
        section: current.section,
        tripId: current.tripId,
        tab: current.tab,
        memberId: current.memberId,
        modal: 'plan',
      });
    }
  };

  const closePlanModal = () => {
    setShowPlanModal(false);
    if (getCurrentHistoryState().modal === 'plan') {
      ignoringPopModalRef.current = true;
      window.history.back();
    }
  };
  const [editingPlan, setEditingPlan] = useState<BudgetPlan | null>(null);
  const [planName, setPlanName] = useState('');
  const [planMemberCount, setPlanMemberCount] = useState('4');

  // Add / Edit item
  const [editingItemId, setEditingItemId] = useState<string | null>(null);
  const [itemTitle, setItemTitle] = useState('');
  const [itemAmount, setItemAmount] = useState('');
  const [itemPerPerson, setItemPerPerson] = useState(false);

  // Edit member name
  const [editingMemberIdx, setEditingMemberIdx] = useState<number | null>(null);
  const [memberDraft, setMemberDraft] = useState('');

  // Route & Petrol planner
  const [rStart, setRStart] = useState('');
  const [rStopInput, setRStopInput] = useState('');
  const [rStops, setRStops] = useState<string[]>([]);
  const [rReturn, setRReturn] = useState(true);
  const [rMileage, setRMileage] = useState('18');
  const [rPetrolPrice, setRPetrolPrice] = useState('105');
  const [rLoading, setRLoading] = useState(false);
  const [rError, setRError] = useState<string | null>(null);
  const [rPreference, setRPreference] = useState<RoutePreference>('shortest');

  // Days / Nights Stay & Food calculator
  const [sDays, setSDays] = useState('3');
  const [sNights, setSNights] = useState('2');
  const [sRooms, setSRooms] = useState('2');
  const [sRoomRate, setSRoomRate] = useState('1500');
  const [sFoodPerDay, setSFoodPerDay] = useState('500');

  const loadPlans = async () => {
    const list = await TripRepository.getBudgetPlans();
    setPlans(list);
    if (list.length > 0 && (!selectedPlanId || !list.some((p) => p.id === selectedPlanId))) {
      setSelectedPlanId(list[0].id);
    } else if (list.length === 0) {
      setSelectedPlanId(null);
    }
  };

  useEffect(() => {
    void loadPlans();
    if (isOnline) {
      void syncPendingQueue(true).then((res) => {
        if (res.syncedCount > 0) {
          void loadPlans();
        }
      });
    }
  }, [isOnline]);

  const persistPlan = async (plan: BudgetPlan) => {
    await TripRepository.saveBudgetPlan(plan);
    await loadPlans();
    if (isOnline) {
      void syncPendingQueue(true);
    }
  };

  const activePlan = plans.find((p) => p.id === selectedPlanId) ?? null;

  // Keep Route Planner inputs in sync with the active plan's saved route
  useEffect(() => {
    const rp = activePlan?.routePlan;
    setRError(null);
    setRStopInput('');
    if (rp) {
      setRStart(rp.startSpot);
      setRStops(rp.stops);
      setRReturn(rp.returnToStart);
      setRMileage(String(rp.mileageKmPerL));
      setRPetrolPrice(String(rp.petrolPricePerL));
    } else {
      setRStart('');
      setRStops([]);
      setRReturn(true);
      setRMileage('18');
      setRPetrolPrice('105');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activePlan?.id]);

  const calcForCount = (plan: BudgetPlan, n: number) => {
    const safeN = Math.max(1, n);
    let total = 0;
    for (const it of plan.items) {
      total += it.isPerPerson ? it.amountPaise * safeN : it.amountPaise;
    }
    return {
      n: safeN,
      totalPaise: total,
      perHeadPaise: Math.round(total / safeN),
    };
  };

  return (
    <div>
      <div className="row-between" style={{ marginBottom: 10 }}>
        <h3 style={{ margin: 0 }}>Tentative Budget Planners</h3>
        {!isReadOnly && (
          <button
            className="btn btn-sm btn-teal"
            onClick={() => {
              setEditingPlan(null);
              setPlanName('');
              setPlanMemberCount('4');
              openPlanModal();
            }}
          >
            <Plus size={14} /> New Plan
          </button>
        )}
      </div>

      {plans.length > 0 && (
        <div className="chip-row">
          {plans.map((p) => (
            <button
              key={p.id}
              className={`chip ${p.id === selectedPlanId ? 'active' : ''}`}
              onClick={() => setSelectedPlanId(p.id)}
            >
              {p.tripName}
            </button>
          ))}
        </div>
      )}

      {!activePlan ? (
        <div className="card" style={{ textAlign: 'center', padding: 28 }}>
          <h4 style={{ margin: '0 0 6px' }}>No Tentative Plans Yet</h4>
          <p className="text-muted">
            Create a tentative trip budget plan (e.g. Goa Plan) to estimate Petrol, Toll, Hotel,
            Food, and Per-Head cost before creating a real trip.
          </p>
        </div>
      ) : (
        (() => {
          const cur = activePlan.currency;
          const peopleCount = Math.max(1, activePlan.memberNames.length);
          const currentEst = calcForCount(activePlan, peopleCount);
          const minusOne = peopleCount > 1 ? calcForCount(activePlan, peopleCount - 1) : null;
          const plusOne = calcForCount(activePlan, peopleCount + 1);

          return (
            <>
              <div className="hero-card">
                <div className="row-between">
                  <div>
                    <div style={{ fontSize: 12, color: '#CBD5E1' }}>
                      Tentative Plan (Estimate Only)
                    </div>
                    <strong style={{ fontSize: 18 }}>{activePlan.tripName}</strong>
                  </div>
                  <div style={{ display: 'flex', gap: 6 }}>
                    <button
                      className="icon-btn"
                      title="Download Budget Plan PDF"
                      onClick={() =>
                        exportBudgetPlanPdf({ plan: activePlan, action: 'download' })
                      }
                    >
                      <FileDown size={16} />
                    </button>
                    <button
                      className="icon-btn"
                      title="Share Budget Plan PDF"
                      onClick={() =>
                        exportBudgetPlanPdf({ plan: activePlan, action: 'share' })
                      }
                    >
                      <Share2 size={16} />
                    </button>
                    {!isReadOnly && (
                      <>
                        <button
                          className="icon-btn"
                          title="Edit Plan Name"
                          onClick={() => {
                            setEditingPlan(activePlan);
                            setPlanName(activePlan.tripName);
                            openPlanModal();
                          }}
                        >
                          <Edit3 size={16} />
                        </button>
                        <button
                          className="icon-btn"
                          title="Delete Plan"
                          style={{
                            color: '#FCA5A5',
                            borderColor: 'rgba(252,165,165,0.4)',
                            width: 'auto',
                            padding: '0 10px',
                            gap: 4,
                            fontSize: 12,
                            fontWeight: 600,
                          }}
                          onClick={async () => {
                            if (
                              !window.confirm(
                                `Delete tentative plan "${activePlan.tripName}"?`
                              )
                            ) {
                              return;
                            }
                            await TripRepository.deleteBudgetPlan(activePlan.id);
                            await loadPlans();
                            if (isOnline) void syncPendingQueue(true);
                          }}
                        >
                          <Trash2 size={15} />
                          <span>Delete</span>
                        </button>
                      </>
                    )}
                  </div>
                </div>

                <div className="hero-amount">
                  {formatCurrency(currentEst.totalPaise, cur)}
                </div>
                <div className="grid-2">
                  <div className="hero-pill">
                    <div className="hero-pill-label">Members</div>
                    <div className="hero-pill-value">{peopleCount}</div>
                  </div>
                  <div className="hero-pill">
                    <div className="hero-pill-label">Per Head</div>
                    <div className="hero-pill-value">
                      {formatCurrency(currentEst.perHeadPaise, cur)}
                    </div>
                  </div>
                </div>
              </div>

              {activePlan.items.length > 0 && (
                <div className="card">
                  <strong style={{ display: 'block', marginBottom: 8 }}>
                    If 1 Person Changes (Total & Per Head)
                  </strong>
                  <div
                    style={{
                      display: 'grid',
                      gridTemplateColumns: minusOne ? 'repeat(3, 1fr)' : 'repeat(2, 1fr)',
                      gap: 8,
                    }}
                  >
                    {minusOne && (
                      <div
                        style={{
                          padding: 10,
                          borderRadius: 10,
                          background: 'var(--surface-alt)',
                          border: '1px solid var(--border)',
                          textAlign: 'center',
                        }}
                      >
                        <div className="text-muted">{minusOne.n} Persons (-1)</div>
                        <strong style={{ display: 'block', fontSize: 13 }}>
                          {formatCurrency(minusOne.perHeadPaise, cur)}/head
                        </strong>
                        <span className="text-muted">
                          Total: {formatCurrency(minusOne.totalPaise, cur)}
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
                      <div className="text-muted">{plusOne.n} Persons (+1)</div>
                      <strong style={{ display: 'block', fontSize: 13 }}>
                        {formatCurrency(plusOne.perHeadPaise, cur)}/head
                      </strong>
                      <span className="text-muted">
                        Total: {formatCurrency(plusOne.totalPaise, cur)}
                      </span>
                    </div>
                  </div>
                </div>
              )}

              <div className="card">
                <div className="row-between" style={{ marginBottom: 8 }}>
                  <strong>Members ({peopleCount})</strong>
                  {!isReadOnly && (
                    <button
                      className="btn btn-sm btn-outline"
                      onClick={async () => {
                        const nextName = `Member ${activePlan.memberNames.length + 1}`;
                        await persistPlan({
                          ...activePlan,
                          memberNames: [...activePlan.memberNames, nextName],
                        });
                      }}
                    >
                      <UserPlus size={14} /> Add Member
                    </button>
                  )}
                </div>
                {activePlan.memberNames.map((mName, idx) => (
                  <div
                    key={idx}
                    className="row-between"
                    style={{
                      padding: '6px 0',
                      borderBottom: '1px solid var(--border)',
                      fontSize: 13,
                    }}
                  >
                    {editingMemberIdx === idx && !isReadOnly ? (
                      <form
                        style={{ display: 'flex', gap: 6, flex: 1 }}
                        onSubmit={async (e) => {
                          e.preventDefault();
                          const next = [...activePlan.memberNames];
                          next[idx] = memberDraft.trim() || `Member ${idx + 1}`;
                          setEditingMemberIdx(null);
                          await persistPlan({ ...activePlan, memberNames: next });
                        }}
                      >
                        <input
                          className="field"
                          style={{ marginBottom: 0, padding: '6px 8px' }}
                          value={memberDraft}
                          onChange={(e) => setMemberDraft(e.target.value)}
                          autoFocus
                        />
                        <button type="submit" className="btn btn-sm btn-teal">
                          Save
                        </button>
                      </form>
                    ) : (
                      <>
                        <span>{mName}</span>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                          <strong className="text-teal">
                            {formatCurrency(currentEst.perHeadPaise, cur)}
                          </strong>
                          {!isReadOnly && (
                            <>
                              <button
                                className="btn btn-sm btn-outline"
                                title="Rename Member"
                                onClick={() => {
                                  setEditingMemberIdx(idx);
                                  setMemberDraft(mName);
                                }}
                              >
                                <Edit3 size={12} />
                              </button>
                              {activePlan.memberNames.length > 1 && (
                                <button
                                  className="btn btn-sm btn-danger"
                                  title="Remove Member"
                                  onClick={async () => {
                                    const next = activePlan.memberNames.filter((_, i) => i !== idx);
                                    await persistPlan({ ...activePlan, memberNames: next });
                                  }}
                                >
                                  <UserMinus size={12} />
                                </button>
                              )}
                            </>
                          )}
                        </div>
                      </>
                    )}
                  </div>
                ))}
              </div>

              {!isReadOnly && (
                <div className="card">
                  <strong style={{ display: 'block', marginBottom: 8 }}>
                    {editingItemId ? 'Edit Planned Item' : 'Add Tentative Expense Item'}
                  </strong>
                  <div className="chip-row">
                    {PRESETS.map((preset) => (
                      <button
                        key={preset}
                        type="button"
                        className={`chip ${itemTitle === preset ? 'active' : ''}`}
                        onClick={() => setItemTitle(preset)}
                      >
                        {preset}
                      </button>
                    ))}
                  </div>
                  <form
                    onSubmit={async (e) => {
                      e.preventDefault();
                      if (!itemTitle.trim() || !itemAmount.trim()) return;
                      try {
                        const amt = parseToPaise(itemAmount);
                        if (amt <= 0) return;
                        let nextItems: PlannedBudgetItem[];
                        if (editingItemId) {
                          nextItems = activePlan.items.map((it) =>
                            it.id === editingItemId
                              ? {
                                  ...it,
                                  title: itemTitle.trim(),
                                  amountPaise: amt,
                                  isPerPerson: itemPerPerson,
                                }
                              : it
                          );
                        } else {
                          nextItems = [
                            ...activePlan.items,
                            {
                              id: uuidv4(),
                              title: itemTitle.trim(),
                              amountPaise: amt,
                              isPerPerson: itemPerPerson,
                            },
                          ];
                        }
                        setEditingItemId(null);
                        setItemTitle('');
                        setItemAmount('');
                        await persistPlan({ ...activePlan, items: nextItems });
                      } catch (err) {
                        window.alert(err instanceof Error ? err.message : String(err));
                      }
                    }}
                  >
                    <div className="grid-2">
                      <div>
                        <label className="label">Item Name</label>
                        <input
                          className="field"
                          value={itemTitle}
                          onChange={(e) => setItemTitle(e.target.value)}
                          placeholder="e.g. Petrol, Toll, Snacks..."
                          required
                        />
                      </div>
                      <div>
                        <label className="label">
                          {itemPerPerson ? 'Amount Per Person' : 'Total Group Amount'}
                        </label>
                        <input
                          className="field"
                          type="number"
                          step="0.01"
                          value={itemAmount}
                          onChange={(e) => setItemAmount(e.target.value)}
                          placeholder="e.g. 1500"
                          required
                        />
                      </div>
                    </div>
                    <div className="chip-row" style={{ marginBottom: 10 }}>
                      <button
                        type="button"
                        className={`chip ${!itemPerPerson ? 'active' : ''}`}
                        onClick={() => setItemPerPerson(false)}
                      >
                        Fixed Group Cost
                      </button>
                      <button
                        type="button"
                        className={`chip ${itemPerPerson ? 'active' : ''}`}
                        onClick={() => setItemPerPerson(true)}
                      >
                        Per Person (× {peopleCount})
                      </button>
                    </div>
                    <div className="row-between">
                      {editingItemId && (
                        <button
                          type="button"
                          className="btn btn-outline"
                          onClick={() => {
                            setEditingItemId(null);
                            setItemTitle('');
                            setItemAmount('');
                          }}
                        >
                          Cancel Edit
                        </button>
                      )}
                      <button type="submit" className="btn btn-teal" style={{ marginLeft: 'auto' }}>
                        <Plus size={16} /> {editingItemId ? 'Save Item' : 'Add Estimate'}
                      </button>
                    </div>
                  </form>
                </div>
              )}

              <h4 style={{ margin: '10px 0 8px' }}>Planned Items ({activePlan.items.length})</h4>
              {activePlan.items.length === 0 ? (
                <div className="card text-muted">No tentative items added yet.</div>
              ) : (
                activePlan.items.map((it) => {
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
                      <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                        <strong>{formatCurrency(effective, cur)}</strong>
                        {!isReadOnly && (
                          <>
                            <button
                              className="btn btn-sm btn-outline"
                              title="Edit Item"
                              onClick={() => {
                                setEditingItemId(it.id);
                                setItemTitle(it.title);
                                setItemAmount(toEditableAmount(it.amountPaise));
                                setItemPerPerson(Boolean(it.isPerPerson));
                              }}
                            >
                              <Edit3 size={13} />
                            </button>
                            <button
                              className="btn btn-sm btn-danger"
                              title="Delete Item"
                              onClick={() =>
                                persistPlan({
                                  ...activePlan,
                                  items: activePlan.items.filter((x) => x.id !== it.id),
                                })
                              }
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
                <div className="row-between" style={{ marginBottom: 8 }}>
                  <strong style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                    <MapPin size={16} color="var(--teal)" /> Smart Spot & Route Planner (Free)
                  </strong>
                </div>
                <p className="text-muted" style={{ marginTop: 0 }}>
                  Find the shortest spot order to save KM, Petrol, and Travel Time.
                </p>

                {!isReadOnly && (
                  <>
                    {rError && <p className="text-error">{rError}</p>}
                    <label className="label">Starting Point</label>
                    <LocationSearchInput
                      value={rStart}
                      onChange={setRStart}
                      onSelect={(sg) => setRStart(sg.label)}
                      placeholder="e.g. Pune, Ujjain, Mumbai Airport"
                    />
                    <label className="label">Add Spot to Visit</label>
                    <LocationSearchInput
                      clearOnSelect
                      value={rStopInput}
                      onChange={setRStopInput}
                      onSelect={(sg) => {
                        setRStops((prev) => [...prev, sg.label]);
                      }}
                      placeholder="e.g. Mahakaleshwar Temple, Lonavala, Goa Beach"
                      rightAction={
                        <button
                          type="button"
                          className="btn btn-outline"
                          style={{ height: 42, marginBottom: 8 }}
                          onClick={() => {
                            if (!rStopInput.trim()) return;
                            setRStops([...rStops, rStopInput.trim()]);
                            setRStopInput('');
                          }}
                        >
                          <Plus size={16} />
                        </button>
                      }
                    />

                    {rStops.length > 0 && (
                      <div className="chip-row" style={{ marginBottom: 10 }}>
                        {rStops.map((s, idx) => (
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
                                  const next = [...rStops];
                                  [next[idx - 1], next[idx]] = [next[idx], next[idx - 1]];
                                  setRStops(next);
                                }}
                                style={{ background: 'none', border: 'none', color: 'inherit', cursor: 'pointer', padding: 0, fontWeight: 700 }}
                              >
                                ←
                              </button>
                            )}
                            {idx < rStops.length - 1 && (
                              <button
                                type="button"
                                title="Move stop later"
                                onClick={() => {
                                  const next = [...rStops];
                                  [next[idx], next[idx + 1]] = [next[idx + 1], next[idx]];
                                  setRStops(next);
                                }}
                                style={{ background: 'none', border: 'none', color: 'inherit', cursor: 'pointer', padding: 0, fontWeight: 700 }}
                              >
                                →
                              </button>
                            )}
                            <button
                              type="button"
                              title="Remove stop"
                              onClick={() => setRStops(rStops.filter((_, i) => i !== idx))}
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
                          value={rMileage}
                          onChange={(e) => setRMileage(e.target.value)}
                        />
                      </div>
                      <div>
                        <label className="label">Petrol Price (₹/L)</label>
                        <input
                          className="field"
                          type="number"
                          step="0.1"
                          value={rPetrolPrice}
                          onChange={(e) => setRPetrolPrice(e.target.value)}
                        />
                      </div>
                    </div>

                    <div className="row-between" style={{ marginBottom: 10 }}>
                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'center' }}>
                        <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 13 }}>
                          <input
                            type="checkbox"
                            checked={rReturn}
                            onChange={(e) => setRReturn(e.target.checked)}
                          />
                          Round Trip (Return to Start)
                        </label>
                        <select
                          aria-label="Route optimization preference"
                          value={rPreference}
                          onChange={(e) => setRPreference(e.target.value as RoutePreference)}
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
                      <button
                        type="button"
                        className="btn btn-primary"
                        disabled={rLoading}
                        onClick={async () => {
                          setRError(null);
                          setRLoading(true);
                          try {
                            const rp = activePlan.routePlan;
                            const startToUse = rStart.trim() || rp?.startSpot || '';
                            const stopsToUse = rStopInput.trim()
                              ? [...rStops, rStopInput.trim()]
                              : rStops.length > 0
                                ? rStops
                                : rp?.stops ?? [];
                            if (rStopInput.trim()) {
                              setRStops(stopsToUse);
                              setRStopInput('');
                            }
                            if (!rStart.trim() && startToUse) setRStart(startToUse);
                            if (rStops.length === 0 && stopsToUse.length > 0) setRStops(stopsToUse);

                            const mileageNum = Number.parseFloat(rMileage) || 18;
                            const priceNum = Number.parseFloat(rPetrolPrice) || 105;

                            const sameRouteAsSaved =
                              rp &&
                              (rp.alternatives?.length ?? 0) > 0 &&
                              (rp.routePreference ?? 'shortest') === rPreference &&
                              rp.startSpot.trim().toLowerCase() === startToUse.trim().toLowerCase() &&
                              rp.returnToStart === rReturn &&
                              rp.stops.length === stopsToUse.length &&
                              rp.stops.every(
                                (s, idx) => s.trim().toLowerCase() === stopsToUse[idx].trim().toLowerCase()
                              );

                            const summary = sameRouteAsSaved
                              ? recalculateRouteFuel(rp, mileageNum, priceNum)
                              : await computeShortestRoute({
                                  startSpot: startToUse,
                                  stops: stopsToUse,
                                  returnToStart: rReturn,
                                  mileageKmPerL: mileageNum,
                                  petrolPricePerL: priceNum,
                                  routePreference: rPreference,
                                });
                            await persistPlan({ ...activePlan, routePlan: summary });
                          } catch (err) {
                            setRError(err instanceof Error ? err.message : String(err));
                          } finally {
                            setRLoading(false);
                          }
                        }}
                      >
                        <Navigation size={15} />{' '}
                        {rLoading ? 'Calculating...' : 'Optimize Route & Petrol'}
                      </button>
                    </div>
                  </>
                )}

                {activePlan.routePlan && (
                  <div
                    style={{
                      padding: 12,
                      borderRadius: 12,
                      background: 'var(--surface-alt)',
                      border: '1px solid var(--border)',
                    }}
                  >
                    <RouteMap
                      routePlan={activePlan.routePlan}
                      onAddWaypoint={
                        isReadOnly
                          ? undefined
                          : async (place) => {
                              cacheSelectedPlace(place);
                              const rp = activePlan.routePlan!;
                              const nextStops = [...rp.stops, place.label];
                              setRStops(nextStops);
                              setRLoading(true);
                              setRError(null);
                              try {
                                const updated = await computeShortestRoute({
                                  startSpot: rp.startSpot,
                                  stops: nextStops,
                                  returnToStart: rp.returnToStart,
                                  mileageKmPerL: rp.mileageKmPerL,
                                  petrolPricePerL: rp.petrolPricePerL,
                                  routePreference: rp.routePreference ?? rPreference,
                                });
                                await persistPlan({ ...activePlan, routePlan: updated });
                              } catch (err) {
                                setRError(err instanceof Error ? err.message : String(err));
                              } finally {
                                setRLoading(false);
                              }
                            }
                      }
                    />

                    {(activePlan.routePlan.alternatives?.length ?? 0) > 1 && (
                      <div style={{ marginBottom: 10 }}>
                        <strong style={{ display: 'block', marginBottom: 6, fontSize: 12 }}>
                          Choose Route Option:
                        </strong>
                        <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                          {activePlan.routePlan.alternatives!.map((opt, idx) => {
                            const isSel = (activePlan.routePlan!.selectedOptionIndex ?? 0) === idx;
                            const seq = [opt.legs[0]?.from, ...opt.legs.map((l) => l.to)]
                              .filter(Boolean)
                              .join(' → ');
                            return (
                              <button
                                key={idx}
                                type="button"
                                disabled={rLoading}
                                onClick={async () => {
                                  if (isSel) return;
                                  setRLoading(true);
                                  try {
                                    const updated = await switchRouteOption(
                                      activePlan.routePlan!,
                                      idx
                                    );
                                    await persistPlan({ ...activePlan, routePlan: updated });
                                  } finally {
                                    setRLoading(false);
                                  }
                                }}
                                style={{
                                  textAlign: 'left',
                                  padding: '8px 10px',
                                  borderRadius: 10,
                                  cursor: 'pointer',
                                  border: isSel
                                    ? '1.5px solid var(--teal)'
                                    : '1px solid var(--border)',
                                  background: isSel
                                    ? 'rgba(13, 148, 136, 0.12)'
                                    : 'var(--surface)',
                                  color: 'var(--text)',
                                }}
                              >
                                <div className="row-between" style={{ fontSize: 12 }}>
                                  <strong>{opt.label}</strong>
                                  <strong className="text-teal">
                                    {opt.totalDistanceKm} km • {formatDuration(opt.totalDurationMinutes)} •{' '}
                                    {formatCurrency(opt.estimatedPetrolPaise, cur)}
                                  </strong>
                                </div>
                                <div className="text-muted" style={{ marginTop: 2, fontSize: 11 }}>
                                  {seq}
                                </div>
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    )}

                    {activePlan.routePlan.originalDistanceKm !== undefined && (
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
                            {activePlan.routePlan.originalDistanceKm} km •{' '}
                            {formatDuration(activePlan.routePlan.originalDurationMinutes ?? 0)} •{' '}
                            {formatCurrency(activePlan.routePlan.originalPetrolPaise ?? 0, cur)}
                          </span>
                        </div>
                        <div className="row-between" style={{ marginTop: 2 }}>
                          <span className="text-teal" style={{ fontWeight: 700 }}>
                            Suggested Best:
                          </span>
                          <strong className="text-teal">
                            {activePlan.routePlan.totalDistanceKm} km •{' '}
                            {formatDuration(activePlan.routePlan.totalDurationMinutes)} •{' '}
                            {formatCurrency(activePlan.routePlan.estimatedPetrolPaise, cur)}
                          </strong>
                        </div>
                        {(activePlan.routePlan.savedKm ?? 0) > 0 ? (
                          <div
                            style={{
                              marginTop: 6,
                              paddingTop: 6,
                              borderTop: '1px solid var(--border)',
                              color: 'var(--success)',
                              fontWeight: 700,
                            }}
                          >
                            Savings: {activePlan.routePlan.savedKm} km •{' '}
                            {formatDuration(activePlan.routePlan.savedMinutes ?? 0)} •{' '}
                            {formatCurrency(activePlan.routePlan.savedPetrolPaise ?? 0, cur)} Petrol
                          </div>
                        ) : (
                          <div className="text-muted" style={{ marginTop: 4 }}>
                            Your typed order is already the shortest route!
                          </div>
                        )}
                      </div>
                    )}

                    {(activePlan.routePlan.alternatives?.length ?? 0) > 1 && (
                      <div className="chip-row" style={{ marginBottom: 8 }}>
                        {activePlan.routePlan.alternatives!.map((opt, idx) => {
                          const isSel = (activePlan.routePlan!.selectedOptionIndex ?? 0) === idx;
                          return (
                            <button
                              key={idx}
                              type="button"
                              disabled={rLoading}
                              className={`chip ${isSel ? 'active' : ''}`}
                              onClick={async () => {
                                if (isSel) return;
                                setRLoading(true);
                                try {
                                  const updated = await switchRouteOption(
                                    activePlan.routePlan!,
                                    idx
                                  );
                                  await persistPlan({ ...activePlan, routePlan: updated });
                                } finally {
                                  setRLoading(false);
                                }
                              }}
                            >
                              {idx === 0 ? 'Option 1 (Best)' : `Option ${idx + 1}`} •{' '}
                              {opt.totalDistanceKm} km
                            </button>
                          );
                        })}
                      </div>
                    )}

                    <div className="row-between" style={{ marginBottom: 6 }}>
                      <strong>
                        {(activePlan.routePlan.selectedOptionIndex ?? 0) === 0
                          ? 'Best Route Order'
                          : `Option ${(activePlan.routePlan.selectedOptionIndex ?? 0) + 1} Route Order`}
                      </strong>
                      <span className="chip active">
                        {activePlan.routePlan.totalDistanceKm} km •{' '}
                        {formatDuration(activePlan.routePlan.totalDurationMinutes)}
                      </span>
                    </div>
                    {activePlan.routePlan.isOfflineEstimate && (
                      <div className="text-muted" style={{ marginBottom: 6 }}>
                        Estimated via coordinates (OSRM busy/offline)
                      </div>
                    )}
                    {activePlan.routePlan.legs.map((leg, idx) => (
                      <div key={idx} className="row-between" style={{ padding: '4px 0', fontSize: 13 }}>
                        <span>
                          {idx + 1}. {leg.from} → {leg.to}
                        </span>
                        <strong>
                          {leg.distanceKm} km ({formatDuration(leg.durationMinutes)})
                        </strong>
                      </div>
                    ))}

                    {(activePlan.routePlan.highwaysUsed?.length ?? 0) > 0 && (
                      <div style={{ marginTop: 8, fontSize: 12 }}>
                        <strong>Highways: </strong>
                        <span className="text-muted">
                          {activePlan.routePlan.highwaysUsed!.join(', ')}
                        </span>
                      </div>
                    )}

                    <div style={{ marginTop: 8, fontSize: 12 }}>
                      <strong>
                        Toll Plazas ({activePlan.routePlan.tollPlazas?.length ?? 0}):{' '}
                      </strong>
                      {(activePlan.routePlan.tollPlazas?.length ?? 0) > 0 ? (
                        <span className="text-muted">
                          {activePlan.routePlan.tollPlazas!.map((t) => t.name).join(' • ')} (Est.{' '}
                          {formatCurrency(activePlan.routePlan.estimatedTollPaise ?? 0, cur)})
                        </span>
                      ) : (
                        <span className="text-muted">No major toll booths detected on route</span>
                      )}
                    </div>

                    <div
                      className="row-between"
                      style={{
                        marginTop: 8,
                        paddingTop: 8,
                        borderTop: '1px solid var(--border)',
                      }}
                    >
                      <span>
                        Est. Fuel: <strong>{activePlan.routePlan.estimatedFuelLiters} L</strong>
                      </span>
                      <strong className="text-teal">
                        Petrol: {formatCurrency(activePlan.routePlan.estimatedPetrolPaise, cur)}
                      </strong>
                    </div>
                    <div style={{ display: 'flex', gap: 8, marginTop: 10, flexWrap: 'wrap' }}>
                      <a
                        href={activePlan.routePlan.googleMapsUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="btn btn-sm btn-outline"
                        style={{ textDecoration: 'none' }}
                      >
                        Open in Google Maps
                      </a>
                      {!isReadOnly && (
                        <button
                          type="button"
                          className="btn btn-sm btn-teal"
                          onClick={async () => {
                            const rp = activePlan.routePlan!;
                            const nextItems: PlannedBudgetItem[] = [
                              ...activePlan.items,
                              {
                                id: uuidv4(),
                                title: `Petrol (${rp.totalDistanceKm} km)`,
                                amountPaise: rp.estimatedPetrolPaise,
                                isPerPerson: false,
                              },
                            ];
                            await persistPlan({ ...activePlan, items: nextItems });
                          }}
                        >
                          + Add Petrol to Plan
                        </button>
                      )}
                      {!isReadOnly && (activePlan.routePlan.estimatedTollPaise ?? 0) > 0 && (
                        <button
                          type="button"
                          className="btn btn-sm btn-outline"
                          onClick={async () => {
                            const rp = activePlan.routePlan!;
                            const nextItems: PlannedBudgetItem[] = [
                              ...activePlan.items,
                              {
                                id: uuidv4(),
                                title: `Toll (${rp.tollPlazas?.length ?? 0} Plazas)`,
                                amountPaise: rp.estimatedTollPaise ?? 0,
                                isPerPerson: false,
                              },
                            ];
                            await persistPlan({ ...activePlan, items: nextItems });
                          }}
                        >
                          + Add Toll to Plan
                        </button>
                      )}
                      {!isReadOnly && (
                        <button
                          type="button"
                          className="btn btn-sm btn-outline"
                          style={{ color: '#DC2626', borderColor: '#FCA5A5' }}
                          onClick={async () => {
                            if (!window.confirm('Delete saved route plan?')) return;
                            await persistPlan({ ...activePlan, routePlan: undefined });
                          }}
                        >
                          <Trash2 size={14} /> Delete Route
                        </button>
                      )}
                    </div>
                  </div>
                )}
              </div>

              {!isReadOnly && (() => {
                const days = Math.max(1, Number.parseInt(sDays, 10) || 1);
                const nights = Math.max(0, Number.parseInt(sNights, 10) || 0);
                const rooms = Math.max(1, Number.parseInt(sRooms, 10) || 1);
                let roomRatePaise = 0;
                let foodDayPaise = 0;
                try {
                  roomRatePaise = sRoomRate.trim() ? parseToPaise(sRoomRate) : 0;
                } catch {
                  roomRatePaise = 0;
                }
                try {
                  foodDayPaise = sFoodPerDay.trim() ? parseToPaise(sFoodPerDay) : 0;
                } catch {
                  foodDayPaise = 0;
                }
                const totalStayPaise = rooms * roomRatePaise * nights;
                const totalFoodPerPersonPaise = foodDayPaise * days;
                const totalFoodGroupPaise = totalFoodPerPersonPaise * peopleCount;
                const combinedPaise = totalStayPaise + totalFoodGroupPaise;

                return (
                  <div className="card" style={{ marginTop: 14 }}>
                    <strong style={{ display: 'block', marginBottom: 8 }}>
                      Days / Nights Stay & Food Calculator
                    </strong>
                    <div className="grid-2">
                      <div>
                        <label className="label">Days</label>
                        <input
                          className="field"
                          type="number"
                          min={1}
                          value={sDays}
                          onChange={(e) => setSDays(e.target.value)}
                        />
                      </div>
                      <div>
                        <label className="label">Nights</label>
                        <input
                          className="field"
                          type="number"
                          min={0}
                          value={sNights}
                          onChange={(e) => setSNights(e.target.value)}
                        />
                      </div>
                      <div>
                        <label className="label">Rooms</label>
                        <input
                          className="field"
                          type="number"
                          min={1}
                          value={sRooms}
                          onChange={(e) => setSRooms(e.target.value)}
                        />
                      </div>
                      <div>
                        <label className="label">Rate / Room / Night</label>
                        <input
                          className="field"
                          type="number"
                          step="0.01"
                          value={sRoomRate}
                          onChange={(e) => setSRoomRate(e.target.value)}
                        />
                      </div>
                    </div>
                    <label className="label">Food Cost / Person / Day</label>
                    <input
                      className="field"
                      type="number"
                      step="0.01"
                      value={sFoodPerDay}
                      onChange={(e) => setSFoodPerDay(e.target.value)}
                    />

                    <div
                      style={{
                        padding: 10,
                        borderRadius: 10,
                        background: 'var(--surface-alt)',
                        border: '1px solid var(--border)',
                        fontSize: 13,
                        marginBottom: 10,
                      }}
                    >
                      <div className="row-between">
                        <span>Hotel Stay ({nights} Nights × {rooms} Rooms)</span>
                        <strong>{formatCurrency(totalStayPaise, cur)}</strong>
                      </div>
                      <div className="row-between" style={{ marginTop: 4 }}>
                        <span>Food ({days} Days × {peopleCount} People)</span>
                        <strong>{formatCurrency(totalFoodGroupPaise, cur)}</strong>
                      </div>
                      <div
                        className="row-between"
                        style={{
                          marginTop: 6,
                          paddingTop: 6,
                          borderTop: '1px solid var(--border)',
                        }}
                      >
                        <strong>Combined Stay + Food</strong>
                        <strong className="text-teal">{formatCurrency(combinedPaise, cur)}</strong>
                      </div>
                    </div>

                    <button
                      type="button"
                      className="btn btn-teal"
                      style={{ width: '100%' }}
                      onClick={async () => {
                        const additions: PlannedBudgetItem[] = [];
                        if (totalStayPaise > 0) {
                          additions.push({
                            id: uuidv4(),
                            title: `Hotel Stay (${nights} Nights, ${rooms} Rooms)`,
                            amountPaise: totalStayPaise,
                            isPerPerson: false,
                          });
                        }
                        if (totalFoodPerPersonPaise > 0) {
                          additions.push({
                            id: uuidv4(),
                            title: `Food (${days} Days)`,
                            amountPaise: totalFoodPerPersonPaise,
                            isPerPerson: true,
                          });
                        }
                        if (additions.length > 0) {
                          await persistPlan({
                            ...activePlan,
                            items: [...activePlan.items, ...additions],
                          });
                        }
                      }}
                    >
                      <Plus size={16} /> Add Stay & Food to Plan
                    </button>
                  </div>
                );
              })()}
            </>
          );
        })()
      )}

      {showPlanModal && (
        <div className="modal-backdrop" onClick={closePlanModal}>
          <div className="modal-sheet" onClick={(e) => e.stopPropagation()}>
            <h3 style={{ marginTop: 0 }}>
              {editingPlan ? 'Rename Tentative Plan' : 'New Tentative Budget Plan'}
            </h3>
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                if (!planName.trim()) return;
                if (editingPlan) {
                  await persistPlan({
                    ...editingPlan,
                    tripName: planName.trim(),
                  });
                } else {
                  const count = Math.max(1, Number.parseInt(planMemberCount, 10) || 4);
                  const names = Array.from({ length: count }, (_, i) => `Member ${i + 1}`);
                  const now = Date.now();
                  const newPlan: BudgetPlan = {
                    id: uuidv4(),
                    tripName: planName.trim(),
                    currency: 'INR',
                    memberNames: names,
                    items: [],
                    isDeleted: false,
                    syncStatus: 'sync_pending',
                    createdAt: now,
                    updatedAt: now,
                  };
                  await persistPlan(newPlan);
                  setSelectedPlanId(newPlan.id);
                }
                closePlanModal();
              }}
            >
              <label className="label">Tentative Trip Name *</label>
              <input
                className="field"
                value={planName}
                onChange={(e) => setPlanName(e.target.value)}
                placeholder="e.g. Goa Tentative Plan"
                required
              />
              {!editingPlan && (
                <>
                  <label className="label">Number of Members (Member 1, Member 2...)</label>
                  <input
                    className="field"
                    type="number"
                    min={1}
                    max={50}
                    value={planMemberCount}
                    onChange={(e) => setPlanMemberCount(e.target.value)}
                    required
                  />
                </>
              )}
              <div className="row-between">
                <button
                  type="button"
                  className="btn btn-outline"
                  onClick={closePlanModal}
                >
                  Cancel
                </button>
                <button type="submit" className="btn btn-primary">
                  {editingPlan ? 'Save Name' : 'Create Plan'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
