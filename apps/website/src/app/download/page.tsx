import type { Metadata } from 'next';
import Link from 'next/link';
import { Github, Monitor, Smartphone, Terminal } from 'lucide-react';
import { PageHeader } from '@/components/PageHeader';
import { DEVELOPMENT_INSTALL } from '@/data/site';

export const metadata: Metadata = {
  title: 'Download',
  description: 'Build and run Javo Agents on Windows, or build the Android USB test app.',
};

export default function DownloadPage() {
  return (
    <div>
      <PageHeader
        badge="Development preview"
        title="Install"
        highlight="Javo Agents"
        subtitle="Build the Windows development preview from source or try the workspace in your browser."
      />

      <section className="mx-auto max-w-7xl space-y-8 px-4 py-12 sm:px-6 lg:px-8">
        <div className="grid gap-6 lg:grid-cols-2">
          <section id="windows" className="glass-card scroll-mt-24 space-y-4 p-6 sm:p-8">
            <h2 className="flex items-center gap-3 font-display text-2xl font-bold">
              <Monitor aria-hidden="true" className="h-6 w-6 text-[#C8B184]" />
              Windows desktop
            </h2>
            <p>The desktop preview includes the Dashboard and the local runtime. Public installers are pending.</p>
            <p><strong>Requirements</strong><br />{DEVELOPMENT_INSTALL.windowsRequirements}.</p>
            <div className="flex flex-wrap gap-3">
              <a href="#windows-setup" className="btn-primary">Windows source setup</a>
              <a href={DEVELOPMENT_INSTALL.desktopSource} className="btn-secondary">
                <Github aria-hidden="true" className="h-4 w-4" /> Browse source
              </a>
            </div>
          </section>

          <section id="android" className="glass-card scroll-mt-24 space-y-4 p-6 sm:p-8">
            <h2 className="flex items-center gap-3 font-display text-2xl font-bold">
              <Smartphone aria-hidden="true" className="h-6 w-6 text-[#C8B184]" />
              Android USB test
            </h2>
            <p>The Android 8+ test build opens your Windows workspace over USB. Keep Javo running on the PC and pair the phone with a one-time code in <strong>Settings → Android test access</strong>.</p>
            <p>The guide covers building the APK and connecting the phone.</p>
            <a href={DEVELOPMENT_INSTALL.androidGuide} className="btn-primary">Android build and pairing guide</a>
          </section>
        </div>

        <section id="windows-setup" className="glass-card scroll-mt-24 space-y-4 p-6 sm:p-8">
          <h2 className="flex items-center gap-3 font-display text-xl font-bold">
            <Terminal aria-hidden="true" className="h-5 w-5 text-[#C8B184]" />
            Run from source in PowerShell
          </h2>
          <p>Run the commands in order. The desktop app starts the local runtime and opens the Dashboard.</p>
          <pre className="overflow-x-auto rounded-xl border border-slate-200 bg-slate-950 p-4 font-mono text-sm leading-relaxed text-slate-100 dark:border-white/10">
            <code>{DEVELOPMENT_INSTALL.windowsCommand}</code>
          </pre>
        </section>

        <Link href="/workspace" className="btn-secondary">Open browser demo</Link>
      </section>
    </div>
  );
}
