'use client';
import { useState } from 'react';
import { ArrowDown, ArrowRight, AudioLines, Check, CirclePlay, Clock3, FileVideo, GitBranch, Layers3, LockKeyhole, RotateCcw, ShieldCheck, Sparkles } from 'lucide-react';
import s from '../app/studio.module.css';

const examples = [
 {name:'Launch a Short', project:'Market day · YouTube Short', file:'market-day.mp4', draft:'A fresh pour, a busy market, and one good reason to get up early. See you Saturday at 9.', target:'YouTube · Private', note:'Video imported · sample only', icon:FileVideo},
 {name:'Make a Hindi voiceover', project:'Studio notes · Hindi voiceover', file:'hindi-intro.txt', draft:'शनिवार की सुबह, बाज़ार की रौनक और एक कप गरम कॉफ़ी। सुबह नौ बजे मिलते हैं।', target:'Local audio export', note:'Script imported · sample only', icon:AudioLines},
] as const;
const nodes = [
 {label:'Import',detail:'Source file',icon:Layers3},
 {label:'Draft',detail:'Model step',icon:Sparkles},
 {label:'Review',detail:'Owner checkpoint',icon:ShieldCheck},
 {label:'Receipt',detail:'Run evidence',icon:Check},
] as const;

export function ProductTour(){
 const [example,setExample]=useState(0),[node,setNode]=useState(2),[outcome,setOutcome]=useState<'waiting'|'approved'|'held'>('waiting');
 const project=examples[example],Media=project.icon;
 function choose(i:number){setExample(i);setNode(2);setOutcome('waiting');}
 function decide(value:'approved'|'held'){setOutcome(value);setNode(3);}
 return <figure className={s.console} aria-label="Interactive Javo workflow simulation">
   <figcaption className={s.topbar}><div className={s.windowDots} aria-hidden="true"><i/><i/><i/></div><span>JAVO / WORKFLOW STUDIO</span><span className={s.sim}><i/> SIMULATION</span></figcaption>
   <div className={s.board}>
     <div className={s.canvas}>
       <div className={s.boardHeader}><div><p className={s.kicker}>EXAMPLE PROJECT</p><h2>{project.project}</h2></div><div className={s.tabs} role="group" aria-label="Choose a sample project">
       {examples.map((e,i)=><button key={e.name} type="button" aria-pressed={example===i} onClick={()=>choose(i)}>{e.name}</button>)}</div></div>
       <ol className={s.flow} aria-label="Workflow steps">
       {nodes.map(({label,detail,icon:Icon},i)=><li key={label}><button type="button" aria-pressed={node===i} onClick={()=>setNode(i)}><span className={s.nodeIcon}><Icon size={17} aria-hidden="true"/></span><b>{label}</b><small>{detail}</small></button>{i<3&&<><ArrowRight className={s.wire} aria-hidden="true" size={16}/><ArrowDown className={s.wireDown} aria-hidden="true" size={16}/></>}</li>)}
       </ol>
       <div className={s.boardFoot}><span><GitBranch size={14} aria-hidden="true"/> Sample workflow · rev 01</span><span><LockKeyhole size={13} aria-hidden="true"/> No external requests</span></div>
     </div>
     <div className={s.inspector} aria-label="Workflow inspector">
       <p className={s.kicker}>STEP 0{node+1} / INSPECTOR</p>
       <div aria-live="polite">
       {node===0&&<><h3>Source file</h3><p className={s.asset}><Media size={17} aria-hidden="true"/> {project.file}</p><p>{project.note}. A real run reads only the asset selected for review.</p></>}
       {node===1&&<><h3>Draft output</h3><blockquote>{project.draft}</blockquote><p>This example is prewritten; it does not call an AI provider.</p></>}
       {node===2&&<><h3>Owner review</h3><dl><div><dt>Destination</dt><dd>{project.target}</dd></div><div><dt>Mode</dt><dd>Simulation only</dd></div></dl><blockquote>{project.draft}</blockquote></>}
       {node===3&&<><h3>Run receipt</h3><dl><div><dt>Decision</dt><dd>{outcome==='approved'?'Approved in simulation':outcome==='held'?'Held for edits':'Awaiting review'}</dd></div><div><dt>Remote action</dt><dd>None</dd></div></dl><p>{outcome==='waiting'?'Choose Approve in the Review step to complete this example.':'This receipt exists only in this browser session.'}</p></>}
       </div>
       {node===2&&outcome==='waiting'&&<div className={s.reviewButtons}><button type="button" onClick={()=>decide('approved')}><CirclePlay size={15} aria-hidden="true"/> Approve simulation</button><button type="button" onClick={()=>decide('held')}>Hold</button></div>}
       {node===2&&outcome!=='waiting'&&<button className={s.reset} type="button" onClick={()=>setNode(3)}><Clock3 size={14} aria-hidden="true"/> View sample receipt</button>}
       {node===3&&<button className={s.reset} type="button" onClick={()=>choose(example)}><RotateCcw size={14} aria-hidden="true"/> Reset example</button>}
     </div>
   </div>
 </figure>;
}
