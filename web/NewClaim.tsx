import { useState, type FormEvent } from 'react';
import { CATEGORIES } from '../shared/types.ts';
import { api } from './api.ts';

export function NewClaim({ onDone }: { onDone: (id: number) => void }) {
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      onDone((await api<{ id: number }>('/claims', new FormData(event.currentTarget))).id);
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  }

  return (
    <div className="narrow">
      <h1>New claim</h1>
      <form className="card" onSubmit={submit}>
        <label>What was it for?<input name="title" maxLength={120} required /></label>
        <label>
          Category
          <select name="category" defaultValue="" required>
            <option value="" disabled>Choose…</option>
            {CATEGORIES.map((c) => <option key={c}>{c}</option>)}
          </select>
        </label>
        <label>Amount (₹)<input name="amount" inputMode="decimal" placeholder="1250.50" required /></label>
        <label>Date spent<input name="spentOn" type="date" required /></label>
        <label>Receipt (JPG, PNG or PDF, up to 5 MB)<input name="receipt" type="file" accept="image/jpeg,image/png,application/pdf" required /></label>
        <label>Reason (only needed if the claim breaks a policy rule)<textarea name="policyReason" maxLength={500} /></label>
        {error && <p className="error" role="alert">{error}</p>}
        <button className="primary" disabled={busy}>{busy ? 'Submitting…' : 'Submit claim'}</button>
      </form>
    </div>
  );
}
