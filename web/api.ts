import { useCallback, useEffect, useState } from 'react';

/** True in the GitHub Pages build, which has no server. See demo.ts. */
export const DEMO = import.meta.env.MODE === 'demo';

/** Calls the API. FormData is sent as an upload, anything else as JSON. */
export async function api<T = void>(path: string, body?: unknown, method = body === undefined ? 'GET' : 'POST'): Promise<T> {
  if (DEMO) return (await import('./demo.ts')).demoApi(path, body, method) as Promise<T>;
  const isForm = body instanceof FormData;
  const res = await fetch(`/api${path}`, {
    method,
    headers: body === undefined || isForm ? {} : { 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : isForm ? body : JSON.stringify(body),
  });
  if (!res.ok) {
    const reply = await res.json().catch(() => null);
    throw new Error(reply?.error ?? 'Could not reach the server. Try again.');
  }
  return (res.status === 204 ? undefined : await res.json()) as T;
}

/** The address of a claim's receipt. */
export async function receiptUrl(id: number): Promise<string> {
  return DEMO ? (await import('./demo.ts')).demoReceipt(id) : `/api/claims/${id}/receipt`;
}

/** Loads data for a component, ignoring replies that arrive after the path has changed. */
export function useLoad<T>(path: string) {
  const [state, setState] = useState<{ path: string; data?: T; error?: string }>({ path });
  const [version, setVersion] = useState(0);
  useEffect(() => {
    let current = true;
    api<T>(path).then(
      (data) => current && setState({ path, data }),
      (e: Error) => current && setState({ path, error: e.message }),
    );
    return () => {
      current = false;
    };
  }, [path, version]);
  const reload = useCallback(() => setVersion((v) => v + 1), []);
  const fresh = state.path === path;
  return { data: fresh ? state.data : undefined, error: fresh ? state.error : undefined, reload };
}

const rupees = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR' });
export const money = (paise: number) => rupees.format(paise / 100);
export const day = (iso: string) =>
  new Date(`${iso}T00:00:00`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
export const time = (iso: string) => new Date(iso).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' });
