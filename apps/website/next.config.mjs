const pages = process.env.GITHUB_PAGES === 'true';
/** @type {import('next').NextConfig} */
const config = {
  output: 'export',
  trailingSlash: true,
  basePath: pages ? '/javo-agents' : '',
  images: { unoptimized: true },
};
export default config;
