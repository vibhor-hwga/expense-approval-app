import type { Role, Summary } from '../shared/types.ts';
import { money, useLoad } from './api.ts';

export function Dashboard({ role }: { role: Role }) {
  const { data, error } = useLoad<Summary>('/summary');
  if (error) return <p className="error" role="alert">{error}</p>;
  if (!data) return <p>Loading…</p>;
  const largest = data.byCategory[0]?.totalPaise ?? 0; // the API sorts largest first
  return (
    <>
      <h1>{role === 'manager' ? 'Company spending' : 'My spending'}</h1>
      <div className="tiles">
        <div className="card"><span>Approved spending</span><b>{money(data.approvedPaise)}</b></div>
        <div className="card"><span>Pending claims</span><b>{data.counts.pending}</b></div>
        <div className="card"><span>Approved claims</span><b>{data.counts.approved}</b></div>
        <div className="card"><span>Rejected claims</span><b>{data.counts.rejected}</b></div>
      </div>
      <section className="card">
        <h2>Approved spending by category</h2>
        {largest === 0 ? <p>Nothing approved yet.</p> : (
          <table className="bars">
            <tbody>
              {data.byCategory.map((row) => {
                const share = `${Math.round((row.totalPaise / data.approvedPaise) * 100)}% of approved spending`;
                return (
                  <tr key={row.category} title={`${row.category}: ${money(row.totalPaise)}, ${share}`}>
                    <th scope="row">{row.category}</th>
                    <td><div className="bar" style={{ width: `${(row.totalPaise / largest) * 100}%` }} /></td>
                    <td className="num">{money(row.totalPaise)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </section>
    </>
  );
}
