import {
  getAllDailyReports,
  getBlogPostsAdmin,
  getLatestOvernightSummary,
  getSignalTickersForSitemap,
} from "@/lib/firebase-admin";
import { MetadataRoute } from 'next';

const BASE_URL = 'https://gammarips.com';

// Real release timestamps for evergreen static routes. Never stamp `new Date()`
// on every dynamic request — Google stops trusting `<lastmod>` site-wide when
// unchanged pages claim to update every minute.
const CORE_UPDATED_AT = '2026-12-14T18:00:00.000Z';
const LEGAL_UPDATED_AT = '2026-11-25T00:00:00.000Z';

// High-intent commercial & pillar guides that receive top crawl priority.
const PILLAR_BLOG_SLUGS = new Set([
  'best-mcp-servers-for-trading-and-finance',
  'how-to-build-a-trading-bot-with-claude',
  'options-flow-scanner-free-vs-paid',
  'alpaca-mcp-vs-gammarips-mcp-trading-stack',
  'claude-code-trading-bot-safety-gates',
  'connect-chatgpt-cursor-to-live-market-data-mcp',
  'custom-ai-trading-bot-cost-diy-vs-build',
  'filtering-0dte-options-flow',
  'how-to-read-options-volume-vs-open-interest',
  'connect-claude-to-live-options-data-mcp',
  'catalyst-lab-combo-a-options-microstructure-audit',
]);

// Crawl-budget guardrails (2026-12-03 GSC audit): previously 447 of 483 sitemap
// URLs (92%) were historical /signals/* (250) and /reports/* (197) pages, which
// starved core commercial blog posts of recrawls (90+ day crawl lag). Older
// ticker and report pages stay 100% live, indexable, and internally linked via
// /signals/archive, /reports/archive, and the prev/next report chain.
const SITEMAP_REPORT_LIMIT = 14;
const SITEMAP_SIGNAL_WINDOW_DAYS = 14;
const SITEMAP_SIGNAL_CAP = 50;

export const dynamic = 'force-dynamic';

