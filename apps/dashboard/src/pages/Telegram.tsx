import {useState} from 'react';
import {useQuery} from '@tanstack/react-query';
import {Button,Card} from '@javo/design-system';
import {apiRequest} from '../api/client';
import {errorText} from '../components/SpeechStudio';

interface BotStatus{configured:boolean;enabled:boolean;allow_controls:boolean;allowed_users:string[];bot_username:string|null;last_status:string;running:boolean}
export function Telegram(){
 const saved=useQuery({queryKey:['telegram'],queryFn:()=>apiRequest<BotStatus>('/api/telegram/config'),refetchInterval:5000,retry:false});
 const [token,setToken]=useState(''),[draft,setDraft]=useState<{enabled:boolean;controls:boolean;users:string}|null>(null),[notice,setNotice]=useState(''),[code,setCode]=useState(''),[busy,setBusy]=useState(false);
 const value=draft??{enabled:saved.data?.enabled??false,controls:saved.data?.allow_controls??false,users:saved.data?.allowed_users.join(', ')??''};
 async function act(work:()=>Promise<void>){setBusy(true);setNotice('');try{await work();await saved.refetch();}catch(e){setNotice(errorText(e));}finally{setBusy(false);}}
 return <div className="max-w-3xl space-y-6"><h1 className="text-2xl font-semibold">Telegram connection</h1><p>Connect your bot, pair your private chat and talk to Javo using the same configured OpenAI/Gemini provider. The app must stay running. Outbound long polling needs no public desktop port.</p>
 {saved.isError&&<p role="alert">Telegram configuration is unavailable.</p>}
 <Card><p>Bot: {saved.data?.bot_username?'@'+saved.data.bot_username:'Not connected'}</p><p>Connection: {saved.data?.last_status??'Loading…'}</p><p>Polling: {saved.data?.enabled&&saved.data.running?'Enabled':'Off'}</p></Card>
 <Card><form className="space-y-4" onSubmit={e=>{e.preventDefault();void act(async()=>{await apiRequest('/api/telegram/config',{method:'PUT',body:{...(token?{bot_token:token}:{}),enabled:value.enabled,allow_controls:value.controls,allowed_users:value.users.split(/[\s,]+/).filter(Boolean)}});setToken('');setDraft(null);setNotice('Bot identity verified and encrypted configuration saved. Pair your private chat next.');});}}>
 <label className="block">Telegram bot token<input aria-label="Telegram bot token" type="password" autoComplete="off" className="mt-1 w-full rounded border bg-white p-2 dark:bg-slate-900" value={token} onChange={e=>setToken(e.target.value)} maxLength={256}/></label><p className="text-xs">Create/use your own bot token from BotFather. Leave blank to retain the saved token. Saving tests getMe and webhook status with Telegram; token values are never returned.</p>
 <label className="flex gap-2"><input type="checkbox" checked={value.enabled} onChange={e=>setDraft({...value,enabled:e.target.checked})}/>Enable private bot chat and long polling</label>
 <label className="flex gap-2"><input type="checkbox" checked={value.controls} onChange={e=>setDraft({...value,controls:e.target.checked})}/>Allow paired users to pause/stop and explicitly confirm resume</label>
 <label className="block text-sm">Paired numeric user IDs<input aria-label="Telegram paired users" className="mt-1 w-full rounded border bg-white p-2 dark:bg-slate-900" value={value.users} onChange={e=>setDraft({...value,users:e.target.value})}/></label>
 <p className="text-xs">Use the one-time pairing code below if you do not know your numeric ID. Removing an ID revokes its access when these settings are saved. Groups/channels cannot issue commands.</p>
 <Button type="submit" disabled={busy||(!token&&!saved.data?.configured)}>Verify token and save connection</Button>
 </form></Card>
 <Card><h2 className="font-semibold">Pair your private chat</h2><ol className="my-3 list-decimal space-y-2 pl-5 text-sm"><li>Save your token and enable polling.</li><li>Generate a one-time code, open your bot in Telegram and send that exact command privately within ten minutes.</li><li>After the pairing reply, send /help or a normal chat message.</li></ol>
 <Button disabled={busy||!saved.data?.configured} onClick={()=>void act(async()=>{const result=await apiRequest<{command:string}>('/api/telegram/pairing-code',{method:'POST'});setCode(result.command);})}>Generate pairing command</Button>
 {code&&<div className="mt-3 rounded border p-3"><p className="text-xs">Private one-time command. Do not post it publicly.</p><code className="break-all">{code}</code><Button variant="ghost" onClick={()=>setCode('')}>Hide pairing command</Button></div>}
 <p className="mt-3 text-sm">Commands: /status, /goals, /workflows, /pause, /stop, /resume and expiring /confirm. Publishing and workflow approval remain in their exact review screens. Bot chat is not permission for arbitrary shell actions.</p></Card>
 <Button variant="danger" disabled={busy||!saved.data?.configured} onClick={()=>void act(async()=>{await apiRequest('/api/telegram/config',{method:'DELETE'});setCode('');setDraft(null);setNotice('Local Telegram connection and pairing removed.');})}>Disconnect Telegram and remove saved token</Button>
 {notice&&<p role="status" className="rounded border p-3">{notice}</p>}
 </div>;
}
