import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { Button } from '@javo/design-system';
import { apiRequest } from '../api/client';
import { errorText } from './SpeechStudio';

export function GeminiTestSetup({ onSaved }: { onSaved?: () => void }) {
  const cache = useQueryClient();
  const state = useQuery({
    queryKey: ['gemini-test'], retry: false,
    queryFn: () => apiRequest<{ enabled: boolean; model: string; daily_requests: number }>('/api/settings/gemini-test'),
  });
  const [key, setKey] = useState('');
  const [confirmed, setConfirmed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');

  async function update(enable: boolean) {
    setBusy(true);
    setNotice('');
    try {
      await apiRequest('/api/settings/gemini-test', enable ? {
        method: 'PUT',
        body: { confirmed_free_project: confirmed, ...(key.trim() && { api_key: key.trim() }) },
      } : { method: 'DELETE' });
      setKey('');
      setConfirmed(false);
      await Promise.all(['gemini-test', 'runtime-settings', 'runtime-providers', 'provider-models'].map(
        queryKey => cache.invalidateQueries({ queryKey: [queryKey] }),
      ));
      setNotice(enable ? 'Saved. Send a message to test the saved key.' : 'Gemini test mode turned off.');
      if (enable) onSaved?.();
    } catch (error) {
      setNotice(errorText(error));
    } finally {
      setBusy(false);
    }
  }

  return <form className="javo-gemini-setup space-y-3" onSubmit={event => {event.preventDefault(); void update(true);}}>
    <h2 className="font-semibold">Gemini Free Tier test</h2>
    <p className="text-sm">Use a Google AI Studio project on the Free tier without active billing. Javo cannot determine a project’s billing tier from its key. Google controls quota and eligibility.</p>
    <label className="block text-sm">
      Gemini API key
      <input className="mt-1 w-full rounded-lg border bg-transparent p-2" type="password" autoComplete="off"
        placeholder="Leave blank to use a saved key" maxLength={256} value={key} onChange={event => setKey(event.target.value)}/>
    </label>
    <label className="flex gap-2 text-sm">
      <input type="checkbox" checked={confirmed} onChange={event => setConfirmed(event.target.checked)}/>
      My Gemini project is on the Free tier and has no active billing.
    </label>
    <p className="text-xs">{state.data?.model ?? 'Gemini Flash-Lite'} · Up to {state.data?.daily_requests ?? 10} attempts/day in Javo. Enabling test mode turns off paid API activation.</p>
    <div className="flex flex-wrap items-center gap-3">
      <Button type="submit" disabled={busy || !confirmed}>Save and enable Gemini test</Button>
      {state.data?.enabled && <Button type="button" variant="secondary" disabled={busy} onClick={() => void update(false)}>Turn off test mode</Button>}
      {onSaved && <Link className="text-sm underline" to="/settings">OpenAI and other API settings</Link>}
    </div>
    {notice && <p role="status" className="text-sm">{notice}</p>}
  </form>;
}
