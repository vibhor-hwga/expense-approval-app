import { useState, type FormEvent } from 'react';
import type { Role, User } from '../shared/types.ts';
import { api, DEMO } from './api.ts';

export function SignIn({ onSignedIn }: { onSignedIn: (user: User) => void }) {
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function run(path: string, body: unknown) {
    setBusy(true);
    setError('');
    try {
      onSignedIn(await api<User>(path, body));
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  }
  const tryAs = (role: Role) => run('/auth/demo', { role });
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void run(creating ? '/auth/signup' : '/auth/login', Object.fromEntries(new FormData(event.currentTarget)));
  }

  return (
    <main className="narrow">
      <h1>Expense Approval</h1>
      {error && <p className="error" role="alert">{error}</p>}
      <section className="card">
        <h2>Try the demo</h2>
        <p>Submit a claim as an employee, then switch to the manager and approve it. No account needed.</p>
        <div className="actions">
          <button className="primary" disabled={busy} onClick={() => tryAs('employee')}>Try as employee</button>
          <button disabled={busy} onClick={() => tryAs('manager')}>Try as manager</button>
        </div>
        <p><small>
          {DEMO
            ? 'This version runs entirely in your browser. Nothing is uploaded, and refreshing the page resets it. '
            : 'You get a private workspace with sample data, deleted after about a day. '}
          <a href="https://github.com/vibhor-hwga/expense-approval-app">View the code</a>
        </small></p>
      </section>
      {!DEMO && (
        <>
          <form className="card" onSubmit={submit}>
            <h2>{creating ? 'Create a company account' : 'Sign in'}</h2>
            {creating && (
              <>
                <p>You will be its manager and can add employees.</p>
                <label>Company name<input name="company" autoComplete="organization" required /></label>
                <label>Your name<input name="name" autoComplete="name" required /></label>
              </>
            )}
            <label>Email<input name="email" type="email" autoComplete="email" required /></label>
            <label>
              Password
              <input name="password" type="password" minLength={creating ? 8 : undefined}
                autoComplete={creating ? 'new-password' : 'current-password'} required />
            </label>
            <button className="primary" disabled={busy}>{creating ? 'Create account' : 'Sign in'}</button>
          </form>
          <button className="link" onClick={() => { setCreating(!creating); setError(''); }}>
            {creating ? 'I already have an account' : 'Create a company account'}
          </button>
        </>
      )}
    </main>
  );
}
