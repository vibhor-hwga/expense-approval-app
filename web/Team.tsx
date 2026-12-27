import { useState, type FormEvent } from 'react';
import type { TeamMember } from '../shared/types.ts';
import { api, useLoad } from './api.ts';

export function Team({ demo }: { demo: boolean }) {
  const { data, error: loadError, reload } = useLoad<TeamMember[]>('/auth/team');
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  async function add(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    setError('');
    setMessage('');
    try {
      await api('/auth/team', Object.fromEntries(new FormData(form)));
      setMessage('Employee added. Share the email and password with them privately.');
      form.reset();
      reload();
    } catch (e) {
      setError((e as Error).message);
    }
  }

  return (
    <>
      <h1>Team</h1>
      {loadError && <p className="error" role="alert">{loadError}</p>}
      {data && (
        <div className="card scroll">
          <table>
            <thead><tr><th>Name</th><th>Email</th><th>Role</th></tr></thead>
            <tbody>{data.map((p) => <tr key={p.id}><td>{p.name}</td><td>{p.email}</td><td>{p.role}</td></tr>)}</tbody>
          </table>
        </div>
      )}
      {demo ? <p>Adding people is turned off in the demo.</p> : (
        <form className="card" onSubmit={add}>
          <h2>Add an employee</h2>
          <label>Name<input name="name" autoComplete="off" required /></label>
          <label>Email<input name="email" type="email" autoComplete="off" required /></label>
          <label>First password<input name="password" type="password" minLength={8} autoComplete="new-password" required /></label>
          {error && <p className="error" role="alert">{error}</p>}
          {message && <p role="status">{message}</p>}
          <button className="primary">Add employee</button>
        </form>
      )}
    </>
  );
}
