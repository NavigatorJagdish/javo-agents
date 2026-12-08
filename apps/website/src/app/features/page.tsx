import type {Metadata} from 'next';
import Link from 'next/link';
import {ArrowRight, CornerDownRight, Plus} from 'lucide-react';
import {productGroups} from '@/data/product';
import s from '../studio.module.css';

export const metadata:Metadata={title:'Feature guide',description:'What Javo Agents does, practical examples, what you need to run each feature, and what is still experimental.'};
export default function Features(){
 return <div className={s.site}>
   <section className={s.guideHero}><div className={s.wrap}><p className={s.kicker}>PRODUCT GUIDE / WINDOWS PREVIEW</p><h1>The features,<br/><em>in real terms.</em></h1><p>See what each tool does, an example to try, and the setup or limits to know first.</p><nav aria-label="Feature categories" className={s.jump}>{productGroups.map(g=><a key={g.id} href={'#'+g.id}>{g.label} <CornerDownRight size={15} aria-hidden="true"/></a>)}</nav></div></section>
   <div className={s.wrap+' '+s.guide}>
     <div className={s.legend}><b>Status key</b><span>Preview · available in development</span><span>Setup required · bring a provider, account or engine</span><span>Experimental · not ready for production</span></div>
     {productGroups.map((g,i)=><section className={s.guideGroup} key={g.id} id={g.id}><header><p className={s.kicker}>0{i+1} / FEATURE GROUP</p><h2>{g.label}</h2><p>{g.subtitle}</p></header><div className={s.guideCards}>
       {g.features.map(f=><article className={s.guideCard} key={f.name}><div className={s.cardTop}><h3>{f.name}</h3><span data-status={f.status}>{f.status}</span></div><p>{f.does}</p><details><summary>See an example and setup <Plus size={16} aria-hidden="true"/></summary><dl><div><dt>Example</dt><dd>{f.example}</dd></div><div><dt>Before you start</dt><dd>{f.setup}</dd></div></dl><Link href={f.href}>Open related guide <ArrowRight size={15} aria-hidden="true"/></Link></details></article>)}</div></section>)}
   </div>
 </div>;
}
