import { defineConfigWithTheme, type DefaultTheme } from 'vitepress';
import { writeLlmsFiles } from './llms';
import { checkHtmlAnchors } from './check-anchors';
import { BASE, CHANNEL, LATEST_URL, NEXT_URL } from './channel';

const description = 'A TypeScript-first web framework built on Fastify.';

const sidebar: DefaultTheme.SidebarItem[] = [
  {
    text: 'Getting Started',
    items: [
      { text: 'Introduction', link: '/getting-started/introduction' },
      { text: 'Installation', link: '/getting-started/installation' },
      { text: 'Quick Start', link: '/getting-started/usage' },
      { text: 'Application', link: '/getting-started/application' },
      { text: 'Examples', link: '/examples' },
    ],
  },
  {
    text: 'The Basics',
    items: [
      { text: 'Controllers', link: '/core-concept/controller' },
      { text: 'Features', link: '/core-concept/features' },
      { text: 'Middleware', link: '/core-concept/middleware' },
      { text: 'Interceptors', link: '/core-concept/interceptors' },
      { text: 'Validation (Class-based)', link: '/core-concept/validation' },
      { text: 'Validation (Schema-based)', link: '/core-concept/schema-validation' },
      { text: 'Error Handling', link: '/core-concept/error-handling' },
      { text: 'Configuration', link: '/core-concept/configuration' },
      { text: 'Dependency Injection', link: '/core-concept/dependency-injection' },
      { text: 'Request Context', link: '/core-concept/request-context' },
      { text: 'Helpers', link: '/core-concept/helpers' },
    ],
  },
  {
    text: 'Security',
    items: [
      { text: 'Authentication', link: '/core-concept/authentication' },
      { text: 'Authorization', link: '/core-concept/authorization' },
      { text: 'Gates', link: '/core-concept/gates' },
      { text: 'Sessions', link: '/advanced/sessions' },
      { text: 'Social Sign-in (OAuth)', link: '/advanced/oauth' },
      { text: 'Hashing', link: '/core-concept/hashing' },
      { text: 'Security Hardening', link: '/production/security' },
    ],
  },
  {
    text: 'Database',
    items: [
      { text: 'MeghORM', link: '/advanced/orm' },
      { text: 'Models', link: '/advanced/orm/models' },
      { text: 'Queries', link: '/advanced/orm/queries' },
      { text: 'Relations', link: '/advanced/orm/relations' },
      { text: 'Query Builder', link: '/advanced/orm/query-builder' },
      { text: 'Migrations', link: '/advanced/orm/migrations' },
      { text: 'Seeding and Factories', link: '/advanced/orm/seeding' },
      { text: 'TypeORM and Knex', link: '/advanced/database' },
    ],
  },
  {
    text: 'Frontend',
    items: [
      { text: 'Megh Template', link: '/advanced/views' },
      { text: 'Vite', link: '/advanced/vite' },
      { text: 'Inertia.js', link: '/advanced/inertia' },
      {
        text: 'Starter Kits',
        collapsed: false,
        items: [
          { text: 'Overview', link: '/advanced/starter-kits/' },
          { text: 'Megh with Angular / Analog', link: '/advanced/starter-kits/angular' },
          { text: 'Megh with Next.js', link: '/advanced/starter-kits/nextjs' },
          { text: 'Megh with Nuxt', link: '/advanced/starter-kits/nuxt' },
          { text: 'Megh with Vue', link: '/advanced/starter-kits/vue' },
          { text: 'Megh with React', link: '/advanced/starter-kits/react' },
          { text: 'Megh with Svelte', link: '/advanced/starter-kits/svelte' },
        ],
      },
    ],
  },
  {
    text: 'Files and Storage',
    items: [
      { text: 'File Uploads', link: '/advanced/file-uploads' },
      { text: 'Storage', link: '/advanced/storage' },
    ],
  },
  {
    text: 'Messaging and Background Work',
    items: [
      { text: 'Messaging', link: '/advanced/messaging' },
      { text: 'Events', link: '/advanced/events' },
      { text: 'Queue', link: '/advanced/queue' },
      { text: 'Scheduler', link: '/advanced/scheduler' },
      { text: 'Mail', link: '/advanced/mail' },
      { text: 'Notifications', link: '/advanced/notifications' },
    ],
  },
  {
    text: 'APIs and Realtime',
    items: [
      { text: 'OpenAPI', link: '/microservices/openapi' },
      { text: 'WebSocket', link: '/microservices/websocket' },
      { text: 'Caching', link: '/advanced/caching' },
    ],
  },
  {
    text: 'AI',
    items: [
      { text: 'LLM Tools', link: '/ai/tools' },
      { text: 'Agents', link: '/ai/agents' },
      { text: 'MCP Server', link: '/ai/mcp' },
    ],
  },
  {
    text: 'Testing and Operations',
    items: [
      { text: 'Testing', link: '/advanced/testing' },
      { text: 'Logging', link: '/advanced/logging' },
      { text: 'Tracing', link: '/advanced/tracing' },
      { text: 'Monitoring', link: '/advanced/monitoring' },
      { text: 'Health Checks', link: '/advanced/health' },
      { text: 'Deployment', link: '/production/deployment' },
    ],
  },
  {
    text: 'CLI',
    items: [
      { text: 'Overview', link: '/cli/basic' },
      { text: 'Generators', link: '/cli/generators' },
      { text: 'Database Commands', link: '/cli/database' },
      {
        text: 'Scaffold',
        collapsed: false,
        items: [
          { text: 'Overview', link: '/cli/scaffold/' },
          { text: 'Templates and Fields', link: '/cli/scaffold/templates' },
          { text: 'Domains', link: '/cli/scaffold/domains' },
          { text: 'Auth', link: '/cli/scaffold/auth' },
          { text: 'RBAC', link: '/cli/scaffold/rbac' },
        ],
      },
    ],
  },
  {
    text: 'Extending',
    items: [{ text: 'Plugins', link: '/advanced/plugins' }],
  },
  {
    text: 'Reference',
    items: [
      { text: 'API Reference', link: '/reference/api' },
      { text: 'Versioning Policy', link: '/reference/versioning' },
      { text: 'FAQ and Troubleshooting', link: '/reference/faq' },
    ],
  },
  {
    text: 'Upgrade Guides',
    collapsed: true,
    items: [
      { text: 'Upcoming changes', link: '/getting-started/upgrading-next' },
      { text: 'Upgrading to 0.10', link: '/getting-started/upgrading-0.10' },
      { text: 'Upgrading to 0.9', link: '/getting-started/upgrading-0.9' },
      { text: 'Upgrading to 0.8', link: '/getting-started/upgrading-0.8' },
      { text: 'Upgrading to 0.7', link: '/getting-started/upgrading-0.7' },
      { text: 'Upgrading to 0.6', link: '/getting-started/upgrading-0.6' },
      { text: 'Upgrading to 0.5.5', link: '/getting-started/upgrading-0.5' },
      { text: 'Moving from Avleon', link: '/getting-started/upgrading-megh' },
      { text: 'Upgrading to 0.4', link: '/getting-started/upgrading-0.4' },
      { text: 'Upgrading to 0.3', link: '/getting-started/upgrading' },
    ],
  },
];

