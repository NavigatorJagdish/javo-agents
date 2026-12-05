import React, {useState} from 'react';
import {useQuery, useQueryClient} from '@tanstack/react-query';
import {useSearchParams} from 'react-router-dom';
import {Card, Button, Modal} from '@javo/design-system';
import {apiRequest, apiMediaRequest} from '../api/client';
import {errorText} from '../components/SpeechStudio';

interface Item {id: string; repository: string; commit: string; license: string; archived: boolean; purpose: string; integration: string}
interface Grant {id: string; client: string; label: string; scopes: string[]; expires_at: string; revoked_at: string | null}
const scopes = ['read_status', 'read_goals', 'read_workflows', 'propose_workflow', 'read_own_results'];
export const Integrations: React.FC = () => {
  const cache = useQueryClient();
  const catalog = useQuery({queryKey: ['integration-catalog'], queryFn: () => apiRequest<{items: Item[]; message: string; policy: {memory_headroom_mb: number; max_local_workers: number}}>('/api/integrations/catalog'), retry: false});
  const grants = useQuery({queryKey: ['integration-grants'], queryFn: () => apiRequest<Grant[]>('/api/integrations/grants'), retry: false});
  const [params] = useSearchParams();
  const n8n = params.get('client') === 'n8n';
  const [client, setClient] = useState(n8n ? 'n8n' : 'hermes'); const [label, setLabel] = useState(n8n ? 'My n8n workflow' : 'My local client');
  const [selected, setSelected] = useState(n8n ? ['read_status', 'read_workflows', 'propose_workflow', 'read_own_results'] : ['read_status']); const [hours, setHours] = useState(24);
  const [secret, setSecret] = useState(''); const [notice, setNotice] = useState(''); const [busy, setBusy] = useState(false); const [confirm, setConfirm] = useState(false);
  async function action(work: () => Promise<void>) {setBusy(true); setNotice(''); try {await work();} catch (e) {setNotice(errorText(e));} finally {setBusy(false);}}
  async function download(format: string) {
    const response = await apiMediaRequest('/api/integrations/exports/'+format);
    const url = URL.createObjectURL(await response.blob());
    const link = document.createElement('a'); link.href = url; link.download = 'javo-'+format+(format === 'aider' ? '.txt' : '.json'); link.click(); window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  return <section className="space-y-5 min-w-0">
    <h1 className="text-3xl font-bold">Integrations</h1>
    <p className="max-w-xl text-sm">Manage what connected tools can read and the workflows they can send for your review.</p>
    {catalog.isError && <p role="alert">Integration catalog could not be loaded. <button onClick={() => void catalog.refetch()}>Retry</button></p>}
    <Card><div className="space-y-3">
      <h2 className="text-xl font-semibold">Create a client grant</h2>
      <label className="block text-sm">Client<select aria-label="Integration client" value={client} onChange={e => setClient(e.target.value)} className="block w-full bg-transparent border rounded p-2">{catalog.data?.items.filter(i => i.id !== 'mcp-directory').map(i => <option key={i.id} value={i.id}>{i.id}</option>)}</select></label>
      <label className="block text-sm">Grant label<input aria-label="Grant label" className="block w-full bg-transparent border rounded p-2" maxLength={100} value={label} onChange={e => setLabel(e.target.value)}/></label>
      <label className="block text-sm">Expiry in hours<input aria-label="Grant lifetime" type="number" className="block bg-transparent border rounded p-2" min={1} max={168} value={hours} onChange={e => setHours(Number(e.target.value))}/></label>
      <div className="flex flex-wrap gap-4">{scopes.map(scope => <label className="text-sm" key={scope}><input type="checkbox" checked={selected.includes(scope)} onChange={e => setSelected(e.target.checked ? [...selected, scope] : selected.filter(s => s !== scope))}/> {scope.replaceAll('_',' ')}</label>)}</div>
      <p className="text-xs">A grant shares only the data you select. Review and approval stay in Javo.</p>
      <Button disabled={busy || !label.trim() || selected.length === 0} onClick={() => setConfirm(true)}>Review client access</Button>
      {secret && <div className="border rounded p-3 space-y-2"><p>Copy this token once into the selected client’s protected credential settings. Closing this page discards this displayed copy.</p><input aria-label="New integration token" type="password" readOnly value={secret} className="w-full bg-transparent border p-2"/><div className="flex gap-2"><Button onClick={() => void navigator.clipboard.writeText(secret).then(() => setNotice('Token copied.')).catch(() => setNotice('Clipboard unavailable. Select and copy the token manually.'))}>Copy token</Button><Button variant="ghost" onClick={() => setSecret('')}>Hide token</Button></div></div>}
    </div></Card>
    <Card><h2 className="text-xl font-semibold">Saved grants</h2>{grants.isError && <p role="alert">Grants could not be loaded.</p>}{grants.data?.length === 0 && <p>No saved client grants.</p>}
      {grants.data?.map(grant => <div key={grant.id} className="border-b py-3 space-y-2"><p>{grant.label} · {grant.client} · {grant.revoked_at ? 'revoked' : new Date(grant.expires_at).getTime() <= Date.now() ? 'expired' : 'configured grant'}</p><p className="text-xs break-words">{grant.scopes.join(', ')} · expires {new Date(grant.expires_at).toLocaleString()}</p>{!grant.revoked_at && <Button variant="ghost" disabled={busy} onClick={() => void action(async () => {await apiRequest('/api/integrations/grants/'+grant.id+'/revoke',{method:'POST'}); setSecret(''); await cache.invalidateQueries({queryKey:['integration-grants']}); setNotice('Client grant revoked. Pending proposals from this grant cannot be approved.');})}>Revoke {grant.label}</Button>}</div>)}
    </Card>
    <details className="rounded-lg border border-[#dce2dd] p-4 dark:border-white/10">
      <summary className="cursor-pointer font-medium">Developer references and exports</summary>
      <p className="my-3 text-sm">Source references for available adapters. Check your external service separately.</p>
      <ul className="divide-y divide-[#dce2dd] dark:divide-white/10">{catalog.data?.items.map(item => <li key={item.id} className="py-3">
        <h2 className="font-medium">{item.id}{item.archived ? ' · Archived' : ''}</h2>
        <p className="text-sm">{item.integration}</p>
        <a href={item.repository+'/tree/'+item.commit} target="_blank" rel="noreferrer noopener" className="text-sm underline underline-offset-4">{item.license} source reference</a>
      </li>)}</ul>
      <div className="mt-3 flex flex-wrap gap-2">{['aider','task-master','agent-inbox'].map(format => <Button size="sm" variant="secondary" key={format} disabled={busy} onClick={() => void action(() => download(format))}>Export {format}</Button>)}</div>
    </details>
    {notice && <p role="status">{notice}</p>}
    <Modal open={confirm} onClose={() => setConfirm(false)} title="Review integration permissions"><div className="space-y-3"><p>Create a {hours}-hour grant for {client} with: {selected.join(', ')}?</p><p>Only share it with the selected trusted client. Reads may disclose saved private data to that client. No tool is started automatically.</p><Button disabled={busy} onClick={() => void action(async () => {const value=await apiRequest<{token:string}>('/api/integrations/grants',{method:'POST',body:{client,label,scopes:selected,lifetime_hours:hours}}); setSecret(value.token); setConfirm(false); await cache.invalidateQueries({queryKey:['integration-grants']});})}>Create reviewed grant</Button></div></Modal>
  </section>;
};
