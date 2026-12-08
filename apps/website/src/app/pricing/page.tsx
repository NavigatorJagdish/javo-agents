import type {Metadata} from 'next';
import Link from 'next/link';
import styles from '../home.module.css';
export const metadata:Metadata={title:'Pricing and availability',description:'MIT source, development builds and optional provider costs for Javo Agents.'};
export default function Pricing(){return <div className={styles.page}><div className={styles.container+' '+styles.featurePage}><p className={styles.eyebrow}>PRICING AND AVAILABILITY</p><h1>Know what you’re running.</h1><p className={styles.lede}>Javo Agents is an MIT-licensed development project. There is no paid Javo subscription on this site and no signed public Windows release yet.</p><div className={styles.grid}>
<article className={styles.featureCard}><span className={styles.status}>LOCAL</span><h2 className="mt-4 text-xl font-bold">Your own machine</h2><p>Read the setup guide for the tools, disk space and hardware needed to run the Windows workspace and optional models.</p><Link href="/download">Windows setup →</Link></article>
<article className={styles.featureCard}><span className={styles.status}>OPTIONAL</span><h2 className="mt-4 text-xl font-bold">Your own providers</h2><p>Cloud models, external hosting and third-party services may have their own quotas and charges. Javo does not configure them automatically.</p><Link href="/integrations">Integration requirements →</Link></article>
<article className={styles.featureCard}><span className={styles.status}>IN DEVELOPMENT</span><h2 className="mt-4 text-xl font-bold">Release status</h2><p>Windows is first. Android pairing and cloud deployment are experimental; this page does not offer production accounts or service commitments.</p><Link href="/roadmap">Roadmap →</Link></article>
</div></div></div>;}
