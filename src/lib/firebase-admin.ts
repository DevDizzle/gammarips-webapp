import { initializeApp as initializeAdminApp, getApps as getAdminApps, cert, App as AdminApp, type ServiceAccount } from 'firebase-admin/app';
import { getFirestore as getAdminFirestore, FieldValue, Timestamp } from 'firebase-admin/firestore';
import { getStorage as getAdminStorage } from 'firebase-admin/storage';
import type { DbUser } from './firebase';
import { unstable_noStore as noStore } from 'next/cache';
import { config } from 'dotenv';
import { randomUUID } from 'crypto';
import { sendSignupWelcomeEmail } from './mailgun';

// Mirrors the producer schema written by the blog-generator service to the
// `blog_posts` collection (publish_to_firestore). Field names match that
// writer (description/markdown/keywords/reading_time_min/published_at), NOT
// the older aspirational camelCase shape this interface used to declare.
export interface BlogPost {
  slug: string;
  title: string;
  description: string;
  markdown: string;
  keywords: string[];
  cta: string;
  readingTimeMin: number;
  publishedAt: string;
  updatedAt?: string;
}

// Load environment variables from .env file (for local dev)
config();

// Lazy initialization - only initialize when actually needed at runtime
let adminApp: AdminApp | null = null;
let adminDb: ReturnType<typeof getAdminFirestore> | null = null;

export function getAdminApp(): AdminApp {
  if (adminApp) return adminApp;

  // Check if apps are already initialized (e.g. by another instance of the module)
  if (getAdminApps().length) {
    adminApp = getAdminApps()[0]!;
    return adminApp;
  }

  const projectId = process.env.FIREBASE_PROJECT_ID || process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID;
  const clientEmail = process.env.FIREBASE_CLIENT_EMAIL;
  const privateKey = process.env.FIREBASE_PRIVATE_KEY?.replace(/\\n/g, '\n');

  try {
    // If we are strictly NOT in production, use the manually provided private key.
    // This utterly bypasses the PEM decoding crash during the App Hosting 'next build' phase.
    if (process.env.NODE_ENV !== 'production' && projectId && clientEmail && privateKey) {
      // Local development or explicit service account
      adminApp = initializeAdminApp({
        credential: cert({ projectId, clientEmail, privateKey }),
        storageBucket: process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET,
      });
    } else {
      // Production / Firebase App Hosting: Use Application Default Credentials (ADC)
      // Call with zero arguments so the Google Cloud Metadata server auto-injects the Quota Project
      // and eliminates the CONSUMER_INVALID permission errors.
      adminApp = initializeAdminApp();
    }
  } catch (error) {
    console.error('Firebase Admin initialization error:', error);
    throw error;
  }
  
  return adminApp;
}

function getDb() {
  if (!adminDb) {
    adminDb = getAdminFirestore(getAdminApp());
  }
  return adminDb;
}

// Helper to ensure storage is ready
function getStorage() {
    getAdminApp(); // Ensure app is initialized
    return getAdminStorage(getAdminApp());
}

export async function addEmailSubscriber(
  email: string,
  attribution?: Record<string, string>
): Promise<{ success: boolean; alreadySubscribed?: boolean; error?: string }> {
  try {
    const subscribersRef = getDb().collection('email_subscribers');
    const cleanAttribution =
      attribution && typeof attribution === 'object'
        ? Object.fromEntries(
            Object.entries(attribution)
              .filter(([, v]) => typeof v === 'string' && v.trim().length > 0)
              .map(([k, v]) => [k.slice(0, 40), v.trim().slice(0, 200)])
          )
        : {};
    
    // Check for duplicate
    const existing = await subscribersRef.where('email', '==', email.toLowerCase()).limit(1).get();
    if (!existing.empty) {
      return { success: true, alreadySubscribed: true }; // Don't reveal if already subscribed
    }

    await subscribersRef.add({
      email: email.toLowerCase(),
      source: 'website',
      status: 'active',
      ...(Object.keys(cleanAttribution).length > 0 ? { attribution: cleanAttribution } : {}),
      subscribedAt: FieldValue.serverTimestamp(),
      welcomeSent: false,
      drip1Sent: false,
      drip2Sent: false,
      drip3Sent: false,
    });

    return { success: true, alreadySubscribed: false };
  } catch (error) {
    console.error('Error subscribing email:', error);
    return { success: false, error: 'Failed to subscribe. Please try again.' };
  }
}

export async function unsubscribeEmailAdmin(email: string): Promise<{ success: boolean }> {
  try {
    const subscribersRef = getDb().collection('email_subscribers');
    const snapshot = await subscribersRef.where('email', '==', email.toLowerCase()).limit(1).get();
    
    if (!snapshot.empty) {
      await snapshot.docs[0].ref.update({
        status: 'unsubscribed',
        unsubscribedAt: FieldValue.serverTimestamp(),
      });
    }
    
    return { success: true };
  } catch (error) {
    console.error('Error unsubscribing:', error);
    return { success: true };
  }
}

// --- Overnight Edge Data Functions ---

export interface Stock {
  id: string;
  company_name: string;
}

export interface Winner {
  ticker: string;
  option_type: string;
  weighted_score?: number;
  strike_price: number;
  expiration_date: string | Date;
  outlook_signal: string;
}

export interface PerformanceSignal {
  ticker: string;
  option_type?: string;
  strike_price: number;
  percent_gain: number;
}

/**
 * @deprecated functionality removed
 */
export async function getWinnersDashboardAdmin(): Promise<Winner[]> {
  return [];
}

/**
 * @deprecated functionality removed
 */
export async function getPerformanceSignals(sort: 'asc' | 'desc', limit: number): Promise<PerformanceSignal[]> {
  return [];
}