/** The default theme, plus what theme/NextBanner.vue reads. */
type ThemeConfig = DefaultTheme.Config & { channel: typeof CHANNEL; latestUrl: string };

export default defineConfigWithTheme<ThemeConfig>({
  // llms.txt, llms-full.txt and a .md copy of each page, for coding agents.
  buildEnd(site) {
    checkHtmlAnchors(site.outDir, site.site.base);
    writeLlmsFiles({
      sidebar,
      srcDir: site.srcDir,
      outDir: site.outDir,
      summary:
        description +
        ' Decorator routing, dependency injection, validation, OpenAPI, MeghORM, queues, mail and a CLI, for building REST APIs in TypeScript.',
    });
  },
  srcDir: 'content',
  // `/` for the latest release, `/next/` for the coming one (see channel.ts).
  base: BASE,
  title: 'Megh',
  description,
  cleanUrls: true,
  // loading="lazy" on markdown images: the Examples page's screenshots come
  // in dark and light, and the hidden theme's are then never fetched.
  markdown: { image: { lazyLoading: true } },
  lastUpdated: true,
  // The futuristic theme (theme/style.css) is designed dark-first; readers can still switch to light.
  appearance: 'dark',
  head: [
    ['link', { rel: 'icon', href: '/favicon.ico' }],
    // Theme fonts: Space Grotesk for text, JetBrains Mono for code and labels.
    ['link', { rel: 'preconnect', href: 'https://fonts.googleapis.com' }],
    ['link', { rel: 'preconnect', href: 'https://fonts.gstatic.com', crossorigin: '' }],
    [
      'link',
      {
        rel: 'stylesheet',
        href: 'https://fonts.googleapis.com/css2?family=JetBrains+Mono:wght@400;500;600&family=Space+Grotesk:wght@400;500;600;700&display=swap',
      },
    ],
    // Room above the navbar for the prerelease banner (theme/NextBanner.vue).
    ...(CHANNEL === 'next'
      ? ([['style', {}, ':root { --vp-layout-top-height: 40px; }']] as [string, Record<string, string>, string][])
      : []),
  ],

  themeConfig: {
    channel: CHANNEL,
    latestUrl: LATEST_URL,
    logo: '/megh-logo.svg',
    siteTitle: false,

    nav: [
      {
        text: 'Guide',
        link: '/getting-started/introduction',
        activeMatch: '^/(getting-started|core-concept|microservices|production)/|^/advanced/(?!orm|database)',
      },
      { text: 'Database', link: '/advanced/orm', activeMatch: '^/advanced/(orm|database)' },
      { text: 'CLI', link: '/cli/basic', activeMatch: '^/cli/' },
      { text: 'Examples', link: '/examples', activeMatch: '^/examples' },
      { text: 'AI', link: '/ai/mcp', activeMatch: '^/ai/' },
      { text: 'Reference', link: '/reference/api', activeMatch: '^/reference/' },
      {
        text: 'v0.11.0-next.2',
        items: [
          CHANNEL === 'next'
            ? { text: 'Docs for the latest release', link: LATEST_URL }
            : { text: 'Docs for the next release (@next)', link: NEXT_URL },
          { text: 'Upcoming changes', link: '/getting-started/upgrading-next' },
          { text: 'Upgrading to 0.10', link: '/getting-started/upgrading-0.10' },
          { text: 'Upgrading to 0.9', link: '/getting-started/upgrading-0.9' },
          { text: 'Upgrading to 0.8', link: '/getting-started/upgrading-0.8' },
          { text: 'Upgrading to 0.7', link: '/getting-started/upgrading-0.7' },
          { text: 'Upgrading to 0.6', link: '/getting-started/upgrading-0.6' },
          { text: 'Upgrading to 0.5.5', link: '/getting-started/upgrading-0.5' },
          { text: 'Moving from Avleon', link: '/getting-started/upgrading-megh' },
          { text: 'Upgrading to 0.4', link: '/getting-started/upgrading-0.4' },
          { text: 'Upgrading to 0.3', link: '/getting-started/upgrading' },
          { text: 'Changelog', link: 'https://github.com/meghjs/megh/blob/main/packages/core/CHANGELOG.md' },
        ],
      },
    ],

    sidebar,

    outline: { level: [2, 3] },

    socialLinks: [
      { icon: 'github', link: 'https://github.com/meghjs/megh' },
      { icon: 'bluesky', link: 'https://bsky.app/profile/meghjs.bsky.social', ariaLabel: 'Megh on Bluesky' },
      { icon: 'youtube', link: 'https://www.youtube.com/@meghjs', ariaLabel: 'Megh on YouTube' },
    ],

    search: { provider: 'local' },

    editLink: {
      pattern: `https://github.com/meghjs/meghjs.github.io/edit/${CHANNEL === 'next' ? 'next' : 'main'}/content/:path`,
    },

    footer: {
      message: 'Released under the MIT License.',
      copyright: 'Copyright © 2026 Tareq Hossain',
    },
  },
});
