import {useEffect,useRef,useState} from 'react';
import {Button} from '@javo/design-system';
import {apiMediaRequest} from '../api/client';
import {encodeWave,errorText} from './SpeechStudio';

export function speakReply(text:string,language='hinglish'){
  if(!('speechSynthesis' in window))throw new Error('Speech playback is unavailable on this device. Use Voice Studio for a WAV export.');
  window.speechSynthesis.cancel();
  const speech=new SpeechSynthesisUtterance(text);
  speech.lang=language==='hi'||/[\u0900-\u097f]/.test(text)?'hi-IN':'en-IN';
  const voices=window.speechSynthesis.getVoices();
  speech.voice=voices.find(v=>v.lang.toLowerCase()===speech.lang.toLowerCase())??null;
  window.speechSynthesis.speak(speech);
}

type Recognition = {lang:string;interimResults:boolean;continuous:boolean;start:()=>void;stop:()=>void;abort:()=>void;onresult:((e:{results:{isFinal:boolean;0:{transcript:string}}[]})=>void)|null;onerror:(()=>void)|null;onend:(()=>void)|null};

export function ConversationAudio({onTranscript,busy,onError,language,onActiveChange,onStopPlayback,reviewTranscript,listenRequest=0}:{onActiveChange?:(active:boolean)=>void;language:string;onTranscript:(text:string)=>void;busy:boolean;onError:(text:string)=>void;onStopPlayback:()=>void;reviewTranscript:boolean;listenRequest?:number}){
  const [listening,setListening]=useState(false),[browserConsent,setBrowserConsent]=useState(false),[engine,setEngine]=useState('local');
  const [transcribing,setTranscribing]=useState(false);
  const [requesting,setRequesting]=useState(false);
  const [finishOnPause,setFinishOnPause]=useState(true);
  useEffect(()=>{
    onActiveChange?.(listening || requesting || transcribing);
    return ()=>onActiveChange?.(false);
  },[onActiveChange,listening,requesting,transcribing]);
  const live=useRef(true),sequence=useRef(0),stop=useRef<((discard?:boolean)=>void)|null>(null),abort=useRef<AbortController|null>(null);
  useEffect(()=>{live.current=true;return()=>{live.current=false;sequence.current++;stop.current?.(true);abort.current?.abort();window.speechSynthesis?.cancel();};},[]);
  const lastListenRequest=useRef(0);
  const beginRef=useRef(begin);
  beginRef.current=begin;
  useEffect(()=>{
    if(!listenRequest && lastListenRequest.current){
      lastListenRequest.current=0;
      sequence.current++;
      stop.current?.(true);
      abort.current?.abort();
    }else if(listenRequest && listenRequest!==lastListenRequest.current && !busy && !listening && !requesting && !transcribing){
      lastListenRequest.current=listenRequest;
      void beginRef.current(true);
    }
  },[listenRequest,busy,listening,requesting,transcribing]);
  async function begin(conversational=false){
    if(listening||busy||transcribing||stop.current)return;
    onStopPlayback();
    const attempt=++sequence.current;
    if(engine==='browser' && !conversational){
      if(!browserConsent){onError('Allow browser speech recognition first. Audio may be processed by your browser vendor.');return;}
      const Constructor=(window as unknown as {SpeechRecognition?:new()=>Recognition;webkitSpeechRecognition?:new()=>Recognition}).SpeechRecognition??(window as unknown as {webkitSpeechRecognition?:new()=>Recognition}).webkitSpeechRecognition;
      if(!Constructor){onError('Browser recognition is unavailable. Choose local Whisper, or type your message.');return;}
      const recognition=new Constructor();recognition.lang=language==='en'?'en-IN':'hi-IN';recognition.interimResults=false;recognition.continuous=false;
      let timer=0;
      const finish=()=>{clearTimeout(timer);stop.current=null;if(live.current)setListening(false);};
      recognition.onresult=e=>{const text=Array.from(e.results).filter(r=>r.isFinal).map(r=>r[0].transcript).join(' ');if(live.current&&attempt===sequence.current&&text)onTranscript(text);};
      recognition.onerror=()=>{finish();if(live.current)onError('Speech recognition failed. Check microphone permission or choose local recognition.');};recognition.onend=finish;
      stop.current=(discard=false)=>{if(discard){sequence.current++;recognition.abort();finish();}else recognition.stop();};
      try{recognition.start();setListening(true);timer=window.setTimeout(()=>stop.current?.(true),30000);}catch{finish();onError('Microphone recognition could not start.');}return;
    }
    setRequesting(true);
    stop.current=()=>{sequence.current++;stop.current=null;setRequesting(false);};
    let stream:MediaStream|undefined,context:AudioContext|undefined;
    try{
      stream=await navigator.mediaDevices.getUserMedia({audio:{channelCount:1,echoCancellation:true},video:false});
      if(!live.current||attempt!==sequence.current){stream.getTracks().forEach(t=>t.stop());return;}
      context=new AudioContext({sampleRate:16000});await context.resume();
      if(!live.current||attempt!==sequence.current){stream.getTracks().forEach(t=>t.stop());await context.close();return;}
      const source=context.createMediaStreamSource(stream),processor=context.createScriptProcessor(4096,1,1),mute=context.createGain();mute.gain.value=0;
      source.connect(processor);processor.connect(mute);mute.connect(context.destination);
      const chunks:Float32Array[]=[];let samples=0,finished=false;const rate=context.sampleRate;
      let voicedSamples=0,lastVoice=0;
      const finish=(discard=false)=>{
        if(finished)return;finished=true;clearTimeout(timer);processor.onaudioprocess=null;processor.disconnect();source.disconnect();mute.disconnect();stream?.getTracks().forEach(t=>t.stop());void context?.close();stop.current=null;
        if(!live.current)return;setListening(false);
        if(discard||!samples)return;
        const controller=new AbortController();abort.current=controller;setTranscribing(true);
        const body=new FormData();body.append('file',encodeWave(chunks,rate),'voice-chat.wav');body.append('language',language==='hinglish'?'auto':language);body.append('conversation','true');
        void apiMediaRequest('/api/voice/transcribe',{method:'POST',body,signal:controller.signal}).then(async r=>{
          const result=await r.json() as {text:string};
          if(!live.current || controller.signal.aborted)return;
          if(result.text.trim())onTranscript(result.text.trim());
          else onError('No speech was transcribed. Record a new turn or type your message.');
        }).catch(e=>{if(live.current&&!controller.signal.aborted)onError(errorText(e));}).finally(()=>{abort.current=null;if(live.current)setTranscribing(false);});
      };
      const timer=window.setTimeout(()=>finish(),30000);
      processor.onaudioprocess=e=>{
        const chunk=e.inputBuffer.getChannelData(0).slice(0,rate*30-samples);
        chunks.push(chunk);
        samples+=chunk.length;
        if((conversational || finishOnPause) && chunk.length){
          let energy=0;
          for(const sample of chunk)energy+=sample*sample;
          if(energy/chunk.length>=0.018**2){voicedSamples+=chunk.length;lastVoice=samples;}
          if(voicedSamples>=rate*0.16 && samples-lastVoice>=rate*1.1){finish();return;}
          if(voicedSamples<rate*0.16 && samples>=rate*8){
            finish(true);
            onError('No voice detected. Move closer to the microphone or turn off “Finish when I pause”.');
            return;
          }
        }
        if(samples>=rate*30)finish();
      };
      stop.current=finish;setListening(true);
    }catch{
      stream?.getTracks().forEach(t=>t.stop());
      if(context && context.state!=='closed')void context.close();
      if(live.current && attempt===sequence.current){
        stop.current=null;
        onError('Microphone capture failed. Check permission and use a typed message if unavailable.');
      }
    }finally{
      if(live.current && attempt===sequence.current)setRequesting(false);
    }
  }
  if(listenRequest)return <p role="status" className="text-sm">{requesting?'Waiting for microphone permission…':listening?'Listening. Pause when you finish speaking.':transcribing?'Transcribing locally…':'Microphone off while Javo replies.'}</p>;
  return <section className="space-y-3 rounded-2xl border border-slate-300 p-4 dark:border-white/15" aria-label="Voice conversation controls">
    <p className="text-sm">Record a turn and hear Javo’s reply in this conversation.</p>
    <label className="block text-sm">Recognition engine <select aria-label="Voice chat recognition" className="rounded border bg-white p-2 dark:bg-slate-900" value={engine} disabled={listening||transcribing||requesting} onChange={e=>setEngine(e.target.value)}><option value="local">Local Whisper (if configured)</option><option value="browser">Browser recognition</option></select></label>
    {engine==='local'&&<label className="flex gap-2 text-sm"><input type="checkbox" checked={finishOnPause} disabled={listening||transcribing||requesting} onChange={e=>setFinishOnPause(e.target.checked)}/>Finish when I pause</label>}
    {engine==='browser'&&<label className="flex gap-2 text-sm"><input type="checkbox" disabled={listening||transcribing||requesting} checked={browserConsent} onChange={e=>setBrowserConsent(e.target.checked)}/>Allow browser recognition; microphone audio may be sent to the browser vendor.</label>}
    <div className="flex flex-wrap gap-2"><Button disabled={busy||transcribing||requesting} onClick={()=>listening?stop.current?.():void begin()}>{listening?'Finish speaking':'Start voice chat'}</Button><Button variant="ghost" onClick={()=>{sequence.current++;stop.current?.(true);abort.current?.abort();onStopPlayback();}}>Stop listening and speaking</Button></div>
    <p role="status" className="text-xs text-slate-500">{listening?'Microphone active · up to 30 seconds':transcribing?'Transcribing…':reviewTranscript?'Microphone off. You can edit the transcript before sending.':'Microphone off. Completed transcripts send automatically.'}</p>
  </section>;
}