export interface OvernightSignal {
  id: string;
  ticker: string;
  scan_date: string;
  direction: string; // "BULLISH" | "BEARISH" (stored uppercase in Firestore)
  // Scores
  overnight_score: number;
  contract_score?: number;
  // Price & Flow
  underlying_price?: number;
  price_change_pct?: number;
  call_dollar_volume?: number;
  put_dollar_volume?: number;
  call_uoa_depth?: number;
  put_uoa_depth?: number;
  call_active_strikes?: number;
  put_active_strikes?: number;
  // Contract
  recommended_contract?: string;
  recommended_strike?: number;
  recommended_expiration?: string;
  recommended_mid_price?: number;
  recommended_delta?: number;
  // Enrichment
  thesis?: string;
  news_summary?: string;
  catalyst_score?: number;
  catalyst_type?: string;
  key_headline?: string;
  flow_intent?: string;
  flow_intent_reasoning?: string;
  // Technicals
  support?: number;
  resistance?: number;
  high_52w?: number;
  low_52w?: number;
  sma_50?: number;
  sma_200?: number;
  rsi_14?: number;
  risk_reward_ratio?: number;
  // Premium Signals
  is_premium_signal?: boolean;
  premium_score?: number;
  premium_hedge?: boolean;
  premium_high_rr?: boolean;
  premium_bull_flow?: boolean;
  premium_high_atr?: boolean;
  premium_bear_flow?: boolean;
  // Sector / industry (SIC-mapped at scan time) — used for same-sector
  // related-signals matching. May be undefined on pre-2026-06 docs.
  sector?: string;
  industry?: string;
  // Meta
  enriched_at?: any;
  updated_at?: any;
  seoMetadata?: {
    seoTitle?: string;
    seoDescription?: string;
    keywords?: string[];
  };
}

export interface OvernightSummary {
  scan_date: string;
  /** Set at read time when the summary is served for a later calendar date
   *  than its scan_date (weekend/holiday gap); absent otherwise. */
  underlying_scan_date?: string;
  total_signals: number;
  bullish_count: number;
  bearish_count: number;
  top_bullish: string[];
  top_bearish: string[];
  top_themes: string[];
  headline: string;
  market_narrative: string;
  generated_at: any;
  title?: string; // Added title optional field
  report_date?: string; // Date of the Daily Report publication
}

export interface DailyReport {
  scan_date: string;
  title: string;
  content: string;
  total_signals: number;
  bullish_count: number;
  bearish_count: number;
  underlying_scan_date?: string;
  seoMetadata?: {
    seoTitle?: string;
    seoDescription?: string;
    keywords?: string[];
  };
}

/** Canonical source of truth for "what did GammaRips pick today," written
 *  atomically by signal-notifier at ~09:50 ET (just before the 10:00 entry) in Firestore todays_pick/{scan_date}.
 *  Readers MUST NOT re-apply filters — this doc IS the answer. See
 *  docs/TRADING-STRATEGY.md "Publication timing" and
 *  docs/EXEC-PLANS/2026-04-20-v5-3-surface-and-monetization.md Phase 1.0. */
export interface TodaysPick {
  scan_date: string;
  decided_at: any; // Firestore Timestamp
  effective_at: string | null; // ISO8601 at 10:00 ET day+1 when pick is present
  has_pick: boolean;
  skip_reason:
    | 'no_candidates_passed_gates'
    | 'regime_fail_closed'
    | 'vix_backwardation'
    | 'earnings_overlap_all_candidates'
    | 'earnings_calendar_unavailable'
    // V6 tournament fail-closed reasons (signal-judge errored / off-set / all-leakage)
    | 'v5_4_unavailable'
    | 'v5_4_out_of_set'
    | 'v5_4_mass_leakage'
    // Markets closed (NYSE holiday / non-trading day) — engine stands down, no email.
    | 'market_holiday'
    | null;
  ticker?: string;
  direction?: 'BULLISH' | 'BEARISH';
  recommended_contract?: string;
  recommended_strike?: number;
  recommended_expiration?: string;
  recommended_mid_price?: number; // overnight scan-time mark — fallback only (2026-06-30)
  recommended_dte?: number;
  // Fresh entry-day (~09:50 ET) mark + fair-value limit, published post-selection
  // (2026-06-30, signal-notifier). Display only; never re-enters selection.
  // entry_mark is null when the live mark couldn't be fetched
  // (entry_mark_source === 'unavailable') — render falls back to recommended_mid_price.
  entry_mark?: number | null;
  entry_mark_asof?: string | null; // ISO8601 of the last printed trade
  entry_mark_source?: 'last_trade' | 'day_close' | 'unavailable';
  entry_mark_stale?: boolean; // last trade older than ~15 min
  limit_entry_price?: number | null; // suggested marketable BUY limit
  do_not_chase_above?: number | null; // hard cap — skip if it ran past this
  limit_good_til?: string; // e.g. "10:15 ET"
  display_target_price?: number | null; // +40% off the mark (V7.1 GIGO reference)
  display_stop_price?: number | null; // -30% off the mark (V7.1 GIGO reference)
  entry_bracket_basis?: string; // "live_entry_day_mark"
  overnight_score?: number;
  vol_oi_ratio?: number;
  moneyness_pct?: number;
  call_dollar_volume?: number;
  put_dollar_volume?: number;
  vix3m_at_enrich?: number;
  vix_now_at_decision?: number;
  policy_version: string;
  // V6 tournament provenance (key names retained from V5.4 for cohort continuity).
  // v5_4_confidence carries the bracket-consensus level: 3/3 brackets agree = "high", 2/3 = "med", 1/3 = "low".
  v5_4_confidence?: 'high' | 'med' | 'low' | string;
  v5_4_runner_up?: string;
  v5_4_justification?: string;
}

export async function getTodaysPick(scanDate: string): Promise<TodaysPick | null> {
  noStore();
  try {
    const docRef = getDb().collection('todays_pick').doc(scanDate);
    const docSnap = await docRef.get();
    if (!docSnap.exists) return null;
    return docSnap.data() as TodaysPick;
  } catch (error) {
    console.error(`Error fetching todays_pick for ${scanDate}:`, error);
    return null;
  }
}

/** Public live-cohort performance stats. Single source of truth at
 *  Firestore cohort_stats/current — written by signal-notifier once per
 *  daily cron run (compute_and_write_cohort_stats). Cohort starts
 *  2026-05-07 (post lit-audit reset). Webapp renders the five-tile
 *  social-proof row above the today's-pick card; visible to all users.
 *  See docs/EXEC-PLANS/2026-05-06-webapp-stats-and-deeplink-contract.md
 *  in gammarips-engine for the schema contract. */
