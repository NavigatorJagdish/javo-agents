import type { Metadata } from 'next';
import './globals.css';
import { ThemeProvider } from '@/components/ThemeProvider';
import { Navbar } from '@/components/Navbar';
import { Footer } from '@/components/Footer';
import { SITE_CONFIG } from '@/data/site';

export const metadata: Metadata = {
  metadataBase: new URL(SITE_CONFIG.websiteUrl),
  title: {
    default: `${SITE_CONFIG.name} — ${SITE_CONFIG.tagline}`,
    template: `%s | ${SITE_CONFIG.name}`,
  },
  description:
    'A Windows-first creative workspace for AI drafting, voice, media and reviewed automation.',
  icons: {
    icon: process.env.GITHUB_PAGES === 'true' ? '/javo-agents/favicon.svg' : '/favicon.svg',
  },
  openGraph: {
    title: `${SITE_CONFIG.name} — ${SITE_CONFIG.tagline}`,
    description:
      'Javo Agents: a local workspace for ideas, voice and reviewed workflows. Development preview under the MIT license.',
    type: 'website',
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className="dark" suppressHydrationWarning>
      <body className="min-h-screen bg-[#F7F5EF] font-sans text-slate-900 antialiased dark:bg-[#09090A] dark:text-white">
        <ThemeProvider>
          <div className="flex min-h-screen flex-col">
            <a href="#main-content" className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-2 focus:z-[60] focus:rounded-lg focus:bg-[#e9cf83] focus:px-4 focus:py-2 focus:text-[#21221c]">Skip to content</a>
            <Navbar />
            <main id="main-content" tabIndex={-1} className="flex-1">{children}</main>
            <Footer />
          </div>
        </ThemeProvider>
      </body>
    </html>
  );
}
