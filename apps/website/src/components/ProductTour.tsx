'use client';
import { useState } from 'react';
import styles from '../app/home.module.css';

const modes = [
  {name:'Conversation', step:'01 / DRAFT', title:'Write in context', lead:'“Draft a caption for our Saturday coffee pop-up.”', rows:['Brand voice · Friendly and direct','Draft · Saturday starts with good coffee.','Next · Send to review']},
  {name:'Workflow', step:'02 / REVIEW', title:'Add a human checkpoint', lead:'Weekend campaign → Draft → Owner review', rows:['Draft generated','Waiting for owner review','Publication not started']},
  {name:'Receipt', step:'03 / VERIFY', title:'Know what actually ran', lead:'The saved receipt is separate from the draft.', rows:['Mode · Simulation only','Outcome · Review completed','Remote post · None']},
] as const;

export function ProductTour() {
  const [index,setIndex]=useState(0);
  const mode=modes[index];
  return <figure className={styles.tour} aria-label="Illustrative Javo studio tour">
    <figcaption className={styles.tourBar}><span><i/> Javo Studio</span><span>INTERACTIVE EXAMPLE</span></figcaption>
    <div className={styles.modeButtons} role="group" aria-label="Choose an example">
      {modes.map((m,i)=><button key={m.name} type="button" aria-pressed={index===i} onClick={()=>setIndex(i)}>{m.name}</button>)}
    </div>
    <div className={styles.scene} aria-live="polite">
      <span className={styles.eyebrow}>{mode.step}</span>
      <h2>{mode.title}</h2><p>{mode.lead}</p>
      <ol>{mode.rows.map((r,i)=><li key={r}><span aria-hidden="true">{String(i+1).padStart(2,'0')}</span>{r}</li>)}</ol>
    </div>
    <div className={styles.tourNote}>Sample data · Nothing is connected or published</div>
  </figure>;
}