export interface CohortStats {
  cohort_start: string;          // ISO date; currently "2026-05-07"
  policy_version: string;        // "V7_INTRADAY"
  as_of: any;                    // Firestore Timestamp
  trades_closed: number;
  trades_won: number;
  win_rate: number;              // 0.0–1.0 (multiply by 100 for %)
  total_invested_usd: number;
  total_pl_usd: number;
  roi_pct: number;               // decimal (multiply by 100 for %)
}

/** One fixed-edge histogram bucket of the full-life distribution. Labels are
 *  authored by win-tracker /pool_outcomes and rendered verbatim. */
export interface LifeBucket {
  label: string;
  n: number;
}

/** Pool-level aggregates of the full-life (surfaced -> expiration) surface —
 *  the scorecard-redesign centerpiece (2026-07-08). Aggregates only; the
 *  per-contract life paths never leave BigQuery on the free surface. */
export interface LifeDistributionAgg {
  sim_version: string;
  label: string;
  processed: number;            // expired rows examined (incl. exclusions)
  no_entry_excluded: number;    // no clean 10:00 ET fill — documented exclusion
  n_peak: number;               // contracts in the peak/trough distributions
  n_expiry: number;             // contracts with a hold-to-settlement mark
  first_scan_date: string | null;
  last_scan_date: string | null;
  peak_median: number | null;   // fractions (0.21 = +21%)
  peak_p75: number | null;
  peak_p90: number | null;
  trough_median: number | null; // negative fraction
  trough_p10: number | null;
  expiry_median: number | null;
  peak_ge_40: number;           // contracts whose life peak touched >= +40%
  peak_ge_100: number;          // ... >= +100%
  n_peak_day?: number;          // contracts with a peak-timing label
  peak_day_1_3?: number;        // peak hit on trading day 1-3 (1 = surfacing morning)
  peak_day_4_12?: number;       // ... day 4-12
  peak_day_13_plus?: number;    // ... day 13 or later
  peak_buckets: LifeBucket[];   // 7 fixed-edge buckets, ascending
  expiry_buckets: LifeBucket[]; // 7 fixed-edge buckets, ascending (loss -> gain)
}

/** Aggregates over the FULL labeled pool (enriched_option_outcomes), written
 *  daily by win-tracker's /pool_outcomes. Replaced the pick-cohort scorecard
 *  (owner call 2026-07-03). All return values are FRACTIONS (0.21 = +21%). */
export interface PoolOutcomes {
  life?: LifeDistributionAgg;
  contracts_total: number;
  scan_days: number;
  first_scan_date: string;       // ISO date
  last_scan_date: string;        // ISO date
  labeled_sameday: number;
  labeled_3d: number;
  with_opp_surface: number;
  bracket_avg_return: number;    // fraction; the honest NEGATIVE baseline
  bracket_win_rate: number;      // fraction 0-1
  bracket_3d_avg_return: number | null;
  bracket_3d_win_rate: number | null;
  opp_peak_median: number;       // fraction
  opp_peak_p75: number;
  opp_peak_p90: number;
  opp_trough_median: number;     // fraction (negative)
  opp_trough_p10: number;
  bracket_label: string;
  opp_label: string;
  updated_at: any;               // Firestore Timestamp
}

export async function getPoolOutcomes(): Promise<PoolOutcomes | null> {
  noStore();
  try {
    const docSnap = await getDb().collection('pool_outcomes').doc('current').get();
    if (!docSnap.exists) return null;
    return docSnap.data() as PoolOutcomes;
  } catch (error) {
    console.error('Error fetching pool_outcomes/current:', error);
    return null;
  }
}

export async function getCohortStats(): Promise<CohortStats | null> {
  noStore();
  try {
    const docRef = getDb().collection('cohort_stats').doc('current');
    const docSnap = await docRef.get();
    if (!docSnap.exists) return null;
    return docSnap.data() as CohortStats;
  } catch (error) {
    console.error('Error fetching cohort_stats/current:', error);
    return null;
  }
}

/** One closed paper-trade from the live cohort (V7.1 same-day exit), synced
 *  from BigQuery forward_paper_ledger by signal-notifier
 *  (compute_and_write_ledger_trades) into Firestore
 *  ledger_trades/{scan_date}_{ticker}. SAME cohort + fixed-dollar sizing
 *  as cohort_stats/current, so the scorecard table and aggregate tiles agree. */
export interface LedgerTrade {
  scan_date: string;
  ticker: string;
  direction: 'BULLISH' | 'BEARISH';
  recommended_contract: string;
  option_type: 'CALL' | 'PUT' | null;
  strike: number | null;
  expiration: string | null;       // ISO date
  dte: number | null;
  entry_date: string;              // ISO date
  entry_price: number;             // option premium per share at entry
  n_contracts?: number;            // contracts sized to ~$500 (min 1)
  exit_date: string;               // ISO date
  hold_days: number | null;
  exit_reason: string;             // TARGET | STOP | TIMEOUT | TRAIL | ...
  return_pct: number;              // decimal (multiply by 100 for %)
  capital_usd: number;             // "Invested" — n_contracts * entry_price * 100
  exit_value_usd?: number;         // "Exit Value" — capital_usd * (1 + return_pct)
  pl_usd: number;                  // "Profit" — capital_usd * return_pct
  policy_gate: string;
}

export async function getLedgerTrades(limit: number = 100): Promise<LedgerTrade[]> {
  noStore();
  try {
    const snapshot = await getDb()
      .collection('ledger_trades')
      .orderBy('entry_date', 'desc')
      .limit(limit)
      .get();
    return snapshot.docs.map((d) => d.data() as LedgerTrade);
  } catch (error) {
    console.error('Error fetching ledger_trades:', error);
    return [];
  }
}

