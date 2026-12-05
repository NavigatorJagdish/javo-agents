import {useState} from 'react';
import {useQuery} from '@tanstack/react-query';
import {Button,Card} from '@javo/design-system';
import {apiRequest,type AccountDto} from '../api/client';
import {errorText} from './SpeechStudio';

const style='mt-1 w-full rounded border bg-white p-2 dark:bg-slate-900';
type App={platform:string;client_id:string;has_client_secret:boolean;redirect_uri:string|null};

function AppForm({app,onSaved}:{app:App;onSaved:()=>Promise<unknown>}){
 const [client,setClient]=useState(app.client_id),[secret,setSecret]=useState(''),[redirect,setRedirect]=useState(app.redirect_uri??''),[notice,setNotice]=useState(''),[busy,setBusy]=useState(false);
 return <form className="space-y-3 border-t py-4" onSubmit={e=>{e.preventDefault();setBusy(true);void apiRequest('/api/accounts/connection-apps/'+app.platform,{method:'PUT',body:{client_id:client,...(secret?{client_secret:secret}:{}),redirect_uri:redirect||null}}).then(async()=>{setSecret('');await onSaved();setNotice('Developer configuration saved encrypted. No account login or post has occurred.');}).catch(e=>setNotice(errorText(e))).finally(()=>setBusy(false));}}>
 <h3 className="font-semibold">{app.platform==='youtube' ? 'Google OAuth setup for YouTube' : `${app.platform} developer app`}</h3>
 {app.platform==='youtube'&&<p className="text-sm">Enable YouTube Data API v3 in your Google project and create a Desktop app OAuth client. <a className="underline" href="https://console.cloud.google.com/apis/credentials" target="_blank" rel="noopener noreferrer">Open Google Cloud credentials</a>. Use the Client ID, not a YouTube API key. Javo never asks for your Google password.</p>}
 <label className="block text-sm">Client ID / Meta app ID<input aria-label={`${app.platform} client ID`} className={style} required value={client} onChange={e=>setClient(e.target.value)}/></label>
 <label className="block text-sm">Client secret / Meta app secret<input aria-label={`${app.platform} client secret`} type="password" autoComplete="off" className={style} value={secret} onChange={e=>setSecret(e.target.value)}/></label>
 <p className="text-xs">Saved secret: {app.has_client_secret?'Configured':'Not configured'}. Leave blank to retain it. Use your own official developer application. Facebook/Instagram may use the same Meta app.</p>
 <label className="block text-sm">Registered callback URL (optional for desktop Google OAuth)<input aria-label={`${app.platform} callback URL`} className={style} placeholder={app.platform==='youtube' ? 'Leave blank for Google Desktop' : 'https://your-registered-host.example/oauth/return'} value={redirect} onChange={e=>setRedirect(e.target.value)}/></label>
 <p className="text-xs">Callback must reach this Javo runtime and end in /oauth/return. Google desktop apps support loopback callbacks. Meta requires a callback allowed by your developer app; Javo does not deploy a public relay automatically.</p>
 <Button type="submit" disabled={busy}>Save {app.platform} developer app</Button>{notice&&<p role="status" className="text-sm">{notice}</p>}
 </form>;
}

export function SocialAppSettings(){
 const apps=useQuery({queryKey:['social-apps'],queryFn:()=>apiRequest<App[]>('/api/accounts/connection-apps'),retry:false});
 return <Card><details><summary className="cursor-pointer font-semibold">Official API developer app setup</summary><p className="my-3 text-sm">Username records alone cannot authorize publishing. Configure developer credentials, then connect each account below with official sign-in or a platform-issued access token. YouTube API keys alone cannot upload; user authorization is required. This Instagram connection uses Facebook Login: a Professional account linked to an authorized Facebook Page.</p>{apps.isError&&<p role="alert">Developer app settings unavailable.</p>}{apps.data?.map(app=><AppForm key={app.platform} app={app} onSaved={()=>apps.refetch()}/>)}</details></Card>;
}

