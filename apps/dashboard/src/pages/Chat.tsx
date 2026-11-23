import React, { useEffect, useRef, useState } from 'react';
import { Send, Bot, User, Square, Trash2 } from 'lucide-react';
import {ConversationAudio,speakReply} from '../components/ConversationAudio';
import {Link} from 'react-router-dom';
import {useQuery} from '@tanstack/react-query';
import { Card, Badge, Button } from '@javo/design-system';
import { ApiError, apiRequest, apiMediaRequest } from '../api/client';
import { useQueryClient } from '@tanstack/react-query';
import {useWorkspaceDraft} from '../components/workspaceDraft';

interface Turn { role: 'user' | 'assistant'; text: string; source?: string }
interface Reply {
  intent: string; response_text: string; action_taken: string | null;
  requires_confirmation: boolean; data: { provider?: string; model?: string };
}

export function Chat({voiceMode=false}:{voiceMode?:boolean}) {
  const queries = useQueryClient();
  const defaults=useQuery({queryKey:['runtime-settings'],queryFn:()=>apiRequest<{default_ai_provider:string}>('/api/settings/'),retry:false});
  const chosen=defaults.data?.default_ai_provider==='gemini'?'gemini':'openai';
  const workspaceDraft=useWorkspaceDraft(['chat']);
  const [input, setInput] = useState(workspaceDraft?.mode==='chat'?workspaceDraft.text:'');
  const [history, setHistory] = useState<Turn[]>([]);
  const [provider, setProvider] = useState('');
  const [language, setLanguage] = useState('hinglish');
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const [audioUrl,setAudioUrl]=useState('');
  const audioRef=useRef('');
  const [pending, setPending] = useState<string | null>(null);
  const abort = useRef<AbortController | null>(null);
  const mounted = useRef(true);
  const context = useRef<Turn[]>([]);
  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; abort.current?.abort(); window.speechSynthesis?.cancel(); if(audioRef.current)URL.revokeObjectURL(audioRef.current); };
  }, []);

  const send = async (text: string, confirmed = false) => {
    const clean = text.trim();
    if (!clean || abort.current) return;
    const controller = new AbortController();
    abort.current = controller;
    setBusy(true); setNotice(''); setPending(null); setInput('');
    if (!confirmed) setHistory(previous => [...previous, { role: 'user' as const, text: clean }].slice(-40));
    try {
      const last=context.current.filter(turn=>turn.role==='assistant').at(-1);
      const wantsWave=/^(?:convert (?:it|this|that|the last reply) (?:to|into) (?:audio|speech)|isko audio (?:mein |me )?(?:badlo|banao)|audio banao)[.!?]*$/i.test(clean);
      const wantsRead=/^(?:read (?:it|that|the last reply)(?: aloud)?|speak (?:it|that|the last reply))[.!?]*$/i.test(clean);
      if(wantsWave||wantsRead){
        if(!last){setNotice('Send a message first, then ask to read or convert the reply.');return;}
        if(wantsRead){speakReply(last.text,language);setNotice('Reading the last reply using your device voice.');return;}
        if(last.text.length>800){setNotice('This reply exceeds the 800-character audio limit. Shorten it or edit it in Voice Studio; nothing was truncated or generated.');return;}
        const response=await apiMediaRequest('/api/voice/tts',{method:'POST',signal:controller.signal,headers:{'Content-Type':'application/json'},body:JSON.stringify({text:last.text,language})});
        const blob=await response.blob();
        if(!mounted.current||controller.signal.aborted)return;
        if(audioRef.current)URL.revokeObjectURL(audioRef.current);
        audioRef.current=URL.createObjectURL(blob);setAudioUrl(audioRef.current);setNotice('Audio generated from the last reply. Play or download it below.');return;
      }
      // Context is session-only, bounded, and contains only completed text exchanges.
      const reply = await apiRequest<Reply>(voiceMode?'/api/chat/command':'/api/chat/message', {
        method: 'POST', signal: controller.signal,
        body: { transcript: clean, confirmed, provider:provider||chosen, language,
          history: context.current.slice(-4).map(turn => ({ role: turn.role, text: turn.text.slice(0, 2000) })) },
      });
      if (!mounted.current || controller.signal.aborted) return;
      if (reply.action_taken) void queries.invalidateQueries({ queryKey: ['runtime-control'] });
      const source = reply.intent === 'assistant_text'
        ? `AI advice · ${reply.data.provider} / ${reply.data.model} · no action performed`
        : reply.action_taken ? `Runtime result · ${reply.action_taken}` : 'Information';
      const assistant: Turn = { role: 'assistant', text: reply.response_text, source };
      setHistory(previous => [...previous, assistant].slice(-40));
      if (reply.intent === 'assistant_text') {
        context.current = [...context.current, { role: 'user', text: clean } as Turn, assistant].slice(-4);
      }
      if (reply.requires_confirmation) setPending(clean);
      if(voiceMode&&!reply.requires_confirmation){try{speakReply(reply.response_text,language);}catch{setNotice("Reply received. Device speech playback is unavailable; use Voice Studio for export.");}}
    } catch (error) {
      if (!mounted.current) return;
      setInput(current=>current||clean);
      if (controller.signal.aborted) setNotice('Request cancelled. Check runtime status for any control changes.');
      else {
        setInput(current=>current||clean);
        const detail = error instanceof ApiError ? (error.detail as { detail?: unknown })?.detail : null;
        setNotice(typeof detail === 'string' ? detail : 'Runtime unavailable. Connect to the local runtime and retry.');
      }
    } finally {
      if (abort.current === controller) abort.current = null;
      if (mounted.current) setBusy(false);
    }
  };

  return <div className="space-y-6">
    <div className="flex flex-wrap justify-between gap-3">
      <div><h1 className="font-display text-2xl font-bold text-slate-900 dark:text-white">{voiceMode?'Javo Voice Chat':'Javo Chat'}</h1>
        <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">Chat directly with Javo. Audio is optional; Voice Studio is a separate tool. Conversation stays in this screen until cleared or you leave it.</p></div>
      <Badge status="info">{voiceMode?'Voice conversation':'Text conversation'}</Badge>
    </div>
    <Card variant="default">
      <p className="text-sm">Ask a question or draft content here. Text chat replies as text. Choose Read aloud or ask to read the last reply when you want audio.</p>
      <div className="mt-4 flex flex-wrap gap-4">
        <label className="text-sm">Provider
          <select aria-label="Companion provider" className="ml-2 rounded border p-2 bg-white dark:bg-slate-900" value={provider||chosen} disabled={busy} onChange={event => { setProvider(event.target.value); context.current = []; setHistory([]); setPending(null); }}>
            <option value="gemini">Gemini · cloud</option><option value="openai">OpenAI · cloud</option>
          </select></label>
        <label className="text-sm">Language
          <select aria-label="Companion language" className="ml-2 rounded border p-2 bg-white dark:bg-slate-900" value={language} disabled={busy} onChange={event => setLanguage(event.target.value)}>
            <option value="hinglish">Hinglish</option><option value="hi">हिन्दी</option><option value="en">English</option>
          </select></label>
      </div>
      {<p className="mt-3 text-sm text-amber-600 dark:text-amber-300">Messages and recent conversation context go to your selected configured API provider. Add a key and enable a usage budget in Settings. No local model is required.</p>}
    </Card>
    <div className="flex flex-wrap gap-4 text-sm"><Link className="underline" to="/settings">API keys and usage limits</Link><Link className="underline" to={voiceMode?'/chat':'/voice-chat'}>{voiceMode?'Text chat':'Voice chat'}</Link><Link className="underline" to="/voice-studio">Voice Studio / audio export</Link></div>
    {voiceMode&&<ConversationAudio language={language} busy={busy} onTranscript={text=>{setInput(text);void send(text);}} onError={setNotice}/>}
    <Card variant="default">
      <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
        <h2 className="font-semibold">Conversation</h2>
        <Button variant="ghost" onClick={()=>window.speechSynthesis?.cancel()}>Stop audio</Button>
        <Button variant="ghost" disabled={busy} leftIcon={<Trash2 className="h-4 w-4" />} onClick={() => { setHistory([]); context.current = []; setPending(null); setNotice('Conversation cleared from this tab.'); }}>Clear conversation</Button>
      </div>
      <div role="log" aria-label="Companion conversation" aria-live="polite" className="space-y-3 max-h-96 overflow-y-auto">
        {history.length === 0 && <p className="text-sm text-slate-500">Ask anything, draft content or continue a conversation. Text replies do not automatically generate audio or execute publishing/approval actions.</p>}
        {history.map((turn, index) => <div key={index} className="flex gap-3 rounded-xl border border-slate-300 dark:border-white/10 p-3">
          {turn.role === 'user' ? <User className="h-5 w-5 shrink-0 text-cyan-600" /> : <Bot className="h-5 w-5 shrink-0 text-violet-500" />}
          <div className="min-w-0"><p className="text-xs text-slate-500 mb-1">{turn.role === 'user' ? 'You' : turn.source}</p>
            <p className="text-sm whitespace-pre-wrap break-words">{turn.text}</p>{turn.role==='assistant'&&<button type="button" className="mt-2 text-xs underline" onClick={()=>{try{speakReply(turn.text,language);}catch{setNotice('Audio playback unavailable; use Voice Studio for export.');}}}>Read aloud</button>}</div>
        </div>)}
      </div>
      {audioUrl&&<div className="mt-4 space-y-2"><audio controls src={audioUrl} aria-label="Generated reply audio"/><a className="text-sm underline" href={audioUrl} download="javo-reply.wav">Download reply WAV</a></div>}
      {notice && <p role="status" className="mt-3 text-sm text-amber-600 dark:text-amber-300">{notice}</p>}
      {pending && <div className="mt-3 flex flex-wrap gap-2"><Button disabled={busy} onClick={() => void send(pending, true)}>Confirm resume</Button><Button variant="ghost" onClick={() => setPending(null)}>Dismiss</Button></div>}
      <form onSubmit={event => { event.preventDefault(); void send(input); }} className="mt-4 flex gap-2">
        <input value={input} maxLength={8000} onChange={event => setInput(event.target.value)} disabled={busy}
          placeholder="Type a message…" aria-label="Companion message"
          className="min-w-0 flex-1 rounded-xl border border-slate-300 dark:border-white/20 bg-white dark:bg-slate-900 p-3 text-sm" />
        {busy ? <Button type="button" onClick={() => abort.current?.abort()} leftIcon={<Square className="h-4 w-4" />}>Cancel</Button>
          : <Button type="submit" disabled={!input.trim()||defaults.isPending} leftIcon={<Send className="h-4 w-4" />}>Send</Button>}
      </form>
      {voiceMode&&<div className="mt-4 flex flex-wrap gap-2">
        {['Runtime status', 'Pause autopilot', 'Resume autopilot', 'Emergency stop'].map(command => <Button key={command} variant="ghost" disabled={busy} onClick={() => void send(command)}>{command}</Button>)}
      </div>}
    </Card>
  </div>;
}