export async function getLatestTodaysPick(): Promise<TodaysPick | null> {
  noStore();
  try {
    const snapshot = await getDb()
      .collection('todays_pick')
      .orderBy('scan_date', 'desc')
      .limit(1)
      .get();
    if (snapshot.empty) return null;
    return snapshot.docs[0].data() as TodaysPick;
  } catch (error) {
    console.error('Error fetching latest todays_pick:', error);
    return null;
  }
}

export async function getDailyReport(date: string): Promise<DailyReport | null> {
  noStore();
  try {
    const docRef = getDb().collection('daily_reports').doc(date);
    const docSnap = await docRef.get();
    if (!docSnap.exists) return null;
    return docSnap.data() as DailyReport;
  } catch (error) {
    console.error(`Error fetching daily report for ${date}:`, error);
    return null;
  }
}

export async function getAllDailyReports(limit: number = 30): Promise<DailyReport[]> {
  noStore();
  try {
    const snapshot = await getDb().collection('daily_reports')
      .orderBy('scan_date', 'desc')
      .limit(limit)
      .get();
    
    return snapshot.docs.map(doc => doc.data() as DailyReport);
  } catch (error) {
    console.error('Error fetching daily reports:', error);
    return [];
  }
}

/** The reports immediately newer and older than `scanDate`.
 *
 *  Replaces "fetch the last N reports, then findIndex". That approach silently
 *  broke the prev/next chain outside its window: a report older than the Nth
 *  most recent got idx === -1, both neighbours resolved to null, and the crawl
 *  path dead-ended precisely at the archive it was meant to reach. Two limit-1
 *  queries are O(1) in archive size, so the chain cannot break as it grows.
 *
 *  Both queries order by the same field they filter on, so no composite index
 *  is required. */
export async function getAdjacentReports(
  scanDate: string
): Promise<{ newer: DailyReport | null; older: DailyReport | null }> {
  noStore();
  try {
    const reports = getDb().collection('daily_reports');
    const [newerSnap, olderSnap] = await Promise.all([
      reports.where('scan_date', '>', scanDate).orderBy('scan_date', 'asc').limit(1).get(),
      reports.where('scan_date', '<', scanDate).orderBy('scan_date', 'desc').limit(1).get(),
    ]);
    return {
      newer: newerSnap.empty ? null : (newerSnap.docs[0].data() as DailyReport),
      older: olderSnap.empty ? null : (olderSnap.docs[0].data() as DailyReport),
    };
  } catch (error) {
    console.error(`Error fetching adjacent reports for ${scanDate}:`, error);
    return { newer: null, older: null };
  }
}

export async function getAllOvernightSummaries(limit: number = 30): Promise<OvernightSummary[]> {
  noStore();
  try {
    const snapshot = await getDb().collection('daily_reports')
      .orderBy('scan_date', 'desc')
      .limit(limit)
      .get();
      
    const summaries = await Promise.all(snapshot.docs.map(async doc => {
        const reportData = doc.data() as DailyReport & { underlying_scan_date?: string };
        const summaryScanDate = reportData.scan_date;
        
        try {
            const summaryDoc = await getDb().collection('overnight_summaries').doc(summaryScanDate).get();
            if (summaryDoc.exists) {
                const data = summaryDoc.data() as OvernightSummary;
                data.headline = reportData.title;
                data.title = reportData.title;
                data.report_date = reportData.scan_date;
                return data; 
            }
        } catch (e) {
            console.error(`Error fetching summary for ${summaryScanDate}:`, e);
        }
        
        return null;
    }));
    
    return summaries.filter((s): s is OvernightSummary => s !== null);
  } catch (error) {
    console.error('Error fetching overnight summaries:', error);
    return [];
  }
}

export async function getOvernightSummary(scanDate: string): Promise<OvernightSummary | null> {
  noStore();
  try {
    const docRef = getDb().collection('overnight_summaries').doc(scanDate);
    const docSnap = await docRef.get();
    if (!docSnap.exists) return null;
    return docSnap.data() as OvernightSummary;
  } catch (error) {
    console.error(`Error fetching summary for ${scanDate}:`, error);
    return null;
  }
}

export async function getLatestOvernightSummary(): Promise<OvernightSummary | null> {
  noStore();
  try {
    const reportSnapshot = await getDb().collection('daily_reports')
      .orderBy('scan_date', 'desc')
      .limit(5)
      .get();
      
    if (reportSnapshot.empty) return null;

    for (const doc of reportSnapshot.docs) {
      const reportData = doc.data() as DailyReport & { underlying_scan_date?: string };
      const summaryScanDate = reportData.scan_date;
      
      try {
        const summaryDoc = await getDb().collection('overnight_summaries').doc(summaryScanDate).get();
        if (summaryDoc.exists) {
          const data = summaryDoc.data() as OvernightSummary;
          data.headline = reportData.title;
          data.title = reportData.title;
          data.report_date = reportData.scan_date;
          return data;
        }
      } catch (e) {
        console.error(`Error fetching summary for ${summaryScanDate}:`, e);
      }
    }

    return null;
  } catch (error) {
    console.error('Error fetching overnight summary:', error);
    return null;
  }
}

export async function getOvernightSignals(
  scanDate: string,
  direction: 'bull' | 'bear',
  offset: number = 0,
  limit: number = 20
): Promise<OvernightSignal[]> {
  noStore();
  try {
    const dirValue = direction === 'bull' ? 'BULLISH' : 'BEARISH';
    const snapshot = await getDb().collection('overnight_signals')
      .where('scan_date', '==', scanDate)
      .where('direction', '==', dirValue)
      .orderBy('overnight_score', 'desc')
      .offset(offset)
      .limit(limit)
      .get();

    return snapshot.docs.map(doc => {
      const data = doc.data();
      return { 
        id: doc.id, 
        ...data,
        enriched_at: data.enriched_at?.toDate?.().toISOString() || data.enriched_at || null,
        updated_at: data.updated_at?.toDate?.().toISOString() || data.updated_at || null,
      } as OvernightSignal;
    });
  } catch (error) {
    console.error('Error fetching overnight signals:', error);
    return [];
  }
}

