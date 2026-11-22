import {useEffect,useState} from 'react';

export type WorkspaceMode = 'chat' | 'voice' | 'image' | 'video';
export interface WorkspaceDraft {mode: WorkspaceMode; text: string}

// A one-shot, tab-memory handoff. Prompts never enter URLs or localStorage.
let pending: (WorkspaceDraft & {created: number}) | null = null;
export function putWorkspaceDraft(mode: WorkspaceMode, text: string) {
  const clean=text.trim(),limit=mode==='voice'?800:mode==='chat'?8000:2000;
  if(!clean||clean.length>limit)throw new RangeError('Draft exceeds this studio’s text limit');
  pending={mode,text:clean,created:Date.now()};
}
export function useWorkspaceDraft(modes: WorkspaceMode[]): WorkspaceDraft | null {
  const [draft]=useState(()=>pending&&modes.includes(pending.mode)&&Date.now()-pending.created<300000?pending:null);
  useEffect(()=>{if(draft&&pending===draft)pending=null;},[draft]);
  return draft;
}
