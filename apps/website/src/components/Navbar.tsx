'use client';

import { useRef, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Download, Github, Menu, Moon, Sun, X } from 'lucide-react';
import { JavoLogo } from './JavoLogo';
import { useTheme } from './ThemeProvider';
import { NAV_LINKS, SITE_CONFIG } from '@/data/site';

export function Navbar() {
  const pathname = usePathname();
  const { theme, toggleTheme } = useTheme();
  const [mobileOpen, setMobileOpen] = useState(false);
  const menuButton = useRef<HTMLButtonElement>(null);

  const primaryLinks = NAV_LINKS.filter(item => ['/features', '/docs', '/pricing'].includes(item.href));
  const isActive = (href: string) =>
    pathname === href || pathname === `${href}/`;

  return (
    <header onKeyDown={event => {
      if (event.key === 'Escape' && mobileOpen) {
        setMobileOpen(false);
        menuButton.current?.focus();
      }
    }} className="sticky top-0 z-50 border-b border-slate-200/80 bg-[#F7F5EF]/90 backdrop-blur-xl dark:border-[#232325] dark:bg-[#09090A]/90">
      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between px-4 sm:px-6 lg:px-8">
        <Link href="/" aria-label="Javo Agents home" className="inline-flex shrink-0 items-center gap-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C8B184] rounded-lg">
          <JavoLogo size={30} animated={false} />
          <span className="text-lg font-semibold tracking-tight">javo<span className="ml-1 text-xs font-normal text-[#816934] dark:text-[#C8B184]">agents</span></span>
        </Link>

        <nav aria-label="Main navigation" className="hidden items-center gap-1 lg:flex">
          {primaryLinks.map((item) => (
            <Link
              key={item.href}
              href={item.href}
              aria-current={isActive(item.href) ? 'page' : undefined}
              className={`rounded-lg px-3 py-2 text-sm font-medium ${
                isActive(item.href)
                  ? 'bg-[#C8B184]/15 text-[#816934] dark:text-[#C8B184]'
                  : 'text-slate-700 hover:bg-slate-100 hover:text-slate-900 dark:text-[#F4F1EA]/80 dark:hover:bg-white/5 dark:hover:text-white'
              }`}
            >
              {item.label}
            </Link>
          ))}
        </nav>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={toggleTheme}
            aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
            className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 bg-slate-50 text-slate-700 hover:border-[#C8B184] dark:border-white/10 dark:bg-white/5 dark:text-[#F4F1EA]"
          >
            {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
          </button>

          <a
            href={SITE_CONFIG.githubUrl}
            target="_blank"
            rel="noopener noreferrer"
            aria-label="Javo Agents GitHub Repository"
            className="hidden h-9 w-9 items-center justify-center rounded-lg border border-slate-200 bg-slate-50 text-slate-700 hover:border-[#C8B184] dark:border-white/10 dark:bg-white/5 dark:text-[#F4F1EA] sm:inline-flex"
          >
            <Github className="h-4 w-4" />
          </a>

          <Link
            href="/workspace"
            aria-current={isActive('/workspace') ? 'page' : undefined}
            onClick={() => setMobileOpen(false)}
            className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full bg-[#171719] px-4 py-2.5 text-xs font-medium text-[#F4F1EA] hover:opacity-90 dark:bg-[#F4F1EA] dark:text-[#171719]"
          >
            <span className="hidden sm:inline">Open</span> workspace
          </Link>

          <button
            type="button"
            ref={menuButton}
            onClick={() => setMobileOpen((prev) => !prev)}
            aria-label={mobileOpen ? 'Close navigation menu' : 'Open navigation menu'}
            aria-expanded={mobileOpen}
            aria-controls="mobile-site-nav"
            className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 text-slate-700 dark:border-white/10 dark:text-[#F4F1EA] lg:hidden"
          >
            {mobileOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
        </div>
      </div>

        <div id="mobile-site-nav" hidden={!mobileOpen} className="border-t border-slate-200 bg-white px-4 py-4 dark:border-white/10 dark:bg-[#09090A] lg:hidden">
          <nav aria-label="Mobile navigation" className="grid grid-cols-2 gap-2">
            {NAV_LINKS.map((item) => (
              <Link
                key={item.href}
                href={item.href}
                aria-current={isActive(item.href) ? 'page' : undefined}
                onClick={() => setMobileOpen(false)}
                className={`rounded-lg px-3 py-2 text-sm font-medium ${
                  isActive(item.href)
                    ? 'bg-[#C8B184]/15 text-[#816934] dark:text-[#C8B184]'
                    : 'text-slate-700 hover:bg-slate-100 dark:text-[#F4F1EA] dark:hover:bg-white/5'
                }`}
              >
                {item.label}
              </Link>
            ))}
          </nav>
          <div className="mt-3 flex gap-2">
            <Link
              href="/download"
              onClick={() => setMobileOpen(false)}
              className="btn-primary flex-1 py-2.5 text-xs"
            >
              <Download className="h-4 w-4" />
              Local setup
            </Link>
            <a
              href={SITE_CONFIG.githubUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="btn-secondary py-2.5 text-xs"
            >
              <Github className="h-4 w-4" />
              GitHub
            </a>
          </div>
        </div>
    </header>
  );
}
