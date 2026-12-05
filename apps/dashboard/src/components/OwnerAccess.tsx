import { useEffect, useState, type ReactNode, type FormEvent } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { apiRequest, IS_ANDROID_WORKSPACE, setDesktopRuntimePort, setOwnerToken } from '../api/client';
export function OwnerAccess({ children }: { children: ReactNode }) {
  const [ready, setReady] = useState(false);
  const [token, setToken] = useState('');
  const [message, setMessage] = useState(IS_ANDROID_WORKSPACE ? 'Open Settings → Android test access on your PC and generate a code.' : 'Connecting to local runtime…');
  const [busy, setBusy] = useState(false);
  const queries = useQueryClient();
  async function connect(event?: FormEvent) {
    event?.preventDefault(); setBusy(true);
    try {
      if (IS_ANDROID_WORKSPACE) {
        const pair = await apiRequest<{access_token: string; runtime_port: number}>('/auth/mobile/exchange', {method:'POST', body:{code:token.trim()}});
        setDesktopRuntimePort(pair.runtime_port);
        setOwnerToken(pair.access_token);
      } else if (event) setOwnerToken(token.trim());
      await apiRequest('/api/health/');
      setReady(true);
    }
    catch {
      setOwnerToken('');
      setMessage(IS_ANDROID_WORKSPACE ? 'Could not connect. Check the USB connection and enter a fresh code from the Windows app.' : 'Runtime unavailable or authorization required. Start the desktop app, or enter the owner token configured for your local runtime.');
    }
    finally {
      setBusy(false);
      // The initial probe can finish after the owner has started typing.
      if (event) setToken('');
    }
  }
  useEffect(() => {
    if (!IS_ANDROID_WORKSPACE) { void connect(); return; }
    const disconnect = () => {
      setOwnerToken('');
      queries.clear();
      setReady(false);
      setMessage('This session ended. Generate a new code on your PC to reconnect.');
    };
    window.addEventListener('javo-mobile-disconnected', disconnect);
    return () => window.removeEventListener('javo-mobile-disconnected', disconnect);
  }, [queries]);
  useEffect(() => {
    if (!IS_ANDROID_WORKSPACE || !ready) return;
    const check = window.setInterval(() => void apiRequest('/api/health/').catch(() => {}), 30000);
    return () => window.clearInterval(check);
  }, [ready]);
  if (ready) return <>{children}</>;
  return <main className="min-h-screen bg-slate-950 text-slate-100 flex items-center justify-center p-6">
    <form onSubmit={connect} className="max-w-lg w-full space-y-4">
      <h1 className="text-2xl font-semibold">Javo Agents · {IS_ANDROID_WORKSPACE ? 'Connect to PC' : 'Local access'}</h1>
      <p role="status">{message}</p>
      <label className="block" htmlFor="owner-token">{IS_ANDROID_WORKSPACE ? 'One-time pairing code' : 'Owner access token'}</label>
      <input id="owner-token" type="password" autoComplete="off" autoCapitalize="none" spellCheck={false} value={token}
        onChange={event => setToken(event.target.value)} className="w-full rounded bg-slate-800 p-3" />
      <button disabled={busy} className="rounded bg-cyan-700 px-4 py-2" type="submit">{busy ? 'Connecting…' : 'Connect / retry'}</button>
      <p className="text-sm text-slate-400">{IS_ANDROID_WORKSPACE ? 'Use a trusted phone. Each session has workspace access for up to two hours.' : 'Token stays in memory for this tab only. The desktop app supplies its credential automatically.'}</p>
    </form>
  </main>;
}