function scanDateToIso(scanDate?: string | null): string {
  if (!scanDate) return CORE_UPDATED_AT;
  return /^\d{4}-\d{2}-\d{2}$/.test(scanDate) ? `${scanDate}T12:00:00.000Z` : scanDate;
}

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const since = new Date(Date.now() - SITEMAP_SIGNAL_WINDOW_DAYS * 86400_000)
    .toISOString()
    .slice(0, 10);

  const [summaryRes, reportsRes, postsRes, tickersRes] = await Promise.allSettled([
    getLatestOvernightSummary(),
    getAllDailyReports(SITEMAP_REPORT_LIMIT),
    getBlogPostsAdmin(),
    getSignalTickersForSitemap(1500, since),
  ]);

  const summary = summaryRes.status === 'fulfilled' ? summaryRes.value : null;
  const reports = reportsRes.status === 'fulfilled' ? reportsRes.value : [];
  const posts = postsRes.status === 'fulfilled' ? postsRes.value : [];
  const tickers = tickersRes.status === 'fulfilled' ? tickersRes.value : [];

  if (reportsRes.status === 'rejected') {
    console.error('Sitemap: failed to fetch reports', reportsRes.reason);
  }
  if (postsRes.status === 'rejected') {
    console.error('Sitemap: failed to fetch blog posts', postsRes.reason);
  }
  if (tickersRes.status === 'rejected') {
    console.error('Sitemap: failed to fetch signal tickers', tickersRes.reason);
  }

  const latestScanIso = scanDateToIso(
    summary?.report_date || summary?.scan_date || reports[0]?.scan_date
  );
  const latestBlogIso = posts.reduce<string>((latest, post) => {
    const candidate = post.updatedAt || post.publishedAt || '';
    return candidate > latest ? candidate : latest;
  }, CORE_UPDATED_AT);

  // Core commercial, hub, and documentation pages — listed first with honest
  // lastModified dates so Googlebot prioritizes them and trusts `<lastmod>`.
  const staticPages: MetadataRoute.Sitemap = [
    { url: BASE_URL, lastModified: latestScanIso, changeFrequency: 'daily', priority: 1.0 },
    { url: `${BASE_URL}/pricing`, lastModified: CORE_UPDATED_AT, changeFrequency: 'weekly', priority: 0.9 },
    { url: `${BASE_URL}/developers`, lastModified: CORE_UPDATED_AT, changeFrequency: 'weekly', priority: 0.9 },
    { url: `${BASE_URL}/build`, lastModified: CORE_UPDATED_AT, changeFrequency: 'weekly', priority: 0.9 },
    { url: `${BASE_URL}/signals`, lastModified: latestScanIso, changeFrequency: 'daily', priority: 0.9 },
    { url: `${BASE_URL}/blog`, lastModified: latestBlogIso, changeFrequency: 'weekly', priority: 0.9 },
    { url: `${BASE_URL}/xtrader`, lastModified: latestScanIso, changeFrequency: 'daily', priority: 0.8 },
    { url: `${BASE_URL}/reports`, lastModified: latestScanIso, changeFrequency: 'daily', priority: 0.8 },
    { url: `${BASE_URL}/how-it-works`, lastModified: CORE_UPDATED_AT, changeFrequency: 'monthly', priority: 0.7 },
    { url: `${BASE_URL}/methodology`, lastModified: CORE_UPDATED_AT, changeFrequency: 'monthly', priority: 0.7 },
    { url: `${BASE_URL}/lab`, lastModified: CORE_UPDATED_AT, changeFrequency: 'weekly', priority: 0.7 },
    { url: `${BASE_URL}/about`, lastModified: LEGAL_UPDATED_AT, changeFrequency: 'monthly', priority: 0.6 },
    { url: `${BASE_URL}/signals/archive`, lastModified: latestScanIso, changeFrequency: 'daily', priority: 0.5 },
    { url: `${BASE_URL}/reports/archive`, lastModified: latestScanIso, changeFrequency: 'daily', priority: 0.5 },
    { url: `${BASE_URL}/disclosures`, lastModified: LEGAL_UPDATED_AT, changeFrequency: 'monthly', priority: 0.4 },
    // /war-room and /scorecard intentionally omitted — they 301 (next.config.ts);
    // a sitemap should not list a redirecting URL.
    { url: `${BASE_URL}/terms`, lastModified: LEGAL_UPDATED_AT, changeFrequency: 'yearly', priority: 0.3 },
    { url: `${BASE_URL}/privacy`, lastModified: LEGAL_UPDATED_AT, changeFrequency: 'yearly', priority: 0.3 },
  ];

  // Published blog posts — placed immediately after core pages so pillar MCP &
  // trading-agent guides receive priority crawl allocation.
  const blogPages: MetadataRoute.Sitemap = posts.map(post => ({
    url: `${BASE_URL}/blog/${post.slug}`,
    lastModified: post.updatedAt || post.publishedAt || CORE_UPDATED_AT,
    changeFrequency: 'weekly' as const,
    priority: PILLAR_BLOG_SLUGS.has(post.slug) ? 0.9 : post.cta === 'pro_trial' ? 0.8 : 0.7,
  }));

  // Recent active signal tickers (capped so ticker inventory never crowds out
  // commercial and editorial pages; full history lives at /signals/archive).
  const signalPages: MetadataRoute.Sitemap = tickers
    .slice(0, SITEMAP_SIGNAL_CAP)
    .map(({ ticker, scanDate }) => ({
      url: `${BASE_URL}/signals/${ticker}`,
      lastModified: scanDateToIso(scanDate),
      changeFrequency: 'weekly' as const,
      priority: 0.6,
    }));

  // Recent daily briefings (last ~14 trading days; complete history stays
  // internally linked via /reports/archive and prev/next navigation).
  const reportPages: MetadataRoute.Sitemap = reports.map(report => ({
    url: `${BASE_URL}/reports/${report.scan_date}`,
    lastModified: scanDateToIso(report.scan_date),
    changeFrequency: 'never' as const,
    priority: 0.6,
  }));

  return [...staticPages, ...blogPages, ...signalPages, ...reportPages];
}