export async function getSignalByTicker(scanDate: string, ticker: string): Promise<OvernightSignal | null> {
  noStore();
  try {
    const docRef = getDb().collection('overnight_signals').doc(`${scanDate}_${ticker}`);
    const docSnap = await docRef.get();
    if (!docSnap.exists) return null;
    
    const data = docSnap.data() as any;
    return {
      id: docSnap.id,
      ...data,
      enriched_at: data.enriched_at?.toDate?.().toISOString() || data.enriched_at || null,
      updated_at: data.updated_at?.toDate?.().toISOString() || data.updated_at || null,
    } as OvernightSignal;
  } catch (error) {
    console.error(`Error fetching signal for ${ticker}:`, error);
    return null;
  }
}

/**
 * Most-recent signal doc for a ticker across ALL scans. The detail page keys
 * off the latest scan_date, so a ticker that isn't in today's scan would 404
 * even though it ranks/gets clicks (orphaned historical pages). This lets the
 * page fall back to the last scan that contained the ticker. Single `ticker`
 * equality → auto single-field index; sort in memory to avoid a composite.
 */
export async function getMostRecentSignalForTicker(ticker: string): Promise<OvernightSignal | null> {
  noStore();
  try {
    const snapshot = await getDb().collection('overnight_signals')
      .where('ticker', '==', ticker.toUpperCase())
      .limit(60)
      .get();
    if (snapshot.empty) return null;
    const docs = snapshot.docs.map(doc => {
      const data = doc.data();
      return {
        id: doc.id,
        ...data,
        enriched_at: data.enriched_at?.toDate?.().toISOString() || data.enriched_at || null,
        updated_at: data.updated_at?.toDate?.().toISOString() || data.updated_at || null,
      } as OvernightSignal;
    });
    docs.sort((a, b) => (b.scan_date || '').localeCompare(a.scan_date || ''));
    return docs[0];
  } catch (error) {
    console.error(`Error fetching most-recent signal for ${ticker}:`, error);
    return null;
  }
}

/**
 * Top signals from recent PAST scans (excluding `excludeDate`), deduped by
 * ticker. Powers the "Recent Signals" section on the /signals index so that
 * detail pages stay one click from a high-priority hub instead of going
 * orphan the day after their scan.
 */
export async function getRecentSignals(
  excludeDate: string,
  days: number = 4,
  perDate: number = 6
): Promise<OvernightSignal[]> {
  noStore();
  try {
    const reports = await getAllDailyReports(days + 6);
    const dates = Array.from(new Set(reports.map(r => r.scan_date)))
      .filter(d => d && d !== excludeDate)
      .slice(0, days);
    const seen = new Set<string>();
    const out: OvernightSignal[] = [];
    for (const date of dates) {
      const [bull, bear] = await Promise.all([
        getOvernightSignals(date, 'bull', 0, perDate),
        getOvernightSignals(date, 'bear', 0, perDate),
      ]);
      const combined = [...bull, ...bear].sort(
        (a, b) => (b.overnight_score || 0) - (a.overnight_score || 0)
      );
      for (const s of combined) {
        if (seen.has(s.ticker)) continue;
        seen.add(s.ticker);
        out.push(s);
      }
    }
    return out;
  } catch (error) {
    console.error('Error fetching recent signals:', error);
    return [];
  }
}

/**
 * Distinct tickers (with the most recent scan_date that contained them),
 * newest-first. The /signals/:ticker pages are our largest indexable inventory.
 *
 * Two consumers, two windows (design changed 2026-07-07):
 * - sitemap.ts passes `sinceDate` (~90 days): GSC showed Google crawling the
 *   full multi-thousand-page tail from the sitemap and declining it
 *   ("Crawled - currently not indexed", 1,962 pages) — a giant sitemap of
 *   thin historical pages dilutes crawl priority on a low-authority domain.
 *   The sitemap is a priority hint, not an inventory list.
 * - /signals/archive calls it unfiltered: the FULL inventory stays one
 *   internal link from a hub page, so older pages remain live, indexable,
 *   and discoverable through real links rather than sitemap-only orphans.
 * Every indexable detail page is therefore reachable via sitemap OR the
 * archive hub (the route 404s any ticker with no doc, so archive == the
 * complete set of pages that resolve).
 *
 * Efficiency: a single bounded query (`maxDocs`, default 6000) ordered by
 * scan_date desc — first-seen-per-ticker is therefore the most recent scan, so
 * no in-memory date compare is needed. `sinceDate` is a range filter on the
 * same field as the orderBy (no composite index needed). Resilience: the
 * try/catch returns [] on any failure so the sitemap build never blocks.
 */
export async function getSignalTickersForSitemap(
  maxDocs: number = 6000,
  sinceDate?: string
): Promise<Array<{ ticker: string; scanDate: string }>> {
  noStore();
  try {
    let query = getDb().collection('overnight_signals')
      .orderBy('scan_date', 'desc');
    if (sinceDate) query = query.where('scan_date', '>=', sinceDate);
    const snapshot = await query
      .limit(maxDocs)
      .get();
    const seen = new Map<string, string>(); // ticker -> most-recent scanDate (first seen wins)
    for (const doc of snapshot.docs) {
      const data = doc.data();
      const ticker = data.ticker;
      if (ticker && !seen.has(ticker)) seen.set(ticker, data.scan_date || '');
    }
    return Array.from(seen.entries()).map(([ticker, scanDate]) => ({ ticker, scanDate }));
  } catch (error) {
    console.error('Error building sitemap ticker list:', error);
    return [];
  }
}

/**
 * Sibling signals from the SAME scan and direction as a given ticker — powers
 * the "More flow that day" related block on signal detail pages. Builds a
 * dense intra-/signals link mesh. Same-direction is the base set; when a
 * `sector` is supplied, same-sector siblings are ranked to the top (the rest
 * fill the remainder). Falls back to direction-only on sector-less docs.
 */
