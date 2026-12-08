import type { Metadata } from 'next';
import Link from 'next/link';
import { ArrowUpRight } from 'lucide-react';
import { productGroups } from '@/data/product';
import styles from '../home.module.css';

export const metadata: Metadata={title:'Features',description:'Explore Javo Agents’ Windows preview, reviewed workflows, optional integrations and experimental features.'};

export default function FeaturesPage(){
 return <div className={styles.page}>
  <div className={styles.container+' '+styles.featurePage}>
   <p className={styles.eyebrow}>PRODUCT CAPABILITIES</p>
   <h1>What Javo can do.</h1>
   <p className={styles.lede}>Explore the Windows development preview. “Setup required” means you bring a supported provider, local engine or account. Experimental features aren’t part of the first release.</p>
   {productGroups.map(g=><section key={g.title} className={styles.featureGroup} aria-label={g.title}>
    <header><h2>{g.title}</h2><p className={styles.muted}>{g.intro}</p></header>
    <div className={styles.grid}>{g.features.map(f=><article key={f.name} className={styles.featureCard}>
     <span className={styles.status}>{f.status}</span><h3>{f.name}</h3><p>{f.text}</p>
     <Link href={f.href}>Explore {f.name.toLowerCase()} <ArrowUpRight size={15} aria-hidden="true"/></Link>
    </article>)}</div>
   </section>)}
  </div>
 </div>;
}
