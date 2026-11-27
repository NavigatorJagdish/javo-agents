import { useState, type FormEvent } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Button } from '@javo/design-system';
import { apiRequest, ApiError } from '../api/client';

export type ProviderInfo = { name: string; model: string; base_url: string | null; enabled: boolean; has_api_key: boolean };
const inputStyle = 'w-full rounded border border-slate-400 bg-white dark:bg-slate-900 p-2';

export function ProviderEditor({ provider, available, onSaved, preferOnSave = false }: {
  provider: ProviderInfo; available: boolean; onSaved: (provider: ProviderInfo) => Promise<void>;
  preferOnSave?: boolean;
}) {
  const cache = useQueryClient();
  const cloud = provider.name !== 'ollama';
  const [automatic, setAutomatic] = useState(cloud);
  const [model, setModel] = useState(provider.model);
  const [endpoint, setEndpoint] = useState(provider.base_url ?? '');
  const [enabled, setEnabled] = useState(provider.enabled);
  const [key, setKey] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  async function run(work: () => Promise<void>) {
    setBusy(true); setError(''); setNotice('');
    try { await work(); }
    catch (failure) {
      const detail = failure instanceof ApiError ? (failure.detail as { detail?: unknown })?.detail : null;
      setError(typeof detail === 'string' ? detail : 'Provider configuration could not be saved.');
    } finally { setBusy(false); }
  }
  async function invalidateInventory() {
    await Promise.all([
      cache.invalidateQueries({queryKey: ['provider-models', provider.name]}),
      cache.invalidateQueries({queryKey: ['gemini-test']}),
      cache.invalidateQueries({queryKey: ['runtime-settings']}),
    ]);
  }
  function save(event: FormEvent) {
    event.preventDefault();
    void run(async () => {
      const base = '/api/settings/ai-providers/' + provider.name;
      const replacement = key.trim();
      const useInventory = cloud && automatic && (enabled || !!replacement);
      const saved = await apiRequest<ProviderInfo>(base + (useInventory ? '/auto' : ''), { method: 'PUT', body: {
        enabled,
        ...(!automatic && { model, ...(provider.name !== 'gemini' ? { base_url: endpoint.trim() } : {}) }),
        ...(replacement && { api_key: replacement }),
        ...(useInventory && preferOnSave && { make_default: true }),
      } });
      setKey(''); setModel(saved.model); setEndpoint(saved.base_url ?? ''); setEnabled(saved.enabled);
      await invalidateInventory();
      await onSaved(saved);
      setNotice(useInventory ? `Saved ${saved.model} from this key’s model list. Generation follows your saved API permissions and limits.`
        : 'Saved encrypted provider configuration. Connection has not been tested.');
    });
  }
  return <form onSubmit={save} className="border-b border-slate-500 py-4 space-y-3">
    <h3 className="font-semibold">{provider.name}</h3>
    {error && <p role="alert">{error}</p>}{notice && <p role="status">{notice}</p>}
    {cloud && <label className="flex gap-2 items-center">
      <input type="checkbox" checked={automatic} disabled={!available || busy} onChange={event => {
        setAutomatic(event.target.checked);
        if (!event.target.checked) { setModel(provider.model); setEndpoint(provider.base_url ?? ''); }
      }}/>
      Choose {provider.name} model automatically
    </label>}
    {automatic ? <p className="text-sm">Saved model {provider.has_api_key ? provider.model : '—'}</p>
      : <label className="block">{provider.name} model
          <input className={inputStyle} value={model} required maxLength={128} disabled={!available || busy} onChange={event => setModel(event.target.value)} />
        </label>}
    {!automatic && provider.name !== 'gemini' && <label className="block">{provider.name} endpoint
      <input className={inputStyle} value={endpoint} required disabled={!available || busy} onChange={event => setEndpoint(event.target.value)} />
    </label>}
    <label className="flex gap-2 items-center"><input type="checkbox" checked={enabled} disabled={!available || busy} onChange={event => setEnabled(event.target.checked)} />Enable {provider.name}</label>
    {provider.name !== 'ollama' && <>
      <p>Saved key: {provider.has_api_key ? 'Configured' : 'Not configured'}</p>
      <label className="block">{provider.name} replacement API key
        <input type="password" autoComplete="off" className={inputStyle} value={key} disabled={!available || busy} onChange={event => {
          setKey(event.target.value);
          if (event.target.value.trim() && !provider.has_api_key) setEnabled(true);
        }} />
      </label>
      <p className="text-sm">Leave blank to keep the current key. Removing a key disables this provider; it does not revoke the key at its issuer.</p>
    </>}
    <div className="flex flex-wrap gap-2">
      <Button type="submit" disabled={!available || busy}>Save {provider.name}</Button>
      {provider.name!=='ollama'&&<Button variant="secondary" disabled={busy||!provider.has_api_key} onClick={()=>void run(async()=>{const result=await apiRequest<{message:string}>('/api/settings/ai-providers/'+provider.name+'/check',{method:'POST'});setNotice(result.message);})}>Test {provider.name} API connection</Button>}
      {provider.name !== 'ollama' && <Button variant="danger" disabled={!available || busy || !provider.has_api_key} onClick={() => { void run(async () => {
        const saved = await apiRequest<ProviderInfo>('/api/settings/ai-providers/' + provider.name + '/credentials', { method: 'DELETE' });
        setKey(''); setEnabled(false); await invalidateInventory(); await onSaved(saved); setNotice('Saved credentials removed and provider disabled.');
      }); }}>Remove {provider.name} credentials</Button>}
    </div>
  </form>;
}
