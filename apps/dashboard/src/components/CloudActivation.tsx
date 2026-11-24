import {useState} from 'react';
import {useQuery,useQueryClient} from '@tanstack/react-query';
import {Button} from '@javo/design-system';
import {apiRequest} from '../api/client';
import {errorText} from './SpeechStudio';

export function CloudActivation(){
 const cache=useQueryClient();
 const saved=useQuery({queryKey:['runtime-settings'],queryFn:()=>apiRequest<{cloud_execution_authorized:boolean;ai_daily_budget:number;ai_monthly_budget:number}>('/api/settings/'),retry:false});
 const catalog=useQuery({queryKey:['cloud-models'],queryFn:()=>apiRequest<{valid_until:string;models:Record<string,string[]>}>('/api/settings/cloud-models'),retry:false});
 const [draft,setDraft]=useState<{enabled:boolean;daily:string;monthly:string}|null>(null),[notice,setNotice]=useState(''),[busy,setBusy]=useState(false);
 const value=draft??{enabled:saved.data?.cloud_execution_authorized??false,daily:String(saved.data?.ai_daily_budget??0),monthly:String(saved.data?.ai_monthly_budget??0)};
 return <section className="space-y-3 rounded-xl border border-slate-400 p-4"><h3 className="font-semibold">Activate API chat</h3><p className="text-sm">Save an OpenAI or Gemini key below, choose a reviewed model and set usage limits here. Your messages go to that provider. Limits cover Javo estimates, not other apps using the same key; provider billing remains authoritative.</p>
 {catalog.data&&<p className="text-xs">Reviewed text models: {Object.entries(catalog.data.models).map(([p,m])=>`${p}: ${m.join(', ')}`).join(' · ')}. Price review valid through {catalog.data.valid_until}.</p>}
 <label className="flex gap-2"><input type="checkbox" checked={value.enabled} onChange={e=>setDraft({...value,enabled:e.target.checked})}/>I enable cloud API requests within my saved usage limits.</label>
 <div className="grid gap-3 sm:grid-cols-2">{(['daily','monthly'] as const).map(key=><label key={key} className="text-sm">{key==='daily'?'Daily':'Monthly'} limit (USD)<input aria-label={`${key} API budget`} className="w-full rounded border bg-white p-2 dark:bg-slate-900" type="number" min="0" max="10000" step="0.01" value={value[key]} onChange={e=>setDraft({...value,[key]:e.target.value})}/></label>)}</div>
 <p className="text-xs">Zero limits block generation. Gemini free-tier eligibility is controlled by Google; Javo does not assume a key is free. No API call is made by saving.</p>
 <Button disabled={busy||!saved.data||!draft||(value.enabled&&(!(Number(value.daily)>0)||!(Number(value.monthly)>0)))} onClick={()=>{setBusy(true);setNotice('');void apiRequest('/api/settings/',{method:'PUT',body:{cloud_execution_authorized:value.enabled,ai_daily_budget:Number(value.daily),ai_monthly_budget:Number(value.monthly)}}).then(async()=>{await Promise.all([cache.invalidateQueries({queryKey:['runtime-settings']}),cache.invalidateQueries({queryKey:['gemini-test']})]);setDraft(null);setNotice('API activation and limits saved. Send a short chat message to test generation.');}).catch(e=>setNotice(errorText(e))).finally(()=>setBusy(false));}}>Save API activation and limits</Button>
 {notice&&<p role="status" className="text-sm">{notice}</p>}
 </section>;
}
