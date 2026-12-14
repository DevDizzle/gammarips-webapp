import { getBlogPostsAdmin } from "@/lib/firebase-admin";
import Link from "next/link";
import { Breadcrumbs } from "@/components/breadcrumbs";
import { Metadata } from "next";
import { BUILD_STANDARD_PRICE, BUILD_TURNAROUND_DAYS, OG_IMAGE } from '@/lib/constants';

// ISR: pick up newly published posts without a redeploy.
export const revalidate = 300;

const BLOG_INDEX_DESCRIPTION =
  "GammaRips research & engineering hub with dedicated trading-bot, MCP, options-flow, and market-microstructure guides across stocks, 2x ETFs, and options.";

export const metadata: Metadata = {
  // Root layout applies the `%s | GammaRips` title template — no suffix here.
  title: "Research & Engineering Blog",
  description: BLOG_INDEX_DESCRIPTION,
  alternates: { canonical: "https://gammarips.com/blog" },
  openGraph: {
    images: [OG_IMAGE],
    title: "Research & Engineering Blog | GammaRips",
    description: BLOG_INDEX_DESCRIPTION,
    type: "website",
    url: "https://gammarips.com/blog",
  },
};

function formatDate(iso: string): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (isNaN(d.getTime())) return "";
  return d.toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric" });
}

