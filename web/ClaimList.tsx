import { useState } from 'react';
import type { Claim, Role, Status } from '../shared/types.ts';
import { day, money, useLoad } from './api.ts';

export function ClaimList({ role, onOpen }: { role: Role; onOpen: (id: number) => void }) {
  const [status, setStatus] = useState<Status | ''>(role === 'manager' ? 'pending' : '');
  const { data: claims, error } = useLoad<Claim[]>(`/claims${status && `?status=${status}`}`);
  return (
    <>
      <div className="row">
        <h1>{role === 'manager' ? 'All claims' : 'My claims'}</h1>
        <label className="inline">
          Status
          <select value={status} onChange={(e) => setStatus(e.target.value as Status | '')}>
            <option value="">All</option>
            <option value="pending">Pending</option>
            <option value="approved">Approved</option>
            <option value="rejected">Rejected</option>
          </select>
        </label>
      </div>
      {error && <p className="error" role="alert">{error}</p>}
      {claims?.length === 0 && <p className="card">No {status} claims to show.</p>}
      {!!claims?.length && (
        <div className="card scroll">
          <table>
            <thead>
              <tr>
                <th>Expense</th>
                {role === 'manager' && <th>Employee</th>}
                <th>Category</th><th>Date</th><th className="num">Amount</th><th>Status</th>
              </tr>
            </thead>
            <tbody>
              {claims.map((c) => (
                <tr key={c.id}>
                  <td><button className="link" onClick={() => onOpen(c.id)}>{c.title}</button></td>
                  {role === 'manager' && <td>{c.employeeName}</td>}
                  <td>{c.category}</td><td>{day(c.spentOn)}</td>
                  <td className="num">{money(c.amountPaise)}</td>
                  <td><Badge status={c.status} />{c.policyFlags.length > 0 && <small> ⚠ Policy</small>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}

const ICON: Record<Status, string> = { pending: '•', approved: '✓', rejected: '✕' };
export const Badge = ({ status }: { status: Status }) => (
  <span className={`badge ${status}`}>{ICON[status]} {status}</span>
);