export async function getRelatedSignals(
  scanDate: string,
  ticker: string,
  direction: string,
  limit: number = 5,
  sector?: string | null
): Promise<OvernightSignal[]> {
  noStore();
  try {
    const dir = direction === 'BULLISH' ? 'bull' : 'bear';
    const pool = (await getOvernightSignals(scanDate, dir, 0, 50))
      .filter(s => s.ticker !== ticker.toUpperCase());
    if (sector) {
      const sameSector = pool.filter(s => s.sector && s.sector === sector);
      const others = pool.filter(s => !(s.sector && s.sector === sector));
      return [...sameSector, ...others].slice(0, limit);
    }
    return pool.slice(0, limit);
  } catch (error) {
    console.error('Error fetching related signals:', error);
    return [];
  }
}

export async function getAppStatusAdmin(): Promise<{ isUpdating: boolean }> {
  noStore();
  try {
    const docRef = getDb().collection('app_config').doc('status');
    const docSnap = await docRef.get();
    if (docSnap.exists) {
      return { isUpdating: docSnap.data()?.isUpdating === true };
    }
    // Default to not updating if the document doesn't exist
    return { isUpdating: false };
  } catch (error) {
    console.error('Error fetching app status:', error);
    // Default to not updating in case of error to prevent locking out users
    return { isUpdating: false };
  }
}

export async function saveFeedbackAdmin(
  message: string,
  replyToEmail: string,
  user: { uid: string; email: string | null } | null
): Promise<{ trackingId: string }> {
  try {
    const trackingId = `PS-${randomUUID().split('-')[0].toUpperCase()}`;
    await getDb().collection("feedback").add({
      message,
      replyToEmail,
      user,
      trackingId,
      status: 'new',
      createdAt: FieldValue.serverTimestamp(),
    });
    return { trackingId };
  } catch (error) {
    console.error("Error writing feedback to Firestore with Admin SDK: ", error);
    throw new Error("Could not save feedback to the database.");
  }
}

export async function saveCancellationFeedbackAdmin(uid: string, feedback: string): Promise<void> {
    try {
        await getDb().collection("cancellation_feedback").add({
            uid,
            feedback,
            submittedAt: FieldValue.serverTimestamp(),
        });
    } catch (error) {
        console.error("Error writing cancellation feedback to Firestore with Admin SDK: ", error);
        throw new Error("Could not save cancellation feedback.");
    }
}

// Admin version of user management functions
export async function getOrCreateUserAdmin(
  uid: string,
  isAnonymous: boolean = false,
  displayName?: string,
  email?: string,
  stripeCustomerId?: string
): Promise<DbUser> {
  const userRef = getDb().collection('users').doc(uid);
  const userSnap = await userRef.get();

  if (userSnap.exists) {
    const userData = userSnap.data() as DbUser;
    if (!userData.stripeCustomerId && stripeCustomerId) {
      await userRef.set({ stripeCustomerId }, { merge: true });
      return { ...userData, stripeCustomerId };
    }
    return userData;
  }

  const newUser: DbUser = {
    uid,
    email: email ?? null,
    displayName: displayName ?? null,
    isAnonymous,
    // Default to false. Stripe webhook flips this to true on customer.subscription.created.
    isSubscribed: false,
    usageCount: 0,
    createdAt: FieldValue.serverTimestamp(),
    stripeCustomerId: stripeCustomerId ?? null,
  };

  await userRef.set(newUser);

  // Fire signup welcome for non-anonymous users with a real email. Failure
  // must not block account creation — log and continue.
  if (!isAnonymous && email) {
    try {
      await sendSignupWelcomeEmail({
        to: email,
        name: displayName || email.split('@')[0],
      });
      console.log(`Sent signup welcome to ${email}`);
    } catch (err) {
      console.error(`Failed to send signup welcome to ${email}:`, err);
    }
  }

  return newUser;
}

export async function getEligibleEmailRecipientsAdmin(): Promise<DbUser[]> {
    const allUsers: DbUser[] = [];
    try {
        const snapshot = await getDb().collection('users').get();
        if (snapshot.empty) {
            return [];
        }

        snapshot.forEach(doc => {
            const user = doc.data() as DbUser;
            if (user.email) { // Only include users with an email
                allUsers.push(user);
            }
        });

    } catch (error) {
        console.error('Error fetching all email recipients:', error);
    }
    return allUsers;
}


// Strict-tuple paid filter: plan == 'pro' AND subscriptionStatus == 'active' AND stripeSubscriptionId set.
// Firestore can't compose `!= null` cleanly in a compound query, so we filter the
// stripeSubscriptionId presence check in-memory after the indexed query.
export async function getSubscribedUsersAdmin(): Promise<DbUser[]> {
    const subscribedUsers: DbUser[] = [];
    try {
        const snapshot = await getDb()
            .collection('users')
            .where('plan', '==', 'pro')
            .where('subscriptionStatus', '==', 'active')
            .get();
        if (snapshot.empty) {
            console.log('No subscribed users found.');
            return [];
        }
        snapshot.forEach(doc => {
            const userData = doc.data() as DbUser & { stripeSubscriptionId?: string | null };
            // Defense-in-depth: require a real Stripe subscription id, not null/empty.
            if (userData.email && userData.stripeSubscriptionId) {
                subscribedUsers.push(userData);
            }
        });
    } catch (error) {
        console.error('Error fetching subscribed users:', error);
        // Return empty array in case of error to avoid stopping the process
        return [];
    }
    return subscribedUsers;
}

export async function incrementUserUsageAdmin(uid: string) {
  const userRef = getDb().collection('users').doc(uid);
  
  try {
    await getDb().runTransaction(async (transaction) => {
      const userDoc = await transaction.get(userRef);
      if (!userDoc.exists) {
        return;
      }

      const userData = userDoc.data() as DbUser;
      
      const updates: any = {
          usageCount: FieldValue.increment(1),
          lastActiveAt: FieldValue.serverTimestamp(),
      };

      transaction.update(userRef, updates);
    });
  } catch (error) {
    console.error(`Failed to increment usage for user ${uid}:`, error);
  }
}

