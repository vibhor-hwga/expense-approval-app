import { useState, type FormEvent } from 'react';
import type { Role, User } from '../shared/types.ts';
import { api, DEMO } from './api.ts';

export function SignIn({ onSignedIn }: { onSignedIn: (user: User) => void }) {
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      const fields = Object.fromEntries(new FormData(event.currentTarget));
      onSignedIn(await api<User>(creating ? '/auth/signup' : '/auth/login', fields));
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  }

  if (DEMO) {
    const tryAs = (role: Role) => api<User>('/auth/login', { role }).then(onSignedIn, (e: Error) => setError(e.message));
    return (
      <main className="narrow">
        <h1>Expense Approval demo</h1>
        <div className="card">
          <p>Submit a claim as an employee, then sign out and approve it as a manager.</p>
          <div className="actions">
            <button className="primary" onClick={() => tryAs('employee')}>Try as employee</button>
            <button onClick={() => tryAs('manager')}>Try as manager</button>
          </div>
          {error && <p className="error" role="alert">{error}</p>}
          <p><small>This demo runs entirely in your browser with sample data. Nothing is uploaded, and refreshing the page resets it.
            The full version has a Node.js API with password login. <a href="https://github.com/vibhor-hwga/expense-approval-app">View the code</a></small></p>
        </div>
      </main>
    );
  }

  return (
    <main className="narrow">
      <h1>{creating ? 'Create an account' : 'Sign in'}</h1>
      <form className="card" onSubmit={submit}>
        {creating && <label>Name<input name="name" autoComplete="name" required /></label>}
        <label>Email<input name="email" type="email" autoComplete="email" required /></label>
        <label>
          Password
          <input name="password" type="password" minLength={creating ? 8 : undefined}
            autoComplete={creating ? 'new-password' : 'current-password'} required />
        </label>
        {error && <p className="error" role="alert">{error}</p>}
        <button className="primary" disabled={busy}>{creating ? 'Create account' : 'Sign in'}</button>
      </form>
      <button className="link" onClick={() => { setCreating(!creating); setError(''); }}>
        {creating ? 'I already have an account' : 'Create an employee account'}
      </button>
    </main>
  );
}
