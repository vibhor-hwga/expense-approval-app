import { useState, type FormEvent } from 'react';
import type { Policy, Role } from '../shared/types.ts';
import { api, money, useLoad } from './api.ts';

export function Policies({ role }: { role: Role }) {
  const { data, error, reload } = useLoad<Policy[]>('/policies');
  return (
    <>
      <h1>Expense policy</h1>
      {error && <p className="error" role="alert">{error}</p>}
      <section className="card">
        <h2>Limit per claim</h2>
        {data?.map((p) => role === 'manager'
          ? <LimitForm key={p.category} policy={p} onSaved={reload} />
          : <p className="row" key={p.category}><span>{p.category}</span><span>{money(p.limitPaise)}</span></p>)}
      </section>
      <section className="card">
        <h2>Other rules</h2>
        <ul>
          <li>Submit claims within 30 days of the expense.</li>
          <li>A claim with the same amount, category and date as an earlier one is flagged as a possible duplicate.</li>
        </ul>
        <p>A claim that breaks a rule can still be submitted with a reason. A manager then decides.</p>
      </section>
    </>
  );
}

function LimitForm({ policy, onSaved }: { policy: Policy; onSaved: () => void }) {
  const [message, setMessage] = useState('');
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const limit = String(new FormData(event.currentTarget).get('limit'));
    try {
      await api('/policies', { category: policy.category, limit }, 'PUT');
      setMessage('Saved');
      onSaved();
    } catch (e) {
      setMessage((e as Error).message);
    }
  }
  return (
    <form className="limit" onSubmit={save}>
      <label className="inline">
        <span>{policy.category} (₹)</span>
        <input name="limit" inputMode="decimal" defaultValue={policy.limitPaise / 100} onChange={() => setMessage('')} required />
      </label>
      <button>Save</button>
      <small role="status">{message}</small>
    </form>
  );
}