export default async function BlogIndexPage() {
  const posts = await getBlogPostsAdmin();

  const listSchema = {
    "@context": "https://schema.org",
    "@type": "CollectionPage",
    "name": "GammaRips Research & Engineering Blog",
    "description": BLOG_INDEX_DESCRIPTION,
    "url": "https://gammarips.com/blog",
    "mainEntity": {
      "@type": "ItemList",
      "itemListElement": posts.map((p, i) => ({
        "@type": "ListItem",
        "position": i + 1,
        "url": `https://gammarips.com/blog/${p.slug}`,
        "name": p.title,
      })),
    },
  };

  return (
    <div className="container mx-auto px-4 py-12 max-w-4xl">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(listSchema) }} />

      <Breadcrumbs className="mb-6" items={[{ name: "Home", href: "/" }, { name: "Blog" }]} />

      <header className="mb-10">
        <h1 className="text-3xl sm:text-4xl font-bold font-headline tracking-tight mb-3">
          GammaRips Research &amp; Engineering Blog
        </h1>
        <p className="text-base sm:text-lg text-muted-foreground max-w-2xl">
          Research notes, engineering walkthroughs, and setup guides for AI trading bots, MCP
          workflows, options flow, and market microstructure across stocks, 2x ETFs, and options.
        </p>
      </header>

      <section aria-label="Featured Guides and Research" className="mb-12">
        <h2 className="text-sm font-semibold uppercase tracking-wider text-primary mb-4">
          Featured Guides &amp; Research
        </h2>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <Link
            href="/blog/best-mcp-servers-for-trading-and-finance"
            className="block rounded-lg border border-primary/30 bg-card/50 p-5 hover:bg-muted/40 transition-colors"
          >
            <p className="text-xs font-semibold uppercase tracking-wider text-primary mb-1">2026 Comparison · Setup</p>
            <h3 className="text-lg font-bold font-headline text-foreground">Best MCP Servers for Trading &amp; Stock Market Data</h3>
            <p className="mt-1.5 text-sm text-muted-foreground">
              Compare GammaRips, Alpaca, Robinhood, Polygon/Massive, TradingView, and SEC EDGAR MCP servers with copy-paste setup steps.
            </p>
          </Link>
          <Link
            href="/blog/how-to-build-a-trading-bot-with-claude"
            className="block rounded-lg border border-primary/30 bg-card/50 p-5 hover:bg-muted/40 transition-colors"
          >
            <p className="text-xs font-semibold uppercase tracking-wider text-primary mb-1">Claude &amp; MCP Walkthrough</p>
            <h3 className="text-lg font-bold font-headline text-foreground">How to Build a Trading Bot with Claude &amp; MCP</h3>
            <p className="mt-1.5 text-sm text-muted-foreground">
              Connect Claude to nightly stock, 2x ETF, and options data, verify live morning liquidity, and build risk-sized trade plans.
            </p>
          </Link>
          <Link
            href="/blog/options-flow-scanner-free-vs-paid"
            className="block rounded-lg border border-muted bg-card/30 p-5 hover:bg-muted/40 transition-colors"
          >
            <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground mb-1">Scanner Buyer&apos;s Guide</p>
            <h3 className="text-lg font-bold font-headline text-foreground">Free vs. Paid Options Flow Scanners (2026)</h3>
            <p className="mt-1.5 text-sm text-muted-foreground">
              Compare what free tools show, where delayed quotes and thin books hurt fills, and what AI trading agents actually need.
            </p>
          </Link>
          <Link
            href="/blog/alpaca-mcp-vs-gammarips-mcp-trading-stack"
            className="block rounded-lg border border-muted bg-card/30 p-5 hover:bg-muted/40 transition-colors"
          >
            <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground mb-1">Dual-MCP Architecture</p>
            <h3 className="text-lg font-bold font-headline text-foreground">Alpaca MCP + GammaRips MCP Trading Stack</h3>
            <p className="mt-1.5 text-sm text-muted-foreground">
              Combine Alpaca MCP for paper and live order execution with GammaRips MCP for nightly stocks, 2x ETFs, and options setups.
            </p>
          </Link>
          <Link
            href="/blog/claude-code-trading-bot-safety-gates"
            className="block rounded-lg border border-muted bg-card/30 p-5 hover:bg-muted/40 transition-colors"
          >
            <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground mb-1">Production Risk Controls</p>
            <h3 className="text-lg font-bold font-headline text-foreground">Claude Code Trading Bot Safety Gates</h3>
            <p className="mt-1.5 text-sm text-muted-foreground">
              Five production guardrails for AI trading bots: limit-only orders, fill-based stops, duplicate guards, regime halts, and paper pre-checks.
            </p>
          </Link>
          <Link
            href="/blog/custom-ai-trading-bot-cost-diy-vs-build"
            className="block rounded-lg border border-muted bg-card/30 p-5 hover:bg-muted/40 transition-colors"
          >
            <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground mb-1">Build vs. DIY Cost</p>
            <h3 className="text-lg font-bold font-headline text-foreground">Custom AI Trading Bot Cost: DIY vs. Fixed-Scope Build</h3>
            <p className="mt-1.5 text-sm text-muted-foreground">
              Compare DIY coding against hiring a developer—including our {BUILD_STANDARD_PRICE} flat, {BUILD_TURNAROUND_DAYS}-day paper-first custom agent build.
            </p>
          </Link>
        </div>
        <div className="mt-4 flex flex-wrap items-center gap-2 text-xs">
          <span className="font-semibold uppercase tracking-wider text-muted-foreground mr-1">
            More Essential Guides:
          </span>
          <Link
            href="/blog/how-to-read-options-volume-vs-open-interest"
            className="rounded-full border border-muted bg-card/40 px-3 py-1 text-muted-foreground hover:border-primary/40 hover:text-foreground transition-colors"
          >
            Volume vs. Open Interest
          </Link>
          <Link
            href="/blog/connect-claude-to-live-options-data-mcp"
            className="rounded-full border border-muted bg-card/40 px-3 py-1 text-muted-foreground hover:border-primary/40 hover:text-foreground transition-colors"
          >
            Connect Claude via MCP
          </Link>
          <Link
            href="/blog/connect-chatgpt-cursor-to-live-market-data-mcp"
            className="rounded-full border border-muted bg-card/40 px-3 py-1 text-muted-foreground hover:border-primary/40 hover:text-foreground transition-colors"
          >
            Connect ChatGPT &amp; Cursor
          </Link>
          <Link
            href="/blog/catalyst-lab-combo-a-options-microstructure-audit"
            className="rounded-full border border-muted bg-card/40 px-3 py-1 text-muted-foreground hover:border-primary/40 hover:text-foreground transition-colors"
          >
            Microstructure Audit (N = 5,575)
          </Link>
        </div>
      </section>

      {posts.length === 0 ? (
        <p className="text-muted-foreground">No posts published yet — check back soon.</p>
      ) : (
        <div className="grid gap-6">
          {posts.map((post) => (
            <article key={post.slug} className="border border-muted rounded-lg p-6 hover:bg-muted/30 transition-colors">
              <Link href={`/blog/${post.slug}`} className="group">
                <h2 className="text-2xl font-semibold font-headline group-hover:underline underline-offset-4">
                  {post.title}
                </h2>
              </Link>
              <div className="mt-2 text-sm text-muted-foreground flex items-center gap-3">
                {post.publishedAt && <time dateTime={post.publishedAt}>{formatDate(post.publishedAt)}</time>}
                {post.readingTimeMin > 0 && <span>· {post.readingTimeMin} min read</span>}
              </div>
              {post.description && (
                <p className="mt-3 text-muted-foreground leading-relaxed">{post.description}</p>
              )}
              <Link
                href={`/blog/${post.slug}`}
                className="mt-4 inline-block text-sm text-primary hover:underline"
              >
                Read more →
              </Link>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