export function SocialApiConnection({account,onConnected}:{account:AccountDto;onConnected:()=>Promise<void>}){
 const [remote,setRemote]=useState(account.platform==='instagram' ? account.username : account.platform==='youtube' && /^UC[A-Za-z0-9_-]{22}$/.test(account.platform_user_id??'') ? account.platform_user_id ?? '' : ''),[token,setToken]=useState(''),[refresh,setRefresh]=useState(''),[authorization,setAuthorization]=useState(''),[notice,setNotice]=useState(''),[busy,setBusy]=useState(false);
 const apps=useQuery({queryKey:['social-apps'],queryFn:()=>apiRequest<App[]>('/api/accounts/connection-apps'),retry:false});
 const app=apps.data?.find(item=>item.platform===account.platform);
 const youtube=account.platform==='youtube';
 const validYoutubeId=/^UC[A-Za-z0-9_-]{22}$/.test(remote.trim());
 const state=useQuery({queryKey:['social-connection',account.id],queryFn:()=>apiRequest<{connection_verified:boolean;verified_at:string|null;publishing_supported:boolean}>(`/api/accounts/${account.id}/connection`),retry:false,refetchInterval:10000});
 async function act(work:()=>Promise<void>){setBusy(true);setNotice('');try{await work();await state.refetch();await onConnected();}catch(e){setNotice(errorText(e));}finally{setBusy(false);}}
 if(!['youtube','facebook','instagram'].includes(account.platform))return <p>This batch connects Facebook Pages, Instagram Professional and YouTube. Other platform adapters remain unavailable.</p>;
 return <div className="space-y-4">
 {apps.isPending&&<p role="status">Loading developer setup…</p>}
 {apps.isError&&<p role="alert">Developer setup could not be loaded. <button className="underline" onClick={()=>void apps.refetch()}>Retry setup</button></p>}
 {youtube&&app&&!app.client_id&&<div><p className="text-sm">Step 1: Set up Google OAuth here. Saving this does not sign in or upload.</p><AppForm app={app} onSaved={()=>apps.refetch()}/></div>}
 {!youtube&&app&&!app.client_id&&<p role="status" className="text-sm">Save the developer app ID in Accounts first.</p>}
 {app?.client_id && account.platform!=='youtube' && !app.has_client_secret && <p role="status" className="text-sm">Save the Meta app secret in Accounts first.</p>}
 {app?.client_id && account.platform!=='youtube' && !app.redirect_uri && <p className="text-sm">Browser sign-in needs the registered Meta callback. An official access token can be verified below.</p>}
 {state.isError && <p role="alert">Connection status could not be loaded. <button className="underline" onClick={()=>void state.refetch()}>Retry status</button></p>}
 <p>Platform: {account.platform}. {state.isPending?'Checking saved grant…':state.isError?'Status unavailable.':state.data?.connection_verified?'Official API grant verified.':'Not API-connected yet.'}</p>{state.data?.verified_at&&<p className="text-xs">Last verified: {state.data.verified_at}. Permissions are checked again before posting.</p>}
 <label className="block text-sm">{youtube?'Step 2: YouTube channel ID':account.platform==='instagram'?'Instagram handle or account ID':'Page ID'}<input aria-label="Remote platform account ID" className={style} value={remote} disabled={busy} placeholder={youtube?'UC…':undefined} onChange={e=>{setRemote(e.target.value);setAuthorization('');}}/></label>
 {youtube?<p className="text-xs">Use the channel ID that starts with UC, not the @handle. <a className="underline" href="https://www.youtube.com/account_advanced" target="_blank" rel="noopener noreferrer">Find your YouTube channel ID</a>. Javo verifies this exact channel before saving the connection.</p>:<p className="text-xs">Leave blank only if the authorized account has one eligible destination. Instagram handles are matched against the linked Professional account returned by Meta.</p>}
 <Button disabled={busy||!app?.client_id||(youtube&&!validYoutubeId)} onClick={()=>void act(async()=>{setAuthorization('');const result=await apiRequest<{authorization_url:string;redirect_uri:string}>(`/api/accounts/${account.id}/oauth/initiate`,{method:'POST',body:{remote_id:remote.trim()}});if(youtube){const target=new URL(result.authorization_url);if(target.origin!=='https://accounts.google.com'||target.pathname!=='/o/oauth2/v2/auth')throw new Error('The runtime did not return an official Google sign-in link.');}setAuthorization(result.authorization_url);setNotice(youtube?'Step 3: Continue with Google and confirm access for the selected channel. No upload happens during sign-in.':'Register/verify this callback in your developer app: '+result.redirect_uri+'. Continue sign-in in the official browser, then refresh this account.');})}>Prepare official sign-in</Button>
 {authorization&&<a className="block underline" href={authorization} target="_blank" rel="noopener noreferrer">Continue with {account.platform==='youtube'?'Google':'Facebook'}</a>}
 <details><summary className="cursor-pointer">Use an existing official access token</summary><form className="mt-3 space-y-3" onSubmit={e=>{e.preventDefault();if(!app?.client_id||(youtube&&!validYoutubeId))return;void act(async()=>{await apiRequest(`/api/accounts/${account.id}/connect-token`,{method:'POST',body:{access_token:token,remote_id:remote.trim(),...(refresh?{refresh_token:refresh}:{})}});setToken('');setRefresh('');setNotice('Remote identity and publishing permissions verified. Credentials saved encrypted.');});}}>
 <label className="block text-sm">Platform access token<input aria-label="Social platform access token" type="password" autoComplete="off" required className={style} value={token} onChange={e=>setToken(e.target.value)}/></label>
 {account.platform==='youtube'&&<label className="block text-sm">Google refresh token (optional)<input type="password" autoComplete="off" className={style} value={refresh} onChange={e=>setRefresh(e.target.value)}/></label>}
 <Button type="submit" disabled={busy||!app?.client_id||(youtube&&!validYoutubeId)}>Verify and connect API token</Button></form></details>
 <Button variant="secondary" disabled={busy||!state.data?.connection_verified} onClick={()=>void act(async()=>{await apiRequest(`/api/accounts/${account.id}/connection/check`,{method:'POST'});setNotice('Current identity and grant rechecked with the official API.');})}>Recheck platform connection</Button>
 {notice&&<p role="status" className="text-sm">{notice}</p>}
 </div>;
}
