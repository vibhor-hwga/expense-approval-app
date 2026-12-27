import { useEffect, useState } from 'react';
import type { User } from '../shared/types.ts';
import { api } from './api.ts';
import { ClaimList } from './ClaimList.tsx';
import { ClaimView } from './ClaimView.tsx';
import { Dashboard } from './Dashboard.tsx';
import { NewClaim } from './NewClaim.tsx';
import { Policies } from './Policies.tsx';
import { SignIn } from './SignIn.tsx';

type Page = { name: 'claims' | 'new' | 'dashboard' | 'policy' } | { name: 'claim'; id: number };

export function App() {
  const [user, setUser] = useState<User | null | undefined>(undefined); // undefined = still checking
  const [page, setPage] = useState<Page>({ name: 'claims' });

  useEffect(() => {
    api<User>('/auth/me').then(setUser, () => setUser(null));
  }, []);

  if (user === undefined) return <p className="center">Loading…</p>;
  if (user === null) return <SignIn onSignedIn={(u) => { setPage({ name: 'claims' }); setUser(u); }} />;

  const openClaims = () => setPage({ name: 'claims' });
  const tab = (name: 'claims' | 'new' | 'dashboard' | 'policy', label: string) => (
    <button className="tab" aria-current={page.name === name ? 'page' : undefined} onClick={() => setPage({ name })}>
      {label}
    </button>
  );
  return (
    <>
      <header>
        <strong>Expense Approval</strong>
        <nav>
          {tab('claims', user.role === 'manager' ? 'All claims' : 'My claims')}
          {user.role === 'employee' && tab('new', 'New claim')}
          {tab('dashboard', 'Dashboard')}
          {tab('policy', 'Policy')}
        </nav>
        <span className="who">{user.name} ({user.role})</span>
        <button onClick={() => api('/auth/logout', {}).then(() => setUser(null), (e: Error) => alert(e.message))}>Sign out</button>
      </header>
      <main>
        {page.name === 'claims' && <ClaimList role={user.role} onOpen={(id) => setPage({ name: 'claim', id })} />}
        {page.name === 'claim' && <ClaimView id={page.id} role={user.role} onBack={openClaims} />}
        {page.name === 'new' && <NewClaim onDone={(id) => setPage({ name: 'claim', id })} />}
        {page.name === 'dashboard' && <Dashboard role={user.role} />}
        {page.name === 'policy' && <Policies role={user.role} />}
      </main>
    </>
  );
}