export async function setUserSubscriptionStatusAdmin(
  uid: string,
  isSubscribed: boolean,
  currentPeriodEnd?: number,
  plan?: 'free' | 'pro'
) {
  const userRef = getDb().collection('users').doc(uid);
  
  let updates: any = { isSubscribed };

  if (plan) {
      updates.plan = plan;
  }

  if (isSubscribed && currentPeriodEnd) {
      // Add a grace period of 2 days to avoid race conditions with renewals
      const proUntilDate = new Date((currentPeriodEnd * 1000) + (2 * 24 * 60 * 60 * 1000));
      updates.proUntil = Timestamp.fromDate(proUntilDate);
  } else if (!isSubscribed) {
      // If subscription is not active (cancelled, unpaid, deleted), revoke access immediately
      // by removing the proUntil field.
      updates.proUntil = FieldValue.delete();
      updates.plan = 'free'; // Downgrade to free
  }

  await userRef.set(updates, { merge: true });
}

export async function getUserByStripeCustomerIdAdmin(stripeCustomerId: string): Promise<DbUser | null> {
    const usersRef = getDb().collection('users');
    const q = await usersRef.where('stripeCustomerId', '==', stripeCustomerId).limit(1).get();

    if (!q.empty) {
        return q.docs[0].data() as DbUser;
    }
    return null;
}

// ---------------------------------------------------------------------------
// MCP API key lifecycle
// ---------------------------------------------------------------------------
//
// The gammarips-mcp server (separate repo) authenticates by SHA-256-hashing the
// bearer key and reading `mcp_api_keys/{hash}` -> {uid, tier, status}. It grants
// `pro` ONLY on status=='active' AND tier=='pro'. This webapp OWNS writes to
// that collection; the MCP only reads it. We mirror the (non-secret) key hash +
// prefix onto the user doc so the Stripe webhook can revoke by hash with no
// query, and /account can show the key's prefix + created date.

const MCP_KEYS_COLLECTION = 'mcp_api_keys';

/**
 * REAL paid entitlement for issuing an MCP key. Deliberately independent of the
 * site-wide FREE_MODE flag: the human UI may be free, but MCP access is the paid
 * product, so a key is only issued to a genuinely subscribed / trialing /
 * founder user.
 */
export function isUserMcpEntitledAdmin(user: DbUser): boolean {
    if (user.subscriptionStatus === 'founder_lifetime') return true;
    // A live trial IS entitled (it's a trial OF the paid product). Honor the
    // Stripe status directly so a subscription.updated event that transiently
    // clears isSubscribed/proUntil mid-trial can't lock a trial user out.
    if (user.subscriptionStatus === 'trialing') return true;
    // isSubscribed alone is NOT sufficient: legacy pre-Stripe grants (e.g.
    // ProfitScout-era 'warroom' accounts) carry isSubscribed=true with no
    // Stripe subscription and must not mint keys for the paid product.
    if (user.isSubscribed === true && user.stripeSubscriptionId) return true;
    const proUntil = (user as any).proUntil;
    if (proUntil && typeof proUntil.toDate === 'function' && proUntil.toDate() > new Date()) {
        return true;
    }
    return false;
}

async function revokeKeyHashAdmin(keyHash: string, reason: string): Promise<void> {
    await getDb().collection(MCP_KEYS_COLLECTION).doc(keyHash).set(
        {
            status: 'revoked',
            revokedAt: FieldValue.serverTimestamp(),
            revokedReason: reason,
        },
        { merge: true }
    );
}

/**
 * Mint a new MCP key for a user (enforcing one active key per user — any prior
 * active key is revoked first). Returns the RAW key ONCE; only its hash is
 * stored. Caller MUST have verified entitlement.
 */
export async function provisionMcpKeyAdmin(
    uid: string
): Promise<{ rawKey: string; keyPrefix: string; createdAtISO: string }> {
    const { generateRawKey, hashKey, keyPrefixOf } = await import('./mcp-keys');
    const db = getDb();
    const userRef = db.collection('users').doc(uid);
    const userSnap = await userRef.get();
    const existing = userSnap.exists ? (userSnap.data() as DbUser) : null;

    // Revoke any prior active key so a user always has exactly one live key.
    if (existing?.mcpKeyHash && existing.mcpKeyStatus === 'active') {
        await revokeKeyHashAdmin(existing.mcpKeyHash, 'rotated');
    }

    const rawKey = generateRawKey();
    const keyHash = hashKey(rawKey);
    const keyPrefix = keyPrefixOf(rawKey);

    await db.collection(MCP_KEYS_COLLECTION).doc(keyHash).set({
        uid,
        tier: 'pro',
        status: 'active',
        keyPrefix,
        source: 'account_self_serve',
        createdAt: FieldValue.serverTimestamp(),
    });

    await userRef.set(
        {
            mcpKeyHash: keyHash,
            mcpKeyPrefix: keyPrefix,
            mcpKeyStatus: 'active',
            mcpKeyCreatedAt: FieldValue.serverTimestamp(),
        },
        { merge: true }
    );

    return { rawKey, keyPrefix, createdAtISO: new Date().toISOString() };
}

/**
 * Revoke every active MCP key belonging to a user. Idempotent. Returns the
 * number of keys revoked. Uses the mirrored hash for the fast path plus a
 * uid query to sweep any stragglers.
 */
export async function revokeMcpKeysForUserAdmin(uid: string, reason: string): Promise<number> {
    const db = getDb();
    const userRef = db.collection('users').doc(uid);
    const revoked = new Set<string>();

    const userSnap = await userRef.get();
    const existing = userSnap.exists ? (userSnap.data() as DbUser) : null;
    if (existing?.mcpKeyHash && existing.mcpKeyStatus === 'active') {
        await revokeKeyHashAdmin(existing.mcpKeyHash, reason);
        revoked.add(existing.mcpKeyHash);
    }

    // Sweep any active keys for this uid not reflected in the mirror (uid is
    // single-field auto-indexed; status filtered in memory to avoid needing a
    // composite index).
    const q = await db.collection(MCP_KEYS_COLLECTION).where('uid', '==', uid).get();
    for (const doc of q.docs) {
        if (doc.data().status === 'active' && !revoked.has(doc.id)) {
            await revokeKeyHashAdmin(doc.id, reason);
            revoked.add(doc.id);
        }
    }

    if (existing) {
        await userRef.set({ mcpKeyStatus: 'revoked' }, { merge: true });
    }
    return revoked.size;
}

