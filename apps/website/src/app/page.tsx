import Link from 'next/link';
import { AudioLines, Check, CircleDot, GitBranch, LockKeyhole, MessageSquare, Monitor, Play } from 'lucide-react';
import { JavoLogo } from '@/components/JavoLogo';
import styles from './home.module.css';

const capabilities = [
  {title: 'Write in conversation', description: 'Brainstorm a campaign, refine a caption, or talk through an idea using a compatible OpenAI or Gemini model.', icon: MessageSquare, href: '/workspace', link: 'Try a draft'},
  {title: 'Give the draft a voice', description: 'Hear a chat reply, or open Voice Studio to make an audio file with an installed voice and adjustable effects.', icon: AudioLines, href: '/voice', link: 'Explore voice'},
  {title: 'Review before it runs', description: 'Connect steps into a workflow, add an approval, and check the saved result when the run ends.', icon: GitBranch, href: '/workflows', link: 'Explore workflows'},
];

function StudioExample() {
  return (
    <figure className={styles.stage} aria-label="Example of a Javo conversation and workflow review">
      <div className={styles.window}>
        <div className={styles.windowBar}>
          <span className={styles.windowBrand}><JavoLogo size={24} animated={false} /> Javo Studio</span>
          <span>Example workspace</span>
        </div>
        <div className={styles.windowBody}>
          <div className={styles.chatExample}>
            <span className={styles.chatLabel}><MessageSquare size={14} aria-hidden="true" /> Conversation</span>
            <p className={styles.userMessage}>Write a caption for our Saturday coffee pop-up.</p>
            <div className={styles.reply}>
              <span>Javo</span>
              <p>Saturday starts with good coffee. Find us at the market from 9 am for a fresh pour and a hello.</p>
            </div>
          </div>
          <div className={styles.workflowExample}>
            <div className={styles.workflowTitle}><GitBranch size={16} aria-hidden="true" /> Weekend campaign</div>
            <ol className={styles.steps}>
              <li><Check size={14} aria-hidden="true" /> Caption drafted</li>
              <li className={styles.stepWaiting}><CircleDot size={14} aria-hidden="true" /> Owner review</li>
              <li><LockKeyhole size={14} aria-hidden="true" /> Schedule after approval</li>
            </ol>
          </div>
        </div>
      </div>
    </figure>
  );
}

export default function HomePage() {
  return (
    <div className={styles.home}>
      <section className={styles.hero} aria-labelledby="hero-title">
        <div className={styles.intro}>
          <p className={styles.platform}><Monitor size={15} aria-hidden="true" /> Windows development preview</p>
          <h1 id="hero-title">A local studio for <em>creative work.</em></h1>
          <p className={styles.lede}>Talk through an idea, turn it into a draft or voiceover, and review each workflow before it runs.</p>
          <div className={styles.actions}>
            <Link href="/workspace" className={styles.primary}><Play size={15} aria-hidden="true" /> Try the workspace</Link>
            <Link href="/download" className={styles.secondary}>Windows setup</Link>
          </div>
        </div>
        <StudioExample />
      </section>

      <section className={styles.capabilities} aria-labelledby="tools-title">
        <h2 id="tools-title">From first draft to final review</h2>
        <div className={styles.cards}>
          {capabilities.map(({title, description, icon: Icon, href, link}) => (
            <article key={title}>
              <Icon size={23} aria-hidden="true" />
              <h3>{title}</h3>
              <p>{description}</p>
              <Link href={href}>{link}</Link>
            </article>
          ))}
        </div>
      </section>

      <section className={styles.local} aria-labelledby="local-title">
        <div>
          <h2 id="local-title">Choose what runs on your PC.</h2>
          <p>Javo stores workspace data on your machine. Cloud chat uses the provider you configure. Local voice, transcription and optional models follow your setup.</p>
        </div>
        <Link href="/security" className={styles.secondary}>Explore privacy controls</Link>
      </section>
    </div>
  );
}
