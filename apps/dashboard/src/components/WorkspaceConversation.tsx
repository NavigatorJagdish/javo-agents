import './workspaceConversation.css';
import { useEffect, useRef, useState } from 'react';
import { ArrowUp, Mic, Square, Settings2, Plus, Volume2 } from 'lucide-react';
import {ConversationAudio,speakReply} from './ConversationAudio';
import {HandsFreeConversation} from './HandsFreeConversation';
import { Link, useNavigate } from 'react-router-dom';
import { putWorkspaceDraft, type WorkspaceMode } from './workspaceDraft';
import {useQuery} from '@tanstack/react-query';
import { Button } from '@javo/design-system';
import { ProviderEditor, type ProviderInfo } from './ProviderEditor';
import { CloudActivation } from './CloudActivation';
import { GeminiTestSetup } from './GeminiTestSetup';
import { errorText } from './SpeechStudio';
import { ApiError, apiRequest, apiMediaRequest } from '../api/client';
import { useQueryClient } from '@tanstack/react-query';


interface Turn { role: 'user' | 'assistant'; text: string; source?: string }
interface Reply {
  intent: string; response_text: string; action_taken: string | null;
  requires_confirmation: boolean; data: { provider?: string; model?: string };
}

type Provider = 'gemini' | 'openai' | 'ollama';
type VoiceOutput = 'device' | 'gemini' | 'kokoro';
type GeminiBillingMode = 'free-test' | 'paid';
type TalkProvider = 'ollama' | 'gemini';
type LocalStatus = {status:string; selected_model:string|null; can_prepare:boolean; can_use_installation?:boolean; message:string};
const providerName: Record<Provider, string> = { ollama:'Local Ollama', openai:'OpenAI', gemini:'Gemini' };
export function WorkspaceConversation() {
  const [voiceMode, setVoiceMode] = useState(false);
  const [activeSession, setActiveSession] = useState(0);
  const voiceSession = useRef(0);
  const sessionSequence = useRef(0);
  const spokenSession = useRef(0);
  const sessionActive = activeSession > 0;
  const [voiceOutput, setVoiceOutput] = useState<VoiceOutput>('device');
  const [voiceTone, setVoiceTone] = useState('calm');
  const [localTone, setLocalTone] = useState('neutral');
  const [reviewTranscript, setReviewTranscript] = useState(true);
  const [consentedVoiceMode, setConsentedVoiceMode] = useState<GeminiBillingMode | null>(null);
  const [showSetup, setShowSetup] = useState(false);
  const [setupMode, setSetupMode] = useState<'openai' | 'gemini' | 'gemini-free'>('gemini-free');
  const [captureActive, setCaptureActive] = useState(false);
  const transcriptEnd = useRef<HTMLDivElement>(null);
  const queries = useQueryClient();
  const navigate = useNavigate();
  const defaults=useQuery({queryKey:['runtime-settings'],queryFn:()=>apiRequest<{default_ai_provider:string}>('/api/settings/'),retry:false});
  const providers = useQuery({
    queryKey: ['runtime-providers'], retry: false,
    queryFn: () => apiRequest<ProviderInfo[]>('/api/settings/ai-providers'),
  });
  const providerStorage = useQuery({
    queryKey: ['provider-storage'],
    enabled: showSetup,
    retry: false,
    queryFn: () => apiRequest<{available: boolean}>('/api/settings/provider-storage'),
  });
  const setupProvider = providers.data?.find(item => item.name === setupMode);
  const geminiTest = useQuery({
    queryKey: ['gemini-test'], retry: false,
    queryFn: () => apiRequest<{enabled: boolean}>('/api/settings/gemini-test'),
  });
  const geminiBillingMode = geminiTest.data ? (geminiTest.data.enabled ? 'free-test' : 'paid') : null;
  const geminiVoiceConsent = geminiBillingMode !== null && geminiBillingMode === consentedVoiceMode;
  const configured = (name: string) => providers.data?.find(item => item.name === name && item.enabled && (name === 'ollama' || item.has_api_key));
  const localStatus = useQuery({queryKey:['chat-local-status', configured('ollama')?.model], retry:false,
    queryFn:()=>apiRequest<LocalStatus>('/api/chat/local-status')});
  const localReady = localStatus.data?.status === 'available';
  const [preparingLocal,setPreparingLocal] = useState(false);
  const voiceCapabilities = useQuery({queryKey:['voice-capabilities'], enabled:voiceMode, retry:false,
    queryFn:()=>apiRequest<{speech_to_text:boolean; text_to_speech:boolean}>('/api/voice/capabilities')});
  const runtimeControl = useQuery({queryKey:['runtime-control'], retry:false,
    refetchInterval:sessionActive ? 2000 : false, refetchIntervalInBackground:true,
    queryFn:()=>apiRequest<{emergency_stopped:boolean}>('/api/security/autopilot-status')});
  const preferred = defaults.data?.default_ai_provider === 'ollama' ? 'ollama'
    : defaults.data?.default_ai_provider === 'openai' ? 'openai' : 'gemini';
  const chosen: Provider = configured(preferred) && (preferred !== 'ollama' || localReady) ? preferred : configured('openai') ? 'openai' : 'gemini';
  const [input, setInput] = useState('');
  const [history, setHistory] = useState<Turn[]>([]);
  const [provider, setProvider] = useState<Provider | ''>('');
  const selectedProvider = provider || chosen;
  const [modelChoice, setModelChoice] = useState('');
  const models = useQuery({
    queryKey: ['provider-models', selectedProvider],
    enabled: selectedProvider !== 'ollama' && !!configured(selectedProvider),
    retry: false,
    staleTime: 60000,
    queryFn: () => apiRequest<{recommended: string | null; models: Array<{id: string; name: string; selectable: boolean}>}>(
      '/api/settings/ai-providers/' + selectedProvider + '/models',
    ),
  });
  const [refreshingModels, setRefreshingModels] = useState(false);
  const [modelRefreshError, setModelRefreshError] = useState('');
  async function refreshModels() {
    setRefreshingModels(true);
    setModelRefreshError('');
    try {
      const data = await apiRequest<typeof models.data>('/api/settings/ai-providers/' + selectedProvider + '/models?refresh=true');
      if (mounted.current) queries.setQueryData(['provider-models', selectedProvider], data);
    } catch (error) {
      if (mounted.current) setModelRefreshError(errorText(error));
    } finally {
      if (mounted.current) setRefreshingModels(false);
    }
  }
  const [language, setLanguage] = useState('hinglish');
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const [audioUrl,setAudioUrl]=useState('');
  const [audioSource, setAudioSource] = useState('');
  const [autoPlayAudio, setAutoPlayAudio] = useState(false);
  const audioRef=useRef('');
  const voiceAbort = useRef<AbortController | null>(null);
  const pendingVoiceText = useRef('');
  const interruptedVoiceText = useRef('');
  const [pending, setPending] = useState<string | null>(null);
  const abort = useRef<AbortController | null>(null);
  const mounted = useRef(true);
  const context = useRef<Turn[]>([]);
  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; abort.current?.abort(); voiceAbort.current?.abort(); window.speechSynthesis?.cancel(); if(audioRef.current)URL.revokeObjectURL(audioRef.current); };
  }, []);

  useEffect(() => {
    if (history.length) transcriptEnd.current?.scrollIntoView({block: 'nearest'});
  }, [history]);

  useEffect(() => {
    if (runtimeControl.data?.emergency_stopped && voiceSession.current) stopTalk('Voice chat stopped by Emergency Stop.');
  }, [runtimeControl.data?.emergency_stopped]);

  useEffect(() => {
    const pause = () => {
      if (voiceSession.current) stopTalk('Voice chat stopped when Javo went into the background.');
    };
    window.addEventListener('javo-mobile-background', pause);
    return () => window.removeEventListener('javo-mobile-background', pause);
  }, []);

  function stopAudio() {
    spokenSession.current = 0;
    voiceAbort.current?.abort();
    window.speechSynthesis?.cancel();
    replyPlayer()?.pause();
  }

  function replyPlayer() {
    return document.getElementById('workspace-reply-audio')?.querySelector('audio');
  }

  function interruptTalk() {
    if (!voiceSession.current || (!abort.current && !voiceAbort.current && !spokenSession.current)) return;
    if (abort.current) interruptedVoiceText.current = pendingVoiceText.current.slice(-1000);
    abort.current?.abort();
    abort.current = null;
    pendingVoiceText.current = '';
    setBusy(false);
    if (spokenSession.current && audioRef.current) {
      replyPlayer()?.pause();
      URL.revokeObjectURL(audioRef.current);
      audioRef.current = '';
      setAudioUrl('');
    }
    stopAudio();
    setNotice('');
  }

  function stopTalk(message: string) {
    voiceSession.current = 0;
    setActiveSession(0);
    pendingVoiceText.current = '';
    interruptedVoiceText.current = '';
    abort.current?.abort();
    stopAudio();
    setConsentedVoiceMode(null);
    setNotice(message);
  }

  async function prepareLocal() {
    setPreparingLocal(true);
    try {
      const installed = localStatus.data?.can_use_installation;
      const result = await apiRequest<LocalStatus>(installed ? '/api/chat/use-installed-local' : '/api/settings/ai-providers/ollama/check',{method:'POST'});
      if (installed) void providers.refetch();
      const status = await localStatus.refetch();
      if (mounted.current) setNotice(status.data?.status === 'available' ? 'Local Ollama is ready. Select it from the provider menu.' : result.message);
    } catch (error) {
      if (mounted.current) setNotice(errorText(error));
    } finally {
      if (mounted.current) setPreparingLocal(false);
    }
  }

  function startTalk(target: TalkProvider) {
    if (voiceSession.current || busy || captureActive || input.trim() || runtimeControl.data?.emergency_stopped) return;
    if (!voiceCapabilities.data?.speech_to_text) return;
    if (target === 'ollama' ? !localReady || !voiceCapabilities.data.text_to_speech : !configured('gemini') || !geminiBillingMode) return;
    if (target !== selectedProvider) { resetConversation(); setProvider(target); setModelChoice(''); }
    else stopAudio();
    setVoiceOutput(target === 'ollama' ? 'kokoro' : 'gemini');
    setConsentedVoiceMode(target === 'gemini' ? geminiBillingMode : null);
    setShowSetup(false);
    setPending(null);
    setNotice('');
    voiceSession.current = ++sessionSequence.current;
    setActiveSession(voiceSession.current);
  }

  async function playConversationReply(text: string, session=0) {
    stopAudio();
    if (voiceOutput === 'device') {
      try { speakReply(text, language); setNotice('Reading the last reply using your device voice.'); }
      catch { setNotice('Reply available in text. Device speech playback is unavailable.'); }
      return;
    }
    const cloud = voiceOutput === 'gemini';
    if (cloud && (!geminiVoiceConsent || selectedProvider !== 'gemini' || !configured('gemini') || !geminiBillingMode)) {
      const message = 'Select Gemini for chat and confirm Gemini voice settings.';
      if (session && session===voiceSession.current) stopTalk(message);
      else setNotice(message);
      return;
    }
    if (text.length > 800) {
      const message = 'Spoken replies accept up to 800 characters. Ask Javo for a shorter reply.';
      if (session && session===voiceSession.current) stopTalk(message);
      else setNotice(message);
      return;
    }
    const controller = new AbortController();
    voiceAbort.current = controller;
    setNotice(cloud ? 'Preparing Gemini voice…' : 'Preparing local Kokoro voice…');
    const hindi = language === 'hi' || /[\u0900-\u097f]/.test(text);
    try {
      const response = await apiMediaRequest(cloud ? '/api/voice/gemini-speech' : '/api/voice/tts', {
        method: 'POST', signal: controller.signal, headers: {'Content-Type': 'application/json'},
        body: JSON.stringify(cloud ? {
          text, tone: voiceTone, cloud_consent: true,
          billing_mode: geminiBillingMode,
        } : {
          text, voice: hindi ? 'hf_alpha' : 'am_adam', language, emotion:localTone, conversation:true,
        }),
      });
      const audio = await response.blob();
      if (!mounted.current || controller.signal.aborted) return;
      if (audioRef.current) URL.revokeObjectURL(audioRef.current);
      audioRef.current = URL.createObjectURL(audio);
      setAudioSource(cloud ? 'Gemini voice' : 'Local Kokoro voice');
      setAutoPlayAudio(true);
      spokenSession.current = session;
      setAudioUrl(audioRef.current);
      setNotice((cloud ? 'Gemini voice' : 'Local Kokoro voice') + ' ready. Press Play if playback does not start.');
    } catch (error) {
      if (mounted.current && !controller.signal.aborted) {
        if (session && session===voiceSession.current) stopTalk(errorText(error));
        else setNotice(errorText(error));
      }
    } finally {
      if (voiceAbort.current === controller) voiceAbort.current = null;
    }
  }

  function resetConversation() {
    stopAudio();
    setHistory([]);
    context.current = [];
    setPending(null);
    setNotice('');
    if (audioRef.current) URL.revokeObjectURL(audioRef.current);
    audioRef.current = '';
    setAudioUrl('');
  }

  const send = async (text: string, confirmed = false, controls = voiceMode, session=0) => {
    let clean = text.trim();
    if (!clean || abort.current || refreshingModels || (session && session !== voiceSession.current)) return;
    if (session && interruptedVoiceText.current) {
      const continued = interruptedVoiceText.current + '\n' + clean;
      if (continued.length <= (selectedProvider === 'ollama' ? 3500 : 8000)) clean = continued;
      interruptedVoiceText.current = '';
    }
    if (selectedProvider === 'ollama' && clean.length > 3500) {
      if (session && session===voiceSession.current) stopTalk('Local chat accepts up to 3,500 characters per message.');
      else setNotice('Local chat accepts up to 3,500 characters per message.');
      return;
    }
    const controller = new AbortController();
    abort.current = controller;
    if (session) pendingVoiceText.current = clean;
    stopAudio();
    setBusy(true); setNotice(''); setPending(null); setInput('');
    const userTurn: Turn = {role:'user', text:clean};
    if (!confirmed) setHistory(previous => [...previous, userTurn].slice(-40));
    try {
      const last=context.current.filter(turn=>turn.role==='assistant').at(-1);
      const wantsWave=/^(?:convert (?:it|this|that|the last reply) (?:to|into) (?:audio|speech)|isko audio (?:mein |me )?(?:badlo|banao)|audio banao)[.!?]*$/i.test(clean);
      const wantsRead=/^(?:read (?:it|that|the last reply)(?: aloud)?|speak (?:it|that|the last reply))[.!?]*$/i.test(clean);
      if(!session && (wantsWave||wantsRead)){
        if(!last){setNotice('Send a message first, then ask to read or convert the reply.');return;}
        if(wantsRead || voiceOutput === 'gemini'){
          void playConversationReply(last.text);
          return;
        }
        if(last.text.length>800){setNotice('This reply exceeds the 800-character audio limit. Shorten it or edit it in Voice Studio; nothing was truncated or generated.');return;}
        const hindi = language === 'hi' || /[\u0900-\u097f]/.test(last.text);
        const response=await apiMediaRequest('/api/voice/tts',{method:'POST',signal:controller.signal,headers:{'Content-Type':'application/json'},body:JSON.stringify({text:last.text,language,voice:hindi?'hf_alpha':'af_heart',emotion:localTone,conversation:true})});
        const blob=await response.blob();
        if(!mounted.current||controller.signal.aborted)return;
        if(audioRef.current)URL.revokeObjectURL(audioRef.current);
        audioRef.current=URL.createObjectURL(blob);setAudioSource('Local voice');setAutoPlayAudio(false);setAudioUrl(audioRef.current);setNotice('Audio generated from the last reply. Play or download it below.');return;
      }
      // Context is session-only, bounded, and contains only completed text exchanges.
      const reply = await apiRequest<Reply>(controls ? '/api/chat/command' : '/api/chat/message', {
        method: 'POST', signal: controller.signal,
        body: { transcript: clean, confirmed, provider:selectedProvider, language,
          ...((controls || session) && {spoken_reply: true}),
          ...(modelChoice && {model: modelChoice}),
          history: context.current.slice(-12).map(turn => ({ role: turn.role, text: turn.text.slice(0, 1000) })) },
      });
      if (!mounted.current || controller.signal.aborted) {
        if (mounted.current && session) setHistory(previous => previous.filter(turn => turn !== userTurn));
        return;
      }
      if (reply.action_taken) void queries.invalidateQueries({ queryKey: ['runtime-control'] });
      const source = reply.intent === 'assistant_text'
        ? `${providerName[reply.data.provider as Provider] ?? 'Javo'} · ${reply.data.model}`
        : reply.action_taken ? `Runtime result · ${reply.action_taken}` : 'Information';
      const assistant: Turn = { role: 'assistant', text: reply.response_text, source };
      setHistory(previous => [...previous, assistant].slice(-40));
      if (reply.intent === 'assistant_text') {
        context.current = [...context.current, { role: 'user', text: clean } as Turn, assistant].slice(-12);
      }
      if (reply.requires_confirmation) setPending(clean);
      if (voiceMode && !reply.requires_confirmation && (voiceOutput === 'device' || reply.intent === 'assistant_text')) {
        void playConversationReply(reply.response_text,session);
      }
    } catch (error) {
      if (!mounted.current) return;
      if (!session || !controller.signal.aborted) setInput(current=>current||clean);
      if (!confirmed) setHistory(previous => previous.filter(turn => turn !== userTurn));
      if (controller.signal.aborted) {
        if (!session) setNotice('Request cancelled. Check runtime status for any control changes.');
      }
      else {
        const detail = error instanceof ApiError ? (error.detail as { detail?: unknown })?.detail : null;
        const message = typeof detail === 'string' ? detail : 'Runtime unavailable. Connect to the local runtime and retry.';
        if (session && session===voiceSession.current) stopTalk(message);
        else setNotice(message);
        if (selectedProvider !== 'ollama' && error instanceof ApiError && (error.status === 404 || error.recovery === 'refresh-chat-models') && configured(selectedProvider)) {
          setModelChoice('');
          void refreshModels();
        }
      }
    } finally {
      if (abort.current === controller) {
        abort.current = null;
        if (session) pendingVoiceText.current = '';
        if (mounted.current) setBusy(false);
      }
    }
  };

  const selected = configured(selectedProvider);
  const creativeDraft = input.trim() || context.current.at(-1)?.text || '';
  function openDraft(mode: WorkspaceMode) {
    try {
      putWorkspaceDraft(mode, creativeDraft);
      navigate(mode === 'voice' ? '/voice-studio' : '/studio');
    } catch (error) {
      setNotice(error instanceof Error ? error.message : 'Could not open the draft.');
    }
  }
  return (
    <section className="javo-chat" aria-label="Javo creative workspace">
      <div className="javo-chat-top">
        <div>
          <h1>Javo</h1>
        </div>
        <div className="javo-chat-top-actions">
          <button type="button" onClick={() => {resetConversation(); setInput('');}} disabled={busy || captureActive || sessionActive}><Plus size={16}/> New chat</button>
          <button type="button" disabled={busy || captureActive || sessionActive} aria-expanded={showSetup} onClick={() => {
            if (!showSetup) setSetupMode(selectedProvider === 'openai' ? 'openai' : 'gemini-free');
            setShowSetup(value => !value);
          }}><Settings2 size={16}/> API setup</button>
        </div>
      </div>

      {showSetup && <section className="javo-gemini-setup space-y-3" aria-label="Chat API setup">
        <div className="flex flex-wrap gap-2">
          <Button variant={setupMode === 'openai' ? 'primary' : 'secondary'} onClick={() => setSetupMode('openai')}>OpenAI API</Button>
          <Button variant={setupMode === 'gemini' ? 'primary' : 'secondary'} onClick={() => setSetupMode('gemini')}>Gemini API</Button>
          <Button variant={setupMode === 'gemini-free' ? 'primary' : 'secondary'} onClick={() => setSetupMode('gemini-free')}>Gemini Free Tier</Button>
        </div>
        {setupMode === 'gemini-free' ? <GeminiTestSetup onSaved={() => {
          resetConversation();
          setConsentedVoiceMode(null);
          setProvider('gemini');
          setModelChoice('');
          setShowSetup(false);
          setNotice('Gemini test mode saved. Send a short message to test your key.');
        }}/> : <>
          {setupProvider && <ProviderEditor key={setupMode} provider={setupProvider}
            available={providerStorage.data?.available === true} preferOnSave
            onSaved={async saved => {
              await providers.refetch();
              if (saved.enabled && saved.has_api_key) {
                resetConversation();
                setConsentedVoiceMode(null);
                if (saved.name === 'openai' || saved.name === 'gemini') setProvider(saved.name);
                setModelChoice('');
              }
            }}/>}
          {(providerStorage.isError || providers.isError || providerStorage.data?.available === false) &&
            <p role="alert">Provider setup is unavailable. Check the local runtime and encrypted storage.</p>}
          <CloudActivation />
        </>}
      </section>}

      {history.length === 0 ? <div className="javo-chat-welcome">
        <h2>What are we working on?</h2>
        <div className="javo-chat-prompts">
          {[
            ['Draft a caption', 'Help me draft a short caption. Ask me about the topic and audience first.'],
            ['Plan a video', 'Help me outline a short video. Ask me what it should cover.'],
            ['Review an idea', 'Help me review an idea. Ask for the idea and what I want it to achieve.'],
          ].map(([label, prompt]) => <button key={label} type="button" disabled={busy || captureActive} onClick={() => setInput(prompt)}>{label}</button>)}
        </div>
      </div> : <div className="javo-chat-messages" role="log" aria-label="Companion conversation" aria-live="polite">
        {history.map((turn, index) => <article key={index} className={'javo-chat-turn ' + turn.role}>
          <p className="javo-chat-speaker">{turn.role === 'user' ? 'You' : turn.source ?? 'Javo'}</p>
          <p className="whitespace-pre-wrap break-words">{turn.text}</p>
          {turn.role === 'assistant' && <button type="button" className="javo-chat-read" disabled={busy || captureActive || sessionActive}
            onClick={() => void playConversationReply(turn.text)}><Volume2 size={14}/> Read aloud</button>}
        </article>)}
        <div ref={transcriptEnd}/>
      </div>}

      {audioUrl && <div id="workspace-reply-audio" className="space-y-2">
        <p className="text-sm">{audioSource}</p>
        <audio key={audioUrl} controls autoPlay={autoPlayAudio} src={audioUrl} aria-label="Generated reply audio"
          onEnded={() => {
            if (spokenSession.current && spokenSession.current === voiceSession.current) {
              spokenSession.current = 0;
              setNotice('');
            }
          }} onError={() => {
            if (spokenSession.current && spokenSession.current === voiceSession.current) stopTalk('Playback failed. Start a new voice chat to try again.');
          }}/>
        <a className="text-sm underline" href={audioUrl} download="javo-reply.wav">Download reply WAV</a>
      </div>}

      {notice && <p role="status" className="javo-chat-notice">{notice}</p>}
      {busy && !notice && <p role="status" className="text-sm">Javo is preparing a reply…</p>}
      {pending && <div className="flex gap-2">
        <Button disabled={busy} onClick={() => void send(pending, true, true)}>Confirm resume</Button>
        <Button variant="ghost" onClick={() => setPending(null)}>Dismiss</Button>
      </div>}

      <form className="workspace-composer javo-chat-composer" onSubmit={event => {event.preventDefault(); void send(input);}}>
        <label htmlFor="workspace-prompt" className="sr-only">Workspace prompt</label>
        <textarea id="workspace-prompt" aria-label="Companion message" placeholder="Message Javo…" rows={2}
          value={input} maxLength={8000} disabled={busy || captureActive || sessionActive}
          onChange={event => setInput(event.target.value)}
          onKeyDown={event => {
            if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
              event.preventDefault();
              void send(input);
            }
          }}/>
        <div className="workspace-composer-toolbar javo-chat-tools">
          <label className="workspace-mode-select">
            <span className="sr-only">Companion provider</span>
            <select aria-label="Companion provider" value={selectedProvider} disabled={busy || captureActive || refreshingModels || sessionActive}
              onChange={event => {setProvider(event.target.value as Provider); setModelChoice(''); setModelRefreshError(''); setConsentedVoiceMode(null); resetConversation();}}>
              <option value="gemini">Gemini{geminiTest.data?.enabled ? ' · Free Tier test' : ''}</option>
              <option value="openai">OpenAI</option>
              {(localReady || selectedProvider==='ollama') && <option value="ollama">Local Ollama</option>}
            </select>
          </label>
          {selectedProvider !== 'ollama' && configured(selectedProvider) && <label className="workspace-mode-select">
            <select aria-label="Chat model" value={modelChoice} disabled={busy || captureActive || models.isPending || refreshingModels || sessionActive}
              onChange={event => setModelChoice(event.target.value)}>
              <option value="">{models.isPending || refreshingModels ? 'Loading models…' : (models.data?.recommended ? 'Auto · ' + models.data.recommended : 'Auto · no available model')}</option>
              {(models.data?.models ?? []).map(model => <option key={model.id} value={model.id} disabled={!model.selectable}>
                {model.name}{model.selectable ? '' : ' · unavailable for chat'}
              </option>)}
            </select>
          </label>}
          <label className="workspace-mode-select">
            <span className="sr-only">Companion language</span>
            <select aria-label="Companion language" value={language} disabled={busy || captureActive || sessionActive} onChange={event => setLanguage(event.target.value)}>
              <option value="hinglish">Hinglish</option><option value="hi">हिन्दी</option><option value="en">English</option>
            </select>
          </label>
          <div className="javo-chat-top-actions ml-auto">
            <button type="button" aria-pressed={voiceMode} disabled={busy} onClick={() => {
              if (sessionActive) stopTalk('Voice chat stopped.');
              setVoiceMode(value => !value);
              setPending(null);
              stopAudio();
              if (voiceMode) {setVoiceOutput('device'); setConsentedVoiceMode(null);}
            }}><Mic size={17}/> Voice</button>
            {busy ? <button className="workspace-submit" type="button" aria-label="Cancel" onClick={() => sessionActive ? stopTalk('Voice chat stopped.') : abort.current?.abort()}><Square size={16}/></button>
              : <button className="workspace-submit" type="submit" aria-label="Send" disabled={!input.trim() || captureActive || refreshingModels || sessionActive}><ArrowUp size={20}/></button>}
          </div>
        </div>
      </form>
      {configured(selectedProvider) && (models.isError || refreshingModels || modelRefreshError) && <div className="javo-chat-top-actions">
        <button type="button" disabled={busy || captureActive || refreshingModels} onClick={() => void refreshModels()}>
          {refreshingModels ? 'Refreshing chat models…' : 'Refresh chat models'}
        </button>
        {modelRefreshError && <p role="status">{modelRefreshError}</p>}
      </div>}

      {voiceMode && <div className="javo-chat-voice">
        <section className="javo-chat-notice space-y-2" aria-label="Hands-free voice chat">
          <h2 className="font-semibold">Voice chat</h2>
          {sessionActive ? <>
            <HandsFreeConversation key={activeSession} language={language}
              onSpeechStart={interruptTalk}
              isPlaying={() => {const player = replyPlayer(); return !!player && !player.paused && !player.ended;}}
              onTranscript={text => {if (voiceSession.current === activeSession) void send(text,false,false,activeSession);}}
              onError={message => {if (voiceSession.current === activeSession) stopTalk(message);}} />
            <Button onClick={() => stopTalk('Voice chat stopped.')}>Stop voice chat</Button>
          </> : <>
            <p className="text-sm">Start once and speak naturally. You can interrupt Javo by speaking. Whisper transcribes on this PC. With Gemini, the transcript and reply text go to Google using your saved limits.</p>
            <div className="flex flex-wrap gap-2">
              <Button disabled={busy || captureActive || !!input.trim() || refreshingModels || runtimeControl.data?.emergency_stopped || !voiceCapabilities.data?.speech_to_text || !configured('gemini') || !geminiBillingMode}
                onClick={() => startTalk('gemini')}>Start Gemini voice chat</Button>
              <Button variant="secondary" disabled={busy || captureActive || !!input.trim() || refreshingModels || runtimeControl.data?.emergency_stopped || !voiceCapabilities.data?.speech_to_text || !voiceCapabilities.data?.text_to_speech || !localReady}
                onClick={() => startTalk('ollama')}>Start local voice chat</Button>
            </div>
            {voiceCapabilities.isSuccess && !voiceCapabilities.data.speech_to_text && <p className="text-sm">Set up local Whisper in <Link className="underline" to="/voice-studio">Voice Studio</Link> to talk here.</p>}
            {input.trim() && <p className="text-sm">Send or clear your draft before starting a voice chat.</p>}
          </>}
        </section>
        <fieldset disabled={sessionActive} className="space-y-2">
        <label className="block text-sm">Spoken reply
          <select className="ml-2 rounded border bg-white p-2 dark:bg-slate-900" value={voiceOutput}
            disabled={busy || captureActive} onChange={event => {
              stopAudio(); setVoiceOutput(event.target.value as VoiceOutput); setConsentedVoiceMode(null);
            }}>
            <option value="device">Device voice</option>
            <option value="gemini">Gemini voice</option>
            <option value="kokoro">Local Kokoro voice</option>
          </select>
        </label>
        {voiceOutput === 'kokoro' && <label className="block text-sm">Local voice tone
          <select className="ml-2 rounded border bg-white p-2 capitalize dark:bg-slate-900" value={localTone}
            disabled={busy || captureActive} onChange={event => {stopAudio(); setLocalTone(event.target.value);}}>
            {['neutral','calm','happy','curious','playful','funny','angry','sad','laugh'].map(tone => <option key={tone}>{tone}</option>)}
          </select>
        </label>}
        {voiceOutput === 'gemini' && <div className="space-y-2">
          <label className="block text-sm">Gemini voice tone
            <select className="ml-2 rounded border bg-white p-2 capitalize dark:bg-slate-900" value={voiceTone}
              disabled={busy || captureActive} onChange={event => setVoiceTone(event.target.value)}>
              {['calm', 'warm', 'curious', 'upbeat', 'playful', 'firm'].map(tone => <option key={tone}>{tone}</option>)}
            </select>
          </label>
          <label className="flex gap-2 text-sm">
            <input type="checkbox" checked={geminiVoiceConsent} disabled={busy || captureActive || selectedProvider !== 'gemini' || !configured('gemini') || !geminiTest.isSuccess}
              onChange={event => {stopAudio(); setConsentedVoiceMode(event.target.checked ? geminiBillingMode : null);}}/>
            Send Gemini replies as text to Google for speech using my saved Gemini settings.
          </label>
          <p className="text-xs">{selectedProvider !== 'gemini' || !configured('gemini')
            ? 'Choose Gemini as the chat provider and save your Gemini key first.'
            : geminiTest.data?.enabled ? 'Speech shares your Gemini Free Tier test request limit.'
              : 'Speech uses your Gemini API usage limits and may incur a separate provider charge.'}</p>
        </div>}
        <label className="flex gap-2 text-sm">
          <input type="checkbox" checked={reviewTranscript} disabled={busy || captureActive} onChange={event => setReviewTranscript(event.target.checked)} />
          Review transcript before sending
        </label>
        </fieldset>
        {!sessionActive && <ConversationAudio language={language} busy={busy} onActiveChange={setCaptureActive} reviewTranscript={reviewTranscript}
          onStopPlayback={stopAudio}
          onTranscript={text => {
            if (!reviewTranscript) {void send(text, false, true); return;}
            const combined = input.trim() ? input + '\n' + text : text;
            if (combined.length > 8000) {setNotice('The transcript and draft exceed the message limit. Shorten your draft and try again.'); return;}
            setInput(combined);
            setNotice('Transcript ready to edit and send.');
          }} onError={setNotice}/>}
        <div className="flex flex-wrap gap-1">
          {['Runtime status', 'Pause autopilot', 'Resume autopilot', 'Emergency stop'].map(command =>
            <Button key={command} variant="ghost" disabled={busy || captureActive || sessionActive} onClick={() => void send(command, false, true)}>{command}</Button>)}
        </div>
      </div>}
      <div className="javo-chat-footer">
        <span>{selectedProvider === 'ollama' ? (selected?.model || 'Enable Local Ollama and choose a Qwen model in Settings')
          : selected ? (modelChoice || models.data?.recommended || 'Choose an available chat model') : 'Connect a provider to start'} · {voiceMode ? 'Voice replies on' : 'Text replies'}</span>
        {history.length > 0 && !sessionActive && <button type="button" onClick={stopAudio}>Stop audio</button>}
        {(localStatus.data?.can_prepare || localStatus.data?.can_use_installation) && !localReady && <button type="button" disabled={preparingLocal || busy || captureActive || sessionActive}
          onClick={() => void prepareLocal()}>{preparingLocal?'Starting local Ollama…':localStatus.data?.can_use_installation?'Use installed Local Ollama':'Prepare Local Ollama'}</button>}
        {selectedProvider === 'ollama' && <Link to="/settings">Local model settings</Link>}
        {selectedProvider !== 'ollama' && selected && <button type="button" disabled={busy || captureActive} onClick={() => {
          void refreshModels().catch(() => setNotice('Could not refresh the model list. Check the provider key and network.'));
        }}>Refresh models</button>}
        <Link to="/workflows">Workflows</Link>
        <Link to="/voice-studio">Audio tools</Link>
        {creativeDraft && <details>
          <summary className="cursor-pointer">Use draft in studio</summary>
          <div className="flex flex-wrap gap-2 py-2">
            {(['voice','image','video'] as const).map(mode =>
              <button key={mode} type="button" className="capitalize" disabled={busy || captureActive} onClick={() => openDraft(mode)}>{mode}</button>)}
          </div>
        </details>}
      </div>
    </section>
  );
}
