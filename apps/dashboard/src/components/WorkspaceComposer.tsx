import {useState} from 'react';
import {useNavigate} from 'react-router-dom';
import {ArrowUp, MessageCircle, Mic2, Image, Video, ChevronDown, Sparkles, GitBranch, ArrowUpRight} from 'lucide-react';
import {putWorkspaceDraft, type WorkspaceMode} from './workspaceDraft';

const modes=[{id:'chat',label:'Chat',icon:MessageCircle},{id:'voice',label:'Voice',icon:Mic2},{id:'image',label:'Image',icon:Image},{id:'video',label:'Video',icon:Video}] as const;
export function WorkspaceComposer(){
  const navigate=useNavigate();
  const [mode,setMode]=useState<WorkspaceMode>('chat');
  const [text,setText]=useState('');
  const limit=mode==='voice'?800:mode==='chat'?8000:2000;
  function openDraft(){
    if(!text.trim()||text.length>limit)return;
    putWorkspaceDraft(mode,text);
    navigate(mode==='image'||mode==='video'?'/studio':mode==='voice'?'/voice-studio':'/chat');
  }
  return <section className="workspace-hero" aria-label="Javo creative workspace">
    <div className="workspace-ambient" aria-hidden="true"/>
    <div className="workspace-hero-inner">
      <p className="workspace-eyebrow"><span/> Your ideas. Your workspace.</p>
      <p className="workspace-wordmark" aria-label="Javo Agents">javo<span>agents</span></p>
      <h1 className="sr-only">Javo creative workspace</h1>
      <form className="workspace-composer" onSubmit={e=>{e.preventDefault();openDraft();}}>
        <label htmlFor="workspace-prompt" className="sr-only">Workspace prompt</label>
        <textarea id="workspace-prompt" placeholder="What are we creating today?" rows={2} value={text} maxLength={8000}
          onChange={e=>setText(e.target.value)} onKeyDown={e=>{if(e.key==='Enter'&&!e.shiftKey&&!e.nativeEvent.isComposing){e.preventDefault();openDraft();}}}/>
        <div className="workspace-composer-toolbar">
          <span className="workspace-composer-hint"><Sparkles size={13}/> Draft first. Run after review.</span>
          <div className="workspace-composer-actions">
            <label className="workspace-mode-select"><span className="sr-only">Creation mode</span>
              <select aria-label="Creation mode" value={mode} onChange={e=>setMode(e.target.value as WorkspaceMode)}>{modes.map(m=><option key={m.id} value={m.id}>{m.label}</option>)}</select><ChevronDown size={12} aria-hidden="true"/>
            </label>
            <button className="workspace-submit" type="submit" aria-label="Open draft in studio" disabled={!text.trim()||text.length>limit}><ArrowUp size={18}/></button>
          </div>
        </div>
      </form>
      {text.length>limit&&<p role="alert" className="workspace-inline-note">This mode accepts up to {limit} characters. Shorten this draft before continuing.</p>}
      <div className="workspace-mode-chips" aria-label="Creative tools">{modes.map(({id,label,icon:Icon})=><button key={id} type="button" aria-pressed={mode===id} onClick={()=>setMode(id)}><Icon size={14}/>{label}</button>)}</div>
      <p className="workspace-disclosure">Opens an editable draft. Nothing is generated or published automatically.</p>
    </div>
    <div className="workspace-shortcuts">
      <button onClick={()=>navigate('/workflows')}><GitBranch size={17}/><span>Build a workflow<small>Connect steps. Review every run.</small></span><ArrowUpRight size={15}/></button>
      <button onClick={()=>navigate('/voice-chat')}><Mic2 size={17}/><span>Find your voice<small>Local speech, tones and transcript review.</small></span><ArrowUpRight size={15}/></button>
    </div>
  </section>;
}
