import type { Metadata } from 'next';
import Link from 'next/link';
import { Cpu, Globe, Mic, ShieldCheck, Smartphone, Volume2 } from 'lucide-react';
import { PageHeader } from '@/components/PageHeader';
import { VoiceModeDemo } from '@/components/VoiceModeDemo';

export const metadata: Metadata = {
  title: 'Voice Studio',
  description:
    'Explore configured Windows speech, transcription and Voice Studio. The website demo uses sample data.',
};

export default function VoicePage() {
  return (
    <div>
      <PageHeader
        badge="Windows audio preview"
        title="Make audio with"
        highlight="Voice Studio"
        subtitle="Write a script, try a configured voice, or transcribe supported audio. Voice availability and language quality depend on the engine you install."
      >
        <Link href="/download" className="btn-primary">
          Windows setup
        </Link>
        <Link href="/docs#voice-mode" className="btn-secondary">
          Voice Setup Docs
        </Link>
      </PageHeader>

      <section className="mx-auto max-w-7xl space-y-12 px-4 py-14 sm:px-6 lg:px-8">
        <VoiceModeDemo />

        <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {[
            {
              icon: Mic,
              title: 'Voice Chat',
              body: 'Try supported speech controls in the Windows preview. Continuous hands-free wake-word behavior is not a release promise.',
            },
            {
              icon: Globe,
              title: 'Bilingual & Hinglish Routing',
              body: 'Try English and supported Hindi voices; mixed-language recognition and pronunciation need checking with your actual script.',
            },
            {
              icon: ShieldCheck,
              title: 'Local engine option',
              body: 'A configured local speech engine can process supported audio locally. Optional providers and chat services have separate data flows.',
            },
            {
              icon: Cpu,
              title: 'Model and hardware fit',
              body: 'Choose compatible voices and transcription models for your CPU, memory and storage.',
            },
            {
              icon: Volume2,
              title: 'Audio export',
              body: 'Use a configured speech engine to render and audition a supported script before exporting.',
            },
            {
              icon: Smartphone,
              title: 'Android is experimental',
              body: 'The first preview focuses on Windows. Android companion workflows are still in development.',
            },
          ].map((card) => (
            <div key={card.title} className="glass-card p-6">
              <card.icon className="h-6 w-6 text-[#C8B184]" />
              <h2 className="mt-3 font-display text-lg font-bold text-slate-900 dark:text-white">
                {card.title}
              </h2>
              <p className="mt-2 text-sm leading-relaxed text-slate-600 dark:text-[#F4F1EA]/80">
                {card.body}
              </p>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
