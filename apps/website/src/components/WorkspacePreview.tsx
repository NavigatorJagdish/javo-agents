'use client';

import {useState} from 'react';
import Link from 'next/link';
import {ArrowUp, ArrowUpRight, ChevronDown, GitBranch, Image, MessageCircle, Mic2, Sparkles, Video} from 'lucide-react';

const modes = [
  {id:'chat', label:'Chat', icon:MessageCircle, detail:'Continue in Javo companion after connecting a local model.'},
  {id:'voice', label:'Voice', icon:Mic2, detail:'Review text, then choose an installed local voice and tone effect in Voice Studio.'},
  {id:'image', label:'Image', icon:Image, detail:'Image rendering requires a separately configured provider and compatible model. Review its license and hardware needs first.'},
  {id:'video', label:'Video', icon:Video, detail:'Video rendering requires a separately configured provider and compatible model. Availability depends on your setup.'},
] as const;
type Mode = typeof modes[number]['id'];

export function WorkspacePreview() {
  const [mode,setMode]=useState<Mode>('chat');
  const [text,setText]=useState('');
  const [draft,setDraft]=useState<{mode:Mode;text:string}|null>(null);
  const limit=mode==='voice'?800:2000;
  function review(){if(text.trim()&&text.length<=limit)setDraft({mode,text:text.trim()});}
  return <section className="workspace-hero" aria-label="Javo workspace preview">
    <div className="workspace-ambient" aria-hidden="true"/>
    <div className="workspace-hero-inner">
      <p className="workspace-eyebrow"><span/> A little idea. A new beginning.</p>
      <p className="workspace-wordmark" aria-label="Javo Agents">javo<span>agents</span></p>
      <h1 className="sr-only">Your creative workspace, with Javo Agents</h1>
      <form className="workspace-composer" onSubmit={event=>{event.preventDefault();review();}}>
        <label htmlFor="preview-prompt" className="sr-only">Workspace prompt</label>
        <textarea id="preview-prompt" placeholder="What are we creating today?" rows={2} maxLength={2000} value={text} onChange={e=>setText(e.target.value)} onKeyDown={e=>{if(e.key==='Enter'&&!e.shiftKey&&!e.nativeEvent.isComposing){e.preventDefault();review();}}}/>
        <div className="workspace-composer-toolbar">
          <span className="workspace-composer-hint"><Sparkles size={13}/> Your space to start something.</span>
          <div className="workspace-composer-actions">
            <label className="workspace-mode-select"><span className="sr-only">Creation mode</span><select aria-label="Creation mode" value={mode} onChange={e=>setMode(e.target.value as Mode)}>{modes.map(item=><option key={item.id} value={item.id}>{item.label}</option>)}</select><ChevronDown size={12} aria-hidden="true"/></label>
            <button type="submit" className="workspace-submit" aria-label="Preview draft" disabled={!text.trim()||text.length>limit}><ArrowUp size={18}/></button>
          </div>
        </div>
      </form>
      {text.length>limit&&<p role="alert" className="workspace-inline-note">Voice drafts accept up to {limit} characters. Shorten this text to continue.</p>}
      <div className="workspace-mode-chips" aria-label="Creative tools">{modes.map(({id,label,icon:Icon})=><button type="button" key={id} aria-pressed={mode===id} onClick={()=>setMode(id)}><Icon size={14}/>{label}</button>)}</div>
      <p className="workspace-disclosure">Website preview · Your text stays in this tab. No AI request is sent.</p>
      {draft&&<div className="workspace-review" role="region" aria-label="Draft preview" aria-live="polite">
        <h2>{modes.find(item=>item.id===draft.mode)?.label} draft preview</h2>
        <blockquote>{draft.text}</blockquote>
        <p>{modes.find(item=>item.id===draft.mode)?.detail} This preview does not transfer your text to the app.</p>
        <Link href="/download">Explore local setup <ArrowUpRight size={14}/></Link>
        <button type="button" className="ml-4 text-xs underline" onClick={()=>setDraft(null)}>Clear preview</button>
      </div>}
    </div>
    <div className="workspace-shortcuts">
      <Link href="/workflows"><GitBranch size={17}/><span>Make room for a workflow<small>Connect ideas to reviewed local steps.</small></span><ArrowUpRight size={15}/></Link>
      <Link href="/voice"><Mic2 size={17}/><span>Give your words a voice<small>Explore local speech and playful tone effects.</small></span><ArrowUpRight size={15}/></Link>
    </div>
  </section>;
}
