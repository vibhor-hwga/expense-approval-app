import { useEffect, useState } from 'react';
import type { User } from '../shared/types.ts';
import { api } from './api.ts';
import { ClaimList } from './ClaimList.tsx';
import { ClaimView } from './ClaimView.tsx';
import { Dashboard } from './Dashboard.tsx';
import { NewClaim } from './NewClaim.tsx';
import { Policies } from './Policies.tsx';
import { SignIn } from './SignIn.tsx';
import { Team } from './Team.tsx';

type Page = { name: 'claims' | 'new' | 'dashboard' | 'policy' | 'team' } | { name: 'claim'; id: number };

export function App() {
  const [user, setUser] = useState<User | null | undefined>(undefined); // undefined = still checking
  const [page, setPage] = useState<Page>({ name: 'claims' });

  useEffect(() => {
    api<User>('/auth/me').then(setUser, () => setUser(null));
  }, []);

  if (user === undefined) return <p className="center">Loading…</p>;
  if (user === null) return <SignIn onSignedIn={(u) => { setPage({ name: 'claims' }); setUser(u); }} />;

  const other = user.role === 'manager' ? 'employee' : 'manager';
  const switchRole = () =>
    api<User>('/auth/demo', { role: other }).then((u) => { setPage({ name: 'claims' }); setUser(u); }, (e: Error) => alert(e.message));
  const openClaims = () => setPage({ name: 'claims' });
  const tab = (name: 'claims' | 'new' | 'dashboard' | 'policy' | 'team', label: string) => (
    <button className="tab" aria-current={page.name === name ? 'page' : undefined} onClick={() => setPage({ name })}>
      {label}
    </button>
  );
  return (
    <>
      <header>
        <strong>{user.companyName}</strong>
        <nav>
          {tab('claims', user.role === 'manager' ? 'All claims' : 'My claims')}
          {user.role === 'employee' && tab('new', 'New claim')}
          {tab('dashboard', 'Dashboard')}
          {tab('policy', 'Policy')}
          {user.role === 'manager' && tab('team', 'Team')}
        </nav>
        <span className="who">{user.name} ({user.role})</span>
        {user.demo && <button onClick={switchRole}>Switch to {other}</button>}
        <button onClick={() => api('/auth/logout', {}).then(() => setUser(null), (e: Error) => alert(e.message))}>Sign out</button>
      </header>
      <main>
        {page.name === 'claims' && <ClaimList key={user.id} role={user.role} onOpen={(id) => setPage({ name: 'claim', id })} />}
        {page.name === 'claim' && <ClaimView id={page.id} role={user.role} onBack={openClaims} />}
        {page.name === 'new' && <NewClaim onDone={(id) => setPage({ name: 'claim', id })} />}
        {page.name === 'dashboard' && <Dashboard role={user.role} />}
        {page.name === 'policy' && <Policies role={user.role} />}
        {page.name === 'team' && <Team demo={user.demo} />}
      </main>
    </>
  );
}
