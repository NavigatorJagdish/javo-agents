import type {Metadata} from 'next';
import Link from 'next/link';
import styles from '../home.module.css';
export const metadata:Metadata={title:'How it works',description:'Build, review and verify a Javo workflow on Windows.'};
const steps=[
 {name:'Start with a local draft', text:'Import a media file or draft in the workspace. A separately configured local or cloud provider can help you draft text.', href:'/workspace'},
 {name:'Set an approval checkpoint',text:'Connect workflow steps and inspect the exact draft, destination and visibility before approving an external action.',href:'/workflows'},
 {name:'Read the result',text:'Use simulation to exercise a flow without publishing. Real publishing requires an official grant, explicit approval and a supported destination. Check the saved receipt before retrying.',href:'/integrations'},
] as const;
export default function HowItWorks(){return <div className={styles.page}><div className={styles.container+' '+styles.featurePage}><p className={styles.eyebrow}>WORKFLOW GUIDE</p><h1>From idea to receipt.</h1><p className={styles.lede}>Javo separates preparing the work from approving what happens next.</p><div className={styles.grid}>{steps.map((s,i)=><article key={s.name} className={styles.featureCard}><span className={styles.status}>STEP 0{i+1}</span><h2 className="mt-4 text-xl font-bold">{s.name}</h2><p>{s.text}</p><Link href={s.href}>Explore this step →</Link></article>)}</div></div></div>;}