export async function getMcpKeyMetaAdmin(
    uid: string
): Promise<{ hasActiveKey: boolean; keyPrefix: string | null; createdAtISO: string | null }> {
    const userSnap = await getDb().collection('users').doc(uid).get();
    if (!userSnap.exists) return { hasActiveKey: false, keyPrefix: null, createdAtISO: null };
    const u = userSnap.data() as DbUser;
    const createdAt = (u as any).mcpKeyCreatedAt;
    return {
        hasActiveKey: u.mcpKeyStatus === 'active' && !!u.mcpKeyHash,
        keyPrefix: u.mcpKeyPrefix ?? null,
        createdAtISO:
            createdAt && typeof createdAt.toDate === 'function'
                ? createdAt.toDate().toISOString()
                : null,
    };
}

/** All currently-active MCP keys, for the reconciliation cron. */
export async function listActiveMcpKeysAdmin(): Promise<Array<{ keyHash: string; uid: string }>> {
    const q = await getDb().collection(MCP_KEYS_COLLECTION).where('status', '==', 'active').get();
    return q.docs.map((d) => ({ keyHash: d.id, uid: d.data().uid as string }));
}

/** Read-only user fetch by uid (does NOT create — unlike getOrCreateUserAdmin). */
export async function getUserAdmin(uid: string): Promise<DbUser | null> {
    const snap = await getDb().collection('users').doc(uid).get();
    return snap.exists ? (snap.data() as DbUser) : null;
}

// FirebaseFirestore.DocumentData → BlogPost. Reads the producer's snake_case
// fields and normalizes the published_at Timestamp to an ISO string.
function mapBlogPost(id: string, data: FirebaseFirestore.DocumentData): BlogPost {
  let publishedAt = '';
  const ts = data.published_at;
  if (ts instanceof Timestamp) {
    publishedAt = ts.toDate().toISOString();
  } else if (typeof ts === 'string') {
    publishedAt = ts;
  }

  let updatedAt: string | undefined;
  const uts = data.updated_at;
  if (uts instanceof Timestamp) {
    updatedAt = uts.toDate().toISOString();
  } else if (typeof uts === 'string' && uts.length > 0) {
    updatedAt = uts;
  }

  return {
    slug: data.slug || id,
    title: data.title || 'Untitled',
    description: data.description || '',
    markdown: data.markdown || '',
    keywords: data.keywords || [],
    cta: data.cta || 'webapp_visit',
    readingTimeMin: data.reading_time_min || 0,
    publishedAt,
    ...(updatedAt ? { updatedAt } : {}),
  };
}

export async function getBlogPostsAdmin(): Promise<BlogPost[]> {
  try {
    // Read the whole (small) collection and filter/sort in memory so we don't
    // depend on a composite (status, published_at) index existing.
    const snapshot = await getDb().collection('blog_posts').get();
    const posts: BlogPost[] = [];
    snapshot.forEach(doc => {
      const data = doc.data();
      if (data.status !== 'published') return;
      posts.push(mapBlogPost(doc.id, data));
    });
    posts.sort((a, b) => b.publishedAt.localeCompare(a.publishedAt));
    return posts;
  } catch (error) {
    console.error("Error fetching blog posts:", error);
    return [];
  }
}

export async function getBlogPostAdmin(slug: string): Promise<BlogPost | null> {
  try {
    const docSnap = await getDb().collection('blog_posts').doc(slug).get();
    if (!docSnap.exists) return null;
    const data = docSnap.data();
    if (!data || data.status !== 'published') return null;
    return mapBlogPost(docSnap.id, data);
  } catch (error) {
    console.error(`Error fetching blog post ${slug}:`, error);
    return null;
  }
}

// --- Arena Debate Interfaces & Functions ---

export interface AgentPick {
  ticker: string;
  direction: string;   // bull / bear
  conviction: number;  // 1-10
  contract: string;
  reasoning: string;
  flow_intent?: string; // e.g. "hedging" or "directional"
}

export interface AgentAttack {
  target_agent: string;
  target_ticker: string;
  action: "attack" | "support";
  argument: string;
}

export interface AgentDefense {
  ticker: string;
  action: "hold" | "revise" | "drop";
  original_conviction: number;
  new_conviction: number;
  defense: string;
}

export interface ConsensusVote {
  agent: string;
  contract: string;
  conviction: number;
  reasoning: string;
}

export interface ConsensusObject {
  avg_conviction: number;
  consensus_level: string; // "majority", "unanimous", etc.
  direction: string;
  ticker: string;
  contract?: string; // Optional field for the specific contract
  total_agents: number;
  vote_count: number;
  votes: ConsensusVote[];
}

export interface ArenaDebate {
  scan_date: string;
  debate_id: string;
  started_at: string;
  completed_at: string; // Note: completed_at instead of finished_at
  signal_count: number; // Note: signal_count instead of signals_count
  agents: string[]; // Just IDs: ["grok", "gemini", "claude"]
  
  // Consensus is an array of objects in the schema
  consensus: ConsensusObject[];

  // Rounds are nested in a 'rounds' map
  rounds: {
    round1_picks: Record<string, AgentPick[]>;
    round2_attacks: Record<string, AgentAttack[]>;
    round3_defenses: Record<string, AgentDefense[]>; // Note: defenses plural
    round4_final: Record<string, AgentPick[]>;
  };
}

export async function getLatestArenaDebate(): Promise<ArenaDebate | null> {
  noStore();
  try {
    const snapshot = await getDb().collection("arena_debates")
      .orderBy("scan_date", "desc")
      .limit(1)
      .get();
    
    if (snapshot.empty) return null;
    return snapshot.docs[0].data() as ArenaDebate;
  } catch (error) {
    console.error('Error fetching latest arena debate:', error);
    return null;
  }
}

export async function getArenaDebateByDate(date: string): Promise<ArenaDebate | null> {
  noStore();
  try {
    const doc = await getDb().collection("arena_debates").doc(date).get();
    if (!doc.exists) return null;
    return doc.data() as ArenaDebate;
  } catch (error) {
    console.error(`Error fetching arena debate for ${date}:`, error);
    return null;
  }
}
