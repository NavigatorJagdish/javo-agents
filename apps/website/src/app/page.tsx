import Link from 'next/link';
import { ArrowUpRight, AudioLines, CircleDot, GitBranch, Layers3, LockKeyhole, Monitor, Workflow } from 'lucide-react';
import { ProductTour } from '@/components/ProductTour';
import { productGroups } from '@/data/product';
import styles from './home.module.css';

const icons=[AudioLines,Workflow,Layers3];

export default function HomePage() {
  return <div className={styles.page}>
    <section className={styles.hero} aria-labelledby="hero-title">
      <div className={styles.container+' '+styles.heroGrid}>
        <div className={styles.intro}>
          <p className={styles.platform}><CircleDot size={14} aria-hidden="true"/> WINDOWS DEVELOPMENT PREVIEW</p>
          <h1 id="hero-title">Build the workflow.<br/><em>Keep the final say.</em></h1>
          <p className={styles.lede}>Javo Agents is a Windows-first creative workspace. Draft with AI, work with voice and media, and review what leaves your machine before it runs.</p>
          <div className={styles.actions}>
            <Link className={styles.primary} href="/features">Explore capabilities <ArrowUpRight size={17} aria-hidden="true"/></Link>
            <Link className={styles.secondary} href="/download">Windows setup</Link>
          </div>
        </div>
        <ProductTour/>
      </div>
    </section>
    <section className={styles.container+' '+styles.trust} aria-label="Product principles">
      <span><Monitor size={20} aria-hidden="true"/> Windows-first</span>
      <span><GitBranch size={20} aria-hidden="true"/> Reviewed workflows</span>
      <span><LockKeyhole size={20} aria-hidden="true"/> Local workspace data</span>
    </section>
    <section className={styles.container+' '+styles.catalog} aria-labelledby="catalog-title">
      <span className={styles.eyebrow}>FEATURE DIRECTORY</span>
      <h2 id="catalog-title">One workspace. Three ways to work.</h2>
      <p className={styles.muted}>See what the preview supports, what needs extra setup and what’s still experimental.</p>
      <div className={styles.grid}>{productGroups.map((group,i)=>{
        const Icon=icons[i];
        return <article className={styles.group} key={group.title}>
          <div className={styles.groupHead}><Icon size={23} aria-hidden="true"/><span>0{i+1}</span></div>
          <h3>{group.title}</h3><p>{group.intro}</p>
          <ul>{group.features.map(f=><li key={f.name}><Link href={f.href}>{f.name} <ArrowUpRight size={13} aria-hidden="true"/></Link><span className={styles.status}>{f.status}</span></li>)}</ul>
        </article>;
      })}</div>
    </section>
    <section className={styles.container+' '+styles.close} aria-labelledby="start-title">
      <div><span className={styles.eyebrow}>GET STARTED</span><h2 id="start-title">Start with a local draft.</h2><p>No account is connected in the website demo. Use the setup guide to run Javo on Windows.</p></div>
      <div className={styles.actions}><Link className={styles.primary} href="/workspace">Try the web demo <ArrowUpRight size={16} aria-hidden="true"/></Link><Link className={styles.secondary} href="/docs">Read docs</Link></div>
    </section>
  </div>;
}
