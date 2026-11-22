import Link from 'next/link';
import {ArrowUpRight, GitBranch, Mic2, ShieldCheck, Wand2} from 'lucide-react';
import {WorkspacePreview} from '@/components/WorkspacePreview';

const features=[
  {title:'From a thought to a draft', detail:'Start a conversation, prepare speech, or sketch an image or video prompt. Keep the draft editable before you run anything.', icon:Wand2, href:'/workspace'},
  {title:'A voice with a little character', detail:'Installed local speech models, transcript review and nine tone effects. Tone effects are not custom voice training or natural emotional synthesis.', icon:Mic2, href:'/voice'},
  {title:'Your steps, in your hands', detail:'Build supported local workflows with conditions, delays and durable approval steps. See the actual run status and review saved outputs.', icon:GitBranch, href:'/workflows'},
  {title:'A workspace you can inspect', detail:'Local runtime controls, resource status, pause and emergency stop. Optional external services require their own configuration.', icon:ShieldCheck, href:'/security'},
];

export default function HomePage(){return <>
  <div className="mx-auto max-w-6xl px-5"><WorkspacePreview/></div>
  <section className="mx-auto max-w-6xl px-5 py-20" aria-labelledby="possibilities">
    <p className="text-xs uppercase tracking-[.2em] text-slate-500">A quieter place to create</p>
    <h2 id="possibilities" className="mt-4 max-w-xl text-3xl font-medium tracking-tight sm:text-4xl">One workspace.<br/><span className="text-slate-500">More ways to begin.</span></h2>
    <div className="mt-10 grid gap-4 sm:grid-cols-2">{features.map(({title,detail,icon:Icon,href})=><Link key={title} href={href} className="group rounded-2xl border border-slate-200 p-7 transition-colors hover:border-[#B69B66]/60 focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#B69B66] dark:border-[#232325]">
      <div className="flex items-center justify-between"><Icon size={20} className="text-[#816934] dark:text-[#C8B184]"/><ArrowUpRight size={16} className="text-slate-500"/></div>
      <h3 className="mt-7 text-lg font-medium">{title}</h3><p className="mt-3 text-sm leading-7 text-slate-600 dark:text-[#9a968e]">{detail}</p>
    </Link>)}</div>
  </section>
  <section className="mx-auto mb-20 max-w-6xl px-5"><div className="flex flex-col justify-between gap-8 rounded-3xl border border-slate-200 p-8 dark:border-[#232325] sm:flex-row sm:items-center">
    <div><p className="text-xs uppercase tracking-widest text-[#816934] dark:text-[#C8B184]">Built for your local setup</p><h2 className="mt-3 text-2xl font-medium">Start small. Create at your pace.</h2><p className="mt-3 max-w-lg text-sm leading-7 text-slate-600 dark:text-[#9a968e]">Development preview for Windows. Image and video models are optional external integrations; live social publishing and Android delivery remain in development.</p></div>
    <Link href="/download" className="shrink-0 self-start rounded-full bg-[#171719] px-6 py-3 text-sm text-[#F4F1EA] dark:bg-[#F4F1EA] dark:text-[#171719]">Explore Javo <ArrowUpRight size={14} className="ml-2 inline"/></Link>
  </div></section>
</>;}
