import { useEffect, useState } from 'react';
import { Modal } from './Common';
import { getStudentFileUrl } from '../lib/uploads';
import { fmtMoney } from '../lib/utils';
import type { PaymentInput } from '../lib/actions';
import type { Payment } from '../types';

export function fmtDateTime(iso: string | null | undefined): string {
  if (!iso) return '—';
  const d = new Date(iso);
  return isNaN(d.getTime())
    ? '—'
    : d.toLocaleString('en-IN', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
}

/** Button that opens a payment screenshot in a window. Firestore security
 *  rules decide who may read it (the student and administrators). */
export function ProofButton({ path }: { path: string }) {
  const [open, setOpen] = useState(false);
  const [src, setSrc] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (!open) return;
    let live = true;
    setSrc(null);
    setFailed(false);
    getStudentFileUrl(path)
      .then((u) => live && setSrc(u))
      .catch(() => live && setFailed(true));
    return () => {
      live = false;
    };
  }, [open, path]);

  return (
    <>
      <button className="btn small secondary" onClick={() => setOpen(true)}>View snapshot</button>
      {open && (
        <Modal onClose={() => setOpen(false)} maxWidth={760}>
          <h2 style={{ marginTop: 0 }}>Payment snapshot</h2>
          {failed ? (
            <div className="msg err">Could not load the snapshot.</div>
          ) : src ? (
            <img src={src} alt="Payment snapshot" style={{ maxWidth: '100%', display: 'block' }} />
          ) : (
            <div>Loading…</div>
          )}
          <div style={{ marginTop: 14 }}>
            <button className="btn secondary" onClick={() => setOpen(false)}>Close</button>
          </div>
        </Modal>
      )}
    </>
  );
}

/** What the student has typed into the payment form. */
export interface PaymentDraft {
  amount: string;
  reference: string;
  details: string;
  file: File | null;
}
export const emptyDraft: PaymentDraft = { amount: '', reference: '', details: '', file: null };

export function draftToInput(d: PaymentDraft): PaymentInput {
  return { amount: Number(d.amount), reference: d.reference, details: d.details, file: d.file };
}

export function PaymentFields({
  draft,
  onChange,
  disabled,
}: {
  draft: PaymentDraft;
  onChange: (d: PaymentDraft) => void;
  disabled?: boolean;
}) {
  return (
    <>
      <div className="row2">
        <div className="field">
          <label>Amount paid (₹)</label>
          <input
            type="number"
            min="0"
            step="0.01"
            inputMode="decimal"
            value={draft.amount}
            disabled={disabled}
            onChange={(e) => onChange({ ...draft, amount: e.target.value })}
          />
        </div>
        <div className="field">
          <label>Transaction reference</label>
          <input
            value={draft.reference}
            placeholder="UTR / transaction ID / cheque no."
            disabled={disabled}
            onChange={(e) => onChange({ ...draft, reference: e.target.value })}
          />
        </div>
      </div>
      <div className="field">
        <label>Payment details (optional)</label>
        <textarea
          rows={2}
          value={draft.details}
          placeholder="e.g. Instalment 1 of 3, paid by UPI on 12 Dec from HDFC account"
          disabled={disabled}
          onChange={(e) => onChange({ ...draft, details: e.target.value })}
        />
      </div>
      <div className="field">
        <label>Payment snapshot (optional)</label>
        <input
          type="file"
          accept="image/jpeg,image/png,image/webp"
          disabled={disabled}
          onChange={(e) => onChange({ ...draft, file: e.target.files?.[0] || null })}
        />
        <div className="upload-hint">Attach a screenshot or photo of the payment receipt (JPG, PNG or WebP).</div>
      </div>
    </>
  );
}

/** Read-only box showing one payment: what the student wrote, plus any
 *  comment from the institute. */
export function PaymentBox({ p }: { p: Payment }) {
  return (
    <div
      style={{
        border: '1px solid var(--line)',
        background: '#FBFAF5',
        padding: '8px 10px',
        fontSize: 13,
        whiteSpace: 'pre-wrap',
        lineHeight: 1.5,
      }}
    >
      {p.details || <span style={{ color: 'var(--ink-soft)' }}>No details entered.</span>}
      {p.adminComment && (
        <div style={{ marginTop: 8, paddingTop: 8, borderTop: '1px dashed var(--line)', color: 'var(--rust)' }}>
          <strong>Institute comment:</strong> {p.adminComment}
          {p.commentUpdatedAt && (
            <div style={{ fontSize: 11, color: 'var(--ink-soft)' }}>{fmtDateTime(p.commentUpdatedAt)}</div>
          )}
        </div>
      )}
    </div>
  );
}

export function MoneySummary({ fee, paid }: { fee: number; paid: number }) {
  const balance = Math.max(0, fee - paid);
  return (
    <span style={{ fontSize: 13 }}>
      Fee {fmtMoney(fee)} · Paid {fmtMoney(paid)} · <strong>Balance {fmtMoney(balance)}</strong>
    </span>
  );
}
