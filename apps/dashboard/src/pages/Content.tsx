import { useState, type FormEvent } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { apiRequest, ApiError } from '../api/client';
type Asset = { id: string; title: string; asset_type: string; user_id: string };
type Account = { id: string; username: string; platform: string; user_id: string };
type Schedule = { id: string; asset_id: string; account_id: string; status: string; caption: string | null; scheduled_at: string };
type Preview = { live_platform_enabled: boolean; schedule_id: string; fingerprint: string; snapshot: Record<string, unknown> };
type Receipt = { status: string; message: string; platform_post_id: string | null };
type Timer = { schedule_id: string; mode: 'mock' | 'live'; state: string; due_at: string; reason: string | null };
type Slot = { scheduled_at: string; basis: string; connection_verified: boolean; live_media_compatible: boolean };
const assetPageSize = 50;
const inputStyle = 'w-full rounded border border-slate-400 bg-white dark:bg-slate-900 p-2';
const buttonStyle = 'rounded bg-cyan-700 text-white px-4 py-2 disabled:opacity-40';
export function Content() {
  const qc = useQueryClient();
  const [folder, setFolder] = useState('');
  const [assetPage, setAssetPage] = useState(0);
  const [hour, setHour] = useState('18');
  const preferredHour = hour === '' ? null : Number(hour);
  const validHour = preferredHour !== null && Number.isInteger(preferredHour) && preferredHour >= 0 && preferredHour <= 23;
  const [asset, setAsset] = useState('');
  const [account, setAccount] = useState('');
  const [caption, setCaption] = useState('');
  const [when, setWhen] = useState('');
  const [preview, setPreview] = useState<Preview | null>(null);
  const [receipt, setReceipt] = useState<Receipt | null>(null);
  const [busy, setBusy] = useState(false);
  const [publishMode,setPublishMode]=useState<'mock'|'live'>('mock');
  const [mediaUrl,setMediaUrl]=useState(''),[visibility,setVisibility]=useState('private'),[madeForKids,setMadeForKids]=useState(false);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const assets = useQuery({ queryKey: ['content', assetPage], queryFn: () =>
    apiRequest<Asset[]>(`/api/content/?limit=${assetPageSize + 1}&offset=${assetPage * assetPageSize}`), retry: false });
  const visibleAssets = assets.data?.slice(0, assetPageSize) ?? [];
  const accounts = useQuery({ queryKey: ['saved-accounts', 0], queryFn: () => apiRequest<Account[]>('/api/accounts/'), retry: false });
  const schedules = useQuery({ queryKey: ['schedules'], queryFn: () => apiRequest<Schedule[]>('/api/content/schedule'), retry: false });
  const timers = useQuery({ queryKey: ['content-timers'], queryFn: () => apiRequest<Timer[]>('/api/content/timers'), retry: false, refetchInterval: 5000 });
  async function act(work: () => Promise<void>) {
    setBusy(true); setError(''); setNotice('');
    try { await work(); }
    catch (e) {
      const detail = e instanceof ApiError ? (e.detail as { detail?: unknown })?.detail : null;
      setError(typeof detail === 'string' ? detail : e instanceof Error ? e.message : 'Action failed');
    } finally { setBusy(false); }
  }
  async function scan(e: FormEvent) {
    e.preventDefault();
    await act(async () => {
      const result = await apiRequest<{ discovered_files: number; imported_assets: Asset[] }>('/api/content/scan-folder', { method: 'POST', body: { folder_path: folder, recursive: true } });
      setAsset(''); setAssetPage(0);
      await qc.invalidateQueries({ queryKey: ['content'] });
      setNotice(result.discovered_files + ' files discovered; ' + result.imported_assets.length + ' imported.');
    });
  }
  async function schedule(e: FormEvent) {
    e.preventDefault();
    await act(async () => {
      const date = new Date(when + ':00+05:30');
      if (!Number.isFinite(date.getTime()) || date.getTime() <= Date.now()) throw new Error('Choose a future date and time in India Standard Time.');
      await apiRequest('/api/content/schedule', { method: 'POST', body: { asset_id: asset, account_id: account, caption, scheduled_at: date.toISOString(),platform_options:{...(mediaUrl?{public_media_url:mediaUrl}:{}),privacyStatus:visibility,madeForKids} } });
      await qc.invalidateQueries({ queryKey: ['schedules'] });
      setNotice('Schedule saved. Open its preview to approve a dispatch mode and choose a timer or immediate dispatch.');
    });
  }
  return <section className="space-y-6 text-slate-900 dark:text-slate-100">
    <h1 className="text-3xl font-semibold">Content workflow</h1>
    <p>Import files and review exact content/destination. Simulation is the default. Officially connected Facebook Pages, Instagram Professional and YouTube can be explicitly approved and posted through their APIs.</p>
    {error && <p role="alert" className="border border-red-500 rounded p-3">{error}</p>}
    {notice && <p role="status" className="border border-cyan-600 rounded p-3">{notice}</p>}
    {(assets.isError || accounts.isError || schedules.isError || timers.isError) && <p role="alert">Runtime data unavailable. Reconnect and refresh; no demo records are substituted.</p>}
    <form onSubmit={scan} className="space-y-3 rounded-xl border border-slate-400 p-5">
      <h2 className="text-xl font-semibold">1. Import</h2>
      <label className="block">Local folder path<input className={inputStyle} value={folder} onChange={e => setFolder(e.target.value)} required /></label>
      <button className={buttonStyle} disabled={busy}>Scan folder</button>
      <p>{assets.isPending ? 'Loading assets…' : `${visibleAssets.length} assets on page ${assetPage + 1}.`}</p>
      <div className="flex flex-wrap gap-2">
        <button type="button" className={buttonStyle} disabled={busy || assetPage === 0} onClick={() => {setAsset(''); setAssetPage(page => page - 1);}}>Previous assets</button>
        <button type="button" className={buttonStyle} disabled={busy || (assets.data?.length ?? 0) <= assetPageSize} onClick={() => {setAsset(''); setAssetPage(page => page + 1);}}>Next assets</button>
      </div>
    </form>
    <form onSubmit={schedule} className="space-y-3 rounded-xl border border-slate-400 p-5">
      <h2 className="text-xl font-semibold">2. Prepare schedule</h2>
      <label className="block" htmlFor="content-asset">Asset</label>
      <select id="content-asset" className={inputStyle} required disabled={busy} value={asset} onChange={e => setAsset(e.target.value)}><option value="">Choose asset</option>{visibleAssets.map(a => <option key={a.id} value={a.id}>{a.title} ({a.asset_type})</option>)}</select>
      <label className="block" htmlFor="content-destination">Destination</label>
      <select id="content-destination" className={inputStyle} required disabled={busy} value={account} onChange={e => setAccount(e.target.value)}><option value="">Choose destination</option>{accounts.data?.map(a => <option key={a.id} value={a.id}>{a.username} ({a.platform})</option>)}</select>
      <button type="button" disabled={busy} className={buttonStyle} onClick={() => act(async () => {
        const created = await apiRequest<Account>('/api/accounts/', { method: 'POST', body: { platform: 'other', username: 'Local simulation', metadata: { account_type: 'simulation' } } });
        await qc.invalidateQueries({ queryKey: ['saved-accounts'] }); setAccount(created.id); setNotice('Disconnected simulation destination created. No OAuth or remote account connected.');
      })}>Add local simulation destination</button>
      <label className="block">Caption<textarea className={inputStyle} value={caption} onChange={e => setCaption(e.target.value)} /></label>
      <div className="flex flex-wrap items-end gap-3">
        <label className="block">Preferred hour (IST)<input className={inputStyle} type="number" min={0} max={23} value={hour} disabled={busy} onChange={e=>setHour(e.target.value)} /></label>
        <button type="button" className={buttonStyle} disabled={busy || !asset || !account || !validHour} onClick={() => act(async () => {
          const slot = await apiRequest<Slot>('/api/content/schedule/suggest', { method: 'POST', body: { asset_id: asset, account_id: account, preferred_hour: preferredHour } });
          setWhen(slot.scheduled_at.slice(0, 16));
          const readiness = !slot.connection_verified ? 'Connect the destination for real publishing.' : !slot.live_media_compatible ? 'Choose a media type supported by this platform for real publishing.' : 'Review platform requirements before publishing.';
          setNotice(`${slot.basis} ${readiness}`);
        })}>Suggest posting time</button>
      </div>
      {asset && account && <details><summary>Use these selections in a workflow</summary>
        <p>Copy this data into the workflow’s Trigger data field.</p>
        <textarea readOnly aria-label="Schedule workflow trigger data" className={inputStyle} value={JSON.stringify({asset_id:asset, account_id:account, ...(validHour && {preferred_hour:preferredHour})}, null, 2)} />
      </details>}
      <label className="block">Planned time — IST (UTC+05:30)<input className={inputStyle} type="datetime-local" required value={when} onChange={e => setWhen(e.target.value)} /></label>
      <label className="block">Public HTTPS media URL (required for Instagram)<input aria-label="Public media URL" type="url" className={inputStyle} value={mediaUrl} onChange={e=>setMediaUrl(e.target.value)}/></label>
      <p className="text-xs">Meta fetches this URL directly. Javo does not publish local files to the internet automatically.</p>
      <label className="block">YouTube visibility<select aria-label="YouTube visibility" className={inputStyle} value={visibility} onChange={e=>setVisibility(e.target.value)}><option value="private">Private</option><option value="unlisted">Unlisted</option><option value="public">Public</option></select></label>
      <label className="flex gap-2"><input type="checkbox" checked={madeForKids} onChange={e=>setMadeForKids(e.target.checked)}/>This YouTube video is made for kids</label>
      <button className={buttonStyle} disabled={busy || !asset || !account}>Save schedule</button>
    </form>
    <section className="space-y-3 rounded-xl border border-slate-400 p-5">
      <h2 className="text-xl font-semibold">3. Review and publish or simulate</h2>
      {schedules.data?.length === 0 && <p>No schedules yet.</p>}
      {schedules.data?.map(item => <article key={item.id} className="border-b border-slate-500 py-3 space-y-2">
        <p className="break-all">{item.id} · {item.status}</p><p>{item.caption || '(No caption)'}</p>
        <p>Planned UTC: {item.scheduled_at}</p>
        {timers.data?.filter(timer => timer.schedule_id === item.id).map(timer => <div key={timer.schedule_id}>
          <p>{timer.mode === 'live' ? 'Scheduled API publication' : 'Timed simulation'}: {timer.state}. {timer.reason}</p>
          {['armed', 'held'].includes(timer.state) && <button disabled={busy} className={buttonStyle} onClick={() => act(async () => {
            await apiRequest('/api/content/schedule/' + item.id + '/timer', { method: 'DELETE' });
            await qc.invalidateQueries({ queryKey: ['content-timers'] });
            setNotice('Timer cancelled. Content and approval remain saved.');
          })}>Cancel timer</button>}
        </div>)}
        <div className="flex flex-wrap gap-2">
          <button disabled={busy} className={buttonStyle} onClick={() => act(async () => { setPublishMode('mock'); setReceipt(null); setPreview(await apiRequest<Preview>('/api/content/schedule/' + item.id + '/preview')); })}>Review preview</button>
          <button disabled={busy} className={buttonStyle} onClick={() => act(async () => { setReceipt(await apiRequest<Receipt>('/api/content/schedule/' + item.id + '/receipt')); })}>Load saved receipt</button>
        </div>
      </article>)}
      {preview && <article className="rounded border border-cyan-600 p-4 space-y-3">
        <h3 className="text-lg font-semibold">Exact review snapshot</h3>
        <label className="block">Dispatch mode<select aria-label="Publication mode" className={inputStyle} value={publishMode} onChange={e=>setPublishMode(e.target.value as 'mock'|'live')}><option value="mock">Simulation only</option><option value="live" disabled={!preview.live_platform_enabled}>Real official API publication</option></select></label>
        {!preview.live_platform_enabled&&<p role="status" className="text-sm">Live publishing is disabled for this platform. You can still simulate.</p>}
        {publishMode==='live'&&<p className="text-sm text-amber-600 dark:text-amber-300">This can send the reviewed content to the connected platform. Publish now is immediate, even if a future planning time was saved. Review account, media, caption and visibility.</p>}
        <pre className="whitespace-pre-wrap break-all text-sm">{JSON.stringify(preview.snapshot, null, 2)}</pre>
        <button disabled={busy} className={buttonStyle} onClick={() => act(async () => {
          await apiRequest('/api/content/schedule/' + preview.schedule_id + '/approve', { method: 'POST', body: { mode: publishMode, fingerprint: preview.fingerprint } });
          await qc.invalidateQueries({ queryKey: ['schedules'] }); setNotice(publishMode==='mock'?'This exact snapshot is approved for simulation. Arm its timer or simulate now.':'This exact snapshot is approved for an official API publication. Arm the timer or publish now when ready.');
        })}>{publishMode==='mock'?'Approve this snapshot for simulation':'Approve this exact snapshot for API publication'}</button>
        <button disabled={busy} className={buttonStyle} onClick={() => act(async () => {
          setReceipt(await apiRequest<Receipt>('/api/content/schedule/' + preview.schedule_id + '/publish', { method: 'POST',body:{mode:publishMode,fingerprint:preview.fingerprint} }));
          await qc.invalidateQueries({ queryKey: ['schedules'] });
        })}>{publishMode==='mock'?'Simulate now':'Publish reviewed content now'}</button>
        <button disabled={busy} className={buttonStyle} onClick={() => act(async () => {
          await apiRequest('/api/content/schedule/' + preview.schedule_id + '/timer', { method: 'POST', body: { fingerprint: preview.fingerprint, mode: publishMode } });
          await qc.invalidateQueries({ queryKey: ['content-timers'] });
          setNotice(publishMode === 'live' ? 'Live publication timer armed. Keep the runtime running and resumed at the planned time.' : 'Timed simulation armed. Keep the runtime running and resumed.');
        })}>{publishMode === 'live' ? 'Arm reviewed publication timer' : 'Arm timed simulation'}</button>
        <p className="text-sm">Manual simulation runs now, regardless of planned time. Approval is checked again by the runtime.</p>
        <p className="text-sm">Timers run only while the runtime is available and resumed. Missed, paused or changed work is held for review. Create a new future schedule for held work. Timers never run after the dispatch window has expired.</p>
      </article>}
      {receipt && <article role="status" className="rounded border border-cyan-600 p-4"><h3>Receipt: {receipt.status}</h3><p>{receipt.message}</p><p className="break-all">{receipt.platform_post_id}</p></article>}
    </section>
  </section>;
}
