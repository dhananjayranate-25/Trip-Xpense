import React, { useState } from 'react';
import { CheckCircle2, Circle, Edit3, Trash2 } from 'lucide-react';
import { v4 as uuidv4 } from 'uuid';
import type { TripNoteItem } from '../types/models';
import { formatCurrency, parseToPaise, toEditableAmount } from '../utils/currency';

export const NotepadPanel: React.FC<{
  notes: TripNoteItem[];
  currency: string;
  memberSuggestions?: string[];
  onSaveNotes: (nextNotes: TripNoteItem[]) => Promise<void>;
  onConvertToExpense?: (note: TripNoteItem) => void;
}> = ({
  notes,
  currency,
  memberSuggestions = [],
  onSaveNotes,
  onConvertToExpense,
}) => {
  const [editingNoteId, setEditingNoteId] = useState<string | null>(null);
  const [nTitle, setNTitle] = useState('');
  const [nAmount, setNAmount] = useState('');
  const [nPaidBy, setNPaidBy] = useState('');
  const [nNote, setNNote] = useState('');

  const pendingNotes = notes.filter((n) => !n.isDone);
  const doneNotes = notes.filter((n) => n.isDone);
  const pendingTotalPaise = pendingNotes.reduce((sum, n) => sum + (n.amountPaise ?? 0), 0);

  const handleSaveNote = async (ev: React.FormEvent) => {
    ev.preventDefault();
    if (!nTitle.trim()) return;
    const now = Date.now();
    const parsedAmount = nAmount.trim() ? parseToPaise(nAmount) : undefined;
    if (editingNoteId) {
      const next = notes.map((n) =>
        n.id === editingNoteId
          ? {
              ...n,
              title: nTitle.trim(),
              amountPaise: parsedAmount,
              paidBy: nPaidBy.trim() || undefined,
              note: nNote.trim() || undefined,
              updatedAt: now,
            }
          : n
      );
      await onSaveNotes(next);
    } else {
      const item: TripNoteItem = {
        id: uuidv4(),
        title: nTitle.trim(),
        amountPaise: parsedAmount,
        paidBy: nPaidBy.trim() || undefined,
        note: nNote.trim() || undefined,
        isDone: false,
        createdAt: now,
        updatedAt: now,
      };
      await onSaveNotes([item, ...notes]);
    }
    setEditingNoteId(null);
    setNTitle('');
    setNAmount('');
    setNPaidBy('');
    setNNote('');
  };

  return (
    <>
      <div className="card">
        <div className="row-between" style={{ marginBottom: 6 }}>
          <div>
            <h3 style={{ margin: 0 }}>Trip Notepad (Temp Expenses)</h3>
            <div className="text-muted" style={{ fontSize: 12 }}>
              Anyone can note temporary expenses here while traveling and settle them later
            </div>
          </div>
        </div>

        <form onSubmit={handleSaveNote} style={{ marginTop: 10 }}>
          <label className="label">Expense / Item *</label>
          <input
            className="field"
            placeholder="e.g. Chai & Snacks, Auto, Toll..."
            value={nTitle}
            onChange={(e) => setNTitle(e.target.value)}
            required
          />
          <div className="grid-2">
            <div>
              <label className="label">Amount (Optional)</label>
              <input
                className="field"
                type="number"
                step="0.01"
                placeholder="e.g. 150"
                value={nAmount}
                onChange={(e) => setNAmount(e.target.value)}
              />
            </div>
            <div>
              <label className="label">Paid By (Optional)</label>
              <input
                className="field"
                list="notepad-members-list"
                placeholder="Name (e.g. Abhi)"
                value={nPaidBy}
                onChange={(e) => setNPaidBy(e.target.value)}
              />
              {memberSuggestions.length > 0 && (
                <datalist id="notepad-members-list">
                  {memberSuggestions.map((name) => (
                    <option key={name} value={name} />
                  ))}
                </datalist>
              )}
            </div>
          </div>
          <label className="label">Note / Details (Optional)</label>
          <input
            className="field"
            placeholder="e.g. 5 cups tea + vada pav"
            value={nNote}
            onChange={(e) => setNNote(e.target.value)}
          />
          <div className="row-between" style={{ gap: 8 }}>
            {editingNoteId && (
              <button
                type="button"
                className="btn btn-outline"
                onClick={() => {
                  setEditingNoteId(null);
                  setNTitle('');
                  setNAmount('');
                  setNPaidBy('');
                  setNNote('');
                }}
              >
                Cancel
              </button>
            )}
            <button type="submit" className="btn btn-primary" style={{ flex: 1 }}>
              {editingNoteId ? 'Update Note' : '+ Add to Notepad'}
            </button>
          </div>
        </form>
      </div>

      <div className="card row-between" style={{ padding: '10px 14px' }}>
        <div>
          <span className="text-muted" style={{ fontSize: 12 }}>Pending Notes</span>
          <div>
            <strong>{pendingNotes.length} items</strong>{' '}
            {pendingTotalPaise > 0 && (
              <span className="text-teal" style={{ fontWeight: 700 }}>
                ({formatCurrency(pendingTotalPaise, currency)})
              </span>
            )}
          </div>
        </div>
        <div style={{ textAlign: 'right' }}>
          <span className="text-muted" style={{ fontSize: 12 }}>Done</span>
          <div>
            <strong>{doneNotes.length} items</strong>
          </div>
        </div>
      </div>

      {notes.length === 0 ? (
        <div className="card text-muted">
          No temporary notes yet. Add quick expenses above while traveling!
        </div>
      ) : (
        notes.map((n) => (
          <div
            key={n.id}
            className="card"
            style={{ opacity: n.isDone ? 0.65 : 1 }}
          >
            <div className="row-between" style={{ alignItems: 'flex-start', gap: 8 }}>
              <div style={{ display: 'flex', gap: 10, alignItems: 'flex-start', flex: 1 }}>
                <button
                  type="button"
                  className="btn btn-sm btn-outline"
                  style={{ padding: '4px 6px', marginTop: 2 }}
                  title={n.isDone ? 'Mark as Pending' : 'Mark as Done'}
                  onClick={() =>
                    void onSaveNotes(
                      notes.map((x) =>
                        x.id === n.id
                          ? { ...x, isDone: !x.isDone, updatedAt: Date.now() }
                          : x
                      )
                    )
                  }
                >
                  {n.isDone ? (
                    <CheckCircle2 size={16} className="text-success" />
                  ) : (
                    <Circle size={16} />
                  )}
                </button>
                <div>
                  <strong
                    style={{
                      textDecoration: n.isDone ? 'line-through' : 'none',
                    }}
                  >
                    {n.title}
                  </strong>
                  {(n.paidBy || n.note) && (
                    <div className="text-muted" style={{ fontSize: 12 }}>
                      {n.paidBy ? `Paid by: ${n.paidBy}` : ''}
                      {n.paidBy && n.note ? ' • ' : ''}
                      {n.note ?? ''}
                    </div>
                  )}
                  <div className="text-muted" style={{ fontSize: 11 }}>
                    {new Date(n.createdAt).toLocaleString()}
                  </div>
                </div>
              </div>

              <div style={{ textAlign: 'right' }}>
                {n.amountPaise !== undefined && n.amountPaise > 0 && (
                  <strong style={{ fontSize: 15, display: 'block', marginBottom: 4 }}>
                    {formatCurrency(n.amountPaise, currency)}
                  </strong>
                )}
                <div style={{ display: 'flex', gap: 6, justifyContent: 'flex-end', flexWrap: 'wrap' }}>
                  {onConvertToExpense && !n.isDone && (
                    <button
                      type="button"
                      className="btn btn-sm btn-teal"
                      title="Convert to Official Expense"
                      onClick={() => onConvertToExpense(n)}
                    >
                      + Expense
                    </button>
                  )}
                  <button
                    type="button"
                    className="btn btn-sm btn-outline"
                    title="Edit Note"
                    onClick={() => {
                      setEditingNoteId(n.id);
                      setNTitle(n.title);
                      setNAmount(n.amountPaise ? toEditableAmount(n.amountPaise) : '');
                      setNPaidBy(n.paidBy ?? '');
                      setNNote(n.note ?? '');
                    }}
                  >
                    <Edit3 size={13} />
                  </button>
                  <button
                    type="button"
                    className="btn btn-sm btn-danger"
                    title="Delete Note"
                    onClick={() =>
                      void onSaveNotes(notes.filter((x) => x.id !== n.id))
                    }
                  >
                    <Trash2 size={13} />
                  </button>
                </div>
              </div>
            </div>
          </div>
        ))
      )}
    </>
  );
};
