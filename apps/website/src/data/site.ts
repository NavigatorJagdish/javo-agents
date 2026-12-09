export const SITE_CONFIG = {
  name: 'Javo Agents',
  tagline: 'Your local creative workspace',
  version: '0.1.0-alpha',
  releaseStatus: 'Development preview',
  license: 'MIT',
  githubUrl: 'https://github.com/NavigatorJagdish/javo-agents',
  githubDiscussionsUrl: 'https://github.com/NavigatorJagdish/javo-agents/discussions',
  githubIssuesUrl: 'https://github.com/NavigatorJagdish/javo-agents/issues',
  websiteUrl: 'https://navigatorjagdish.github.io/javo-agents',
};

const desktopSource = `${SITE_CONFIG.githubUrl}/tree/rebuild/runtime-foundation`;

export const DEVELOPMENT_INSTALL = {
  desktopSource,
  androidGuide: `${SITE_CONFIG.githubUrl}/blob/rebuild/runtime-foundation/docs/ANDROID_WORKSPACE_TEST.md`,
  windowsRequirements: 'Windows 10 or 11 x64, Git, Python 3.11, Node.js 24 and pnpm 12.18.0',
  windowsCommand: `git clone --branch rebuild/runtime-foundation --single-branch ${SITE_CONFIG.githubUrl}.git
cd javo-agents
py -3.11 -m venv services/local-runtime/.venv
.\\services\\local-runtime\\.venv\\Scripts\\python.exe -m pip install -r services/local-runtime/requirements.txt "apscheduler<4"
npm --prefix apps/dashboard ci --ignore-scripts --no-audit --no-fund
npm --prefix apps/dashboard run build
pnpm --dir apps/windows install --frozen-lockfile --ignore-scripts
node apps/windows/node_modules/electron/install.js
pnpm --dir apps/windows run build
.\\scripts\\start-windows.ps1`,
};

export const NAV_LINKS = [
  { label: 'Features', href: '/features' },
  { label: 'Agents', href: '/agents' },
  { label: 'Workflows', href: '/workflows' },
  { label: 'Voice', href: '/voice' },
  { label: 'Integrations', href: '/integrations' },
  { label: 'Docs', href: '/docs' },
  { label: 'Pricing', href: '/pricing' },
];

export const FOOTER_COLUMNS = [
  {
    title: 'Product',
    links: [
      { label: 'Features', href: '/features' },
      { label: 'AI Team roadmap', href: '/agents' },
      { label: 'How It Works', href: '/how-it-works' },
      { label: 'Workflows', href: '/workflows' },
      { label: 'Voice Mode', href: '/voice' },
      { label: 'Integrations', href: '/integrations' },
      { label: 'Download', href: '/download' },
    ],
  },
  {
    title: 'Resources',
    links: [
      { label: 'Documentation', href: '/docs' },
      { label: 'Pricing and availability', href: '/pricing' },
      { label: 'Changelog', href: '/changelog' },
      { label: 'Public Roadmap', href: '/roadmap' },
      { label: 'FAQ', href: '/faq' },
      { label: 'Contact & Community', href: '/contact' },
    ],
  },
  {
    title: 'Security & Legal',
    links: [
      { label: 'Privacy & Security', href: '/security' },
      { label: 'Security Reporting', href: '/security-reporting' },
      { label: 'Privacy Policy', href: '/privacy' },
      { label: 'Terms of Service', href: '/terms' },
      { label: 'MIT License', href: '/license' },
    ],
  },
];
