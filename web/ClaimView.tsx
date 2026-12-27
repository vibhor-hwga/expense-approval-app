import { useEffect, useState } from 'react';
import type { ClaimDetail, Role } from '../shared/types.ts';
import { api, day, money, receiptUrl, time, useLoad } from './api.ts';
import { Badge } from './ClaimList.tsx';

export function ClaimView({ id, role, onBack }: { id: number; role: Role; onBack: () => void }) {
  const { data: claim, error: loadError, reload } = useLoad<ClaimDetail>(`/claims/${id}`);
  const [note, setNote] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [receipt, setReceipt] = useState<string>();
  useEffect(() => {
    let current = true;
    receiptUrl(id).then((url) => current && setReceipt(url), () => {}); // a missing claim is reported above
    return () => {
      current = false;
    };
  }, [id]);

  async function decide(decision: 'approved' | 'rejected') {
    setBusy(true);
    setError('');
    try {
      await api(`/claims/${id}/decision`, { decision, note });
    } catch (e) {
      setError((e as Error).message);
    }
    setBusy(false);
    reload(); // also after an error: another manager may have decided it first
  }

  return (
    <>
      <button className="link" onClick={onBack}>← Back to claims</button>
      {loadError && <p className="error" role="alert">{loadError}</p>}
      {error && <p className="error" role="alert">{error}</p>}
      {claim && (
        <>
          <div className="row"><h1>{claim.title}</h1><Badge status={claim.status} /></div>
          <div className="columns">
            <section className="card">
              <dl>
                <dt>Amount</dt><dd>{money(claim.amountPaise)}</dd>
                <dt>Employee</dt><dd>{claim.employeeName}</dd>
                <dt>Category</dt><dd>{claim.category}</dd>
                <dt>Date spent</dt><dd>{day(claim.spentOn)}</dd>
              </dl>
              {claim.policyFlags.length > 0 && (
                <div className="flags">
                  <strong>⚠ Outside policy</strong>
                  <ul>{claim.policyFlags.map((flag) => <li key={flag}>{flag}</li>)}</ul>
                  <p>Reason given: “{claim.policyReason}”</p>
                </div>
              )}
              <h2>History</h2>
              <ol className="history">
                {claim.events.map((e) => (
                  <li key={e.id}>
                    <strong>{e.action}</strong> by {e.actorName}
                    <small>{time(e.createdAt)}</small>
                    {e.note && <p>“{e.note}”</p>}
                  </li>
                ))}
              </ol>
              {role === 'manager' && claim.status === 'pending' && (
                <>
                  <h2>Decision</h2>
                  <label>
                    Note (required to reject)
                    <textarea value={note} maxLength={500} onChange={(e) => setNote(e.target.value)} />
                  </label>
                  <div className="actions">
                    <button className="primary" disabled={busy} onClick={() => decide('approved')}>Approve</button>
                    <button disabled={busy || !note.trim()} onClick={() => decide('rejected')}>Reject</button>
                  </div>
                </>
              )}
            </section>
            <section className="card">
              <h2>Receipt</h2>
              {receipt && claim.receiptType.startsWith('image/') && <img src={receipt} alt={`Receipt for ${claim.title}`} />}
              <a href={receipt} target="_blank" rel="noreferrer">Open {claim.receiptName}</a>
            </section>
          </div>
        </>
      )}
    </>
  );
}
