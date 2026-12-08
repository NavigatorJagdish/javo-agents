import Link from 'next/link';
import { ArrowDownRight, ArrowRight, CirclePlay, Clapperboard, FileAudio2, Fingerprint, GitBranch, Laptop, MoveUpRight, Network, ShieldCheck } from 'lucide-react';
import { ProductTour } from '@/components/ProductTour';
import styles from './studio.module.css';

const chapters=[
 {label:'01 / CREATOR', title:'Make a Short without losing track of the draft.', body:'Import a clip, draft the title and description, check the channel and visibility, then review the exact version. Before retrying, look for the first attempt’s receipt.', href:'/features/#publish', icon:Clapperboard},
 {label:'02 / AUDIO', title:'Turn a script into a voiceover.', body:'Start with a script or transcript, select a configured voice engine and adjust delivery. Listen to or export the result locally before using it in a project.', href:'/features/#create', icon:FileAudio2},
 {label:'03 / AUTOMATION', title:'Give repeatable work a checkpoint.', body:'Connect triggers, branches and model steps. Insert an approval where a decision matters, and see what a run did from its saved history.', href:'/features/#automate', icon:Network},
] as const;

export default function HomePage(){
 return <div className={styles.site}>
  <section className={styles.hero}>
    <div className={styles.wrap}>
      <div className={styles.heroMeta}><span><span className={styles.beacon}/> JAVO AGENTS / WINDOWS PREVIEW</span><span>LOCAL CREATIVE TOOLS&nbsp; / &nbsp;01</span></div>
      <div className={styles.headlineGrid}><h1>Make it.<br/> <em>Review it.</em><br/>Then let it run<span>.</span></h1>
       <div className={styles.heroSide}><div className={styles.orbit} aria-hidden="true"><i/><i/><i/><b>J</b><span/></div>
        <p>Javo brings drafts, voice, media and automation into one Windows workspace. You choose the tools, review the output, and approve external actions yourself.</p>
        <div className={styles.actions}><a href="#studio" className={styles.primary}><CirclePlay size={18} aria-hidden="true"/> Try the interactive demo</a><Link href="/features" className={styles.secondary}>Explore all features <MoveUpRight size={15} aria-hidden="true"/></Link></div>
       </div>
      </div>
    </div>
  </section>
  <section id="studio" className={styles.stage} aria-label="Try a workflow">
    <div className={styles.wrap}><div className={styles.stageMeta}><p className={styles.kicker}>THE STUDIO / LIVE BROWSER DEMO</p><p>Choose a project. Inspect a step. Try a decision.</p></div><ProductTour/></div>
  </section>
  <div className={styles.proof}><div className={styles.wrap}><span><Laptop size={18} aria-hidden="true"/> Windows-first</span><span><ShieldCheck size={18} aria-hidden="true"/> Owner review</span><span><Fingerprint size={18} aria-hidden="true"/> Local workspace data</span><span><GitBranch size={18} aria-hidden="true"/> Open source · MIT</span></div></div>
  <section className={styles.wrap+' '+styles.chapterSection} aria-labelledby="chapters"><p className={styles.kicker}>FIELD GUIDE / WHAT YOU CAN MAKE</p><h2 id="chapters">From a brief to a result you can check.</h2>
   <div className={styles.chapters}>{chapters.map(({label,title,body,href,icon:Icon})=><article key={label}><div><span className={styles.kicker}>{label}</span><Icon size={26} aria-hidden="true"/></div><h3>{title}</h3><p>{body}</p><Link href={href}>See how it works <ArrowRight size={15} aria-hidden="true"/></Link></article>)}</div>
  </section>
  <section className={styles.boundary}><div className={styles.wrap}><div><p className={styles.kicker}>THE RELEASE LINE</p><h2>What’s ready, and what isn’t.</h2></div><ul><li><b>Windows preview</b><span>Installer, first run and guided YouTube setup tested. Not a signed public release.</span></li><li><b>Bring your own setup</b><span>Models, speech engines and official accounts require configuration. Live YouTube upload has not been verified.</span></li><li><b>Still experimental</b><span>Android pairing and cloud deployment remain separate from the first Windows release.</span></li></ul></div></section>
  <section className={styles.wrap+' '+styles.ending}><div><p className={styles.kicker}>NEXT / START HERE</p><h2>See the whole product.</h2></div><div className={styles.actions}><Link href="/features" className={styles.primary}>Read the feature guide <ArrowDownRight size={18} aria-hidden="true"/></Link><Link href="/download" className={styles.secondary}>Windows setup</Link></div></section>
 </div>;
}
