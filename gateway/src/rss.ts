import { decodeHtmlEntities } from './ssrf';

export type GsPaper = 'GS-I' | 'GS-II' | 'GS-III' | 'GS-IV' | 'Prelims' | 'Essay';

export interface FeedItem {
  id: string;
  title: string;
  summary: string;
  url: string;
  source: string;
  publishedAt: string;
  gsPaper: GsPaper;
  syllabusTopic: string;
  relevanceScore: number;
  seedKeywords: string[];
}

export interface TopicCluster {
  clusterId: string;
  canonicalTitle: string;
  gsPaper: GsPaper;
  syllabusTopic: string;
  relevanceScore: number;
  seedKeywords: string[];
  interlinks: string[];
  items: FeedItem[];
}

interface SyllabusRule {
  gsPaper: GsPaper;
  topic: string;
  frozenSeeds: string[];
}

/**
 * Frozen seed keywords matched with strict word boundaries (\b...\b)
 * so substrings like "ai" in "train" or "un" in "Sunday" never false-trigger.
 */
export const SYLLABUS_RULES: SyllabusRule[] = [
  {
    gsPaper: 'GS-II',
    topic: 'Polity, Constitution & Governance',
    frozenSeeds: [
      'supreme court',
      'constitution',
      'parliament',
      'governor',
      'election commission',
      'ordinance',
      'judiciary',
      'fundamental rights',
      'federalism',
      'tribunal',
      'law commission',
      'lok sabha',
      'rajya sabha',
      'bill',
    ],
  },
  {
    gsPaper: 'GS-II',
    topic: 'International Relations & Diplomacy',
    frozenSeeds: [
      'bilateral',
      'united nations',
      'brics',
      'quad',
      'g20',
      'asean',
      'treaty',
      'foreign policy',
      'mea',
      'indo-pacific',
      'diplomatic',
      'summit',
    ],
  },
  {
    gsPaper: 'GS-III',
    topic: 'Economy, Monetary Policy & Banking',
    frozenSeeds: [
      'rbi',
      'repo rate',
      'inflation',
      'monetary policy',
      'gdp',
      'fiscal',
      'sebi',
      'upi',
      'digital banking',
      'rupee',
      'union budget',
      'gst',
      'fdi',
      'msme',
      'banking',
    ],
  },
  {
    gsPaper: 'GS-III',
    topic: 'Environment, Climate & Biodiversity',
    frozenSeeds: [
      'climate change',
      'cop29',
      'cop30',
      'biodiversity',
      'carbon',
      'renewable energy',
      'green hydrogen',
      'wildlife',
      'forest',
      'wetland',
      'ramsar',
      'moefcc',
      'net zero',
    ],
  },
  {
    gsPaper: 'GS-III',
    topic: 'Science, Space, AI & Security',
    frozenSeeds: [
      'isro',
      'satellite',
      'artificial intelligence',
      'quantum',
      'cybersecurity',
      'semiconductor',
      'drdo',
      'defence',
      'biotech',
      'nuclear',
    ],
  },
  {
    gsPaper: 'GS-I',
    topic: 'History, Culture, Society & Geography',
    frozenSeeds: [
      'unesco',
      'archaeology',
      'monsoon',
      'cyclone',
      'earthquake',
      'tribal',
      'census',
      'urbanization',
      'gi tag',
      'heritage',
    ],
  },
  {
    gsPaper: 'GS-IV',
    topic: 'Ethics, Integrity & Public Probity',
    frozenSeeds: [
      'ethics',
      'transparency',
      'rti',
      'lokpal',
      'accountability',
      'citizen charter',
      'whistleblower',
      'public probity',
    ],
  },
];

const UPSC_SOURCES = [
  {
    name: 'PIB India (Official)',
    url: 'https://pib.gov.in/RssMain.aspx?ModId=6&Lang=1&Regid=3',
    defaultBoost: 2,
  },
  {
    name: 'PIB India (Policy Index)',
    url: 'https://news.google.com/rss/search?q=site:pib.gov.in&hl=en-IN&gl=IN&ceid=IN:en',
    defaultBoost: 2,
  },
  {
    name: 'RBI Press Releases',
    url: 'https://www.rbi.org.in/pressreleases_rss.xml',
    defaultBoost: 2,
  },
  {
    name: 'RBI Policy & Notifications',
    url: 'https://news.google.com/rss/search?q=site:rbi.org.in&hl=en-IN&gl=IN&ceid=IN:en',
    defaultBoost: 2,
  },
  {
    name: 'PRS Legislative Research',
    url: 'https://news.google.com/rss/search?q=site:prsindia.org&hl=en-IN&gl=IN&ceid=IN:en',
    defaultBoost: 2,
  },
  {
    name: 'MEA (External Affairs)',
    url: 'https://news.google.com/rss/search?q=site:mea.gov.in&hl=en-IN&gl=IN&ceid=IN:en',
    defaultBoost: 2,
  },
  {
    name: 'Supreme Court & India Code',
    url: 'https://news.google.com/rss/search?q=site:sci.gov.in+OR+site:indiacode.nic.in+OR+site:livelaw.in+Supreme+Court&hl=en-IN&gl=IN&ceid=IN:en',
    defaultBoost: 2,
  },
  {
    name: 'MoEFCC & ISRO',
    url: 'https://news.google.com/rss/search?q=site:moef.gov.in+OR+site:isro.gov.in&hl=en-IN&gl=IN&ceid=IN:en',
    defaultBoost: 2,
  },
  {
    name: 'NITI Aayog, MoSPI & CAG',
    url: 'https://news.google.com/rss/search?q=site:niti.gov.in+OR+site:mospi.gov.in+OR+site:cag.gov.in&hl=en-IN&gl=IN&ceid=IN:en',
    defaultBoost: 2,
  },
  {
    name: 'SEBI & Finance Ministry',
    url: 'https://news.google.com/rss/search?q=site:sebi.gov.in+OR+site:finmin.nic.in&hl=en-IN&gl=IN&ceid=IN:en',
    defaultBoost: 2,
  },
  {
    name: 'Andhra Pradesh Govt (APPSC)',
    url: 'https://news.google.com/rss/search?q=site:ap.gov.in+OR+%22Andhra+Pradesh%22+cabinet+OR+budget&hl=en-IN&gl=IN&ceid=IN:en',
    defaultBoost: 1,
  },
  {
    name: 'The Hindu / UPSC Policy',
    url: 'https://news.google.com/rss/search?q=site:thehindu.com+Supreme+Court+OR+RBI+OR+Parliament+OR+ISRO&hl=en-IN&gl=IN&ceid=IN:en',
    defaultBoost: 1,
  },
];

function escapeRegex(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function matchesWholeWord(haystack: string, phrase: string): boolean {
  const re = new RegExp(`\\b${escapeRegex(phrase)}\\b`, 'i');
  return re.test(haystack);
}

function extractTag(block: string, tag: string): string {
  const cdataRegex = new RegExp(`<${tag}[^>]*><!\\[CDATA\\[([\\s\\S]*?)\\]\\]><\\/${tag}>`, 'i');
  const cdataMatch = block.match(cdataRegex);
  if (cdataMatch) return cdataMatch[1].trim();

  const plainRegex = new RegExp(`<${tag}[^>]*>([\\s\\S]*?)<\\/${tag}>`, 'i');
  const plainMatch = block.match(plainRegex);
  return plainMatch ? plainMatch[1].trim() : '';
}

function cleanFeedText(raw: string): string {
  return decodeHtmlEntities(raw.replace(/<[^>]+>/g, ' '))
    .replace(/\s+/g, ' ')
    .trim();
}

export function classifyUpscTopic(
  title: string,
  summary: string,
  sourceBoost = 0
): {
  gsPaper: GsPaper;
  syllabusTopic: string;
  matchedSeeds: string[];
  relevanceScore: number;
} {
  const haystack = `${title} ${summary}`;
  let bestRule = SYLLABUS_RULES[0];
  let bestMatches: string[] = [];

  for (const rule of SYLLABUS_RULES) {
    const matches = rule.frozenSeeds.filter((seed) => matchesWholeWord(haystack, seed));
    if (matches.length > bestMatches.length) {
      bestMatches = matches;
      bestRule = rule;
    }
  }

  if (bestMatches.length === 0) {
    return {
      gsPaper: 'Prelims',
      syllabusTopic: 'General / Unmapped',
      matchedSeeds: [],
      relevanceScore: Math.min(4, 2 + sourceBoost),
    };
  }

  const baseScore = 5 + Math.min(3, bestMatches.length);
  const relevanceScore = Math.min(10, baseScore + sourceBoost);

  return {
    gsPaper: bestRule.gsPaper,
    syllabusTopic: bestRule.topic,
    matchedSeeds: bestMatches,
    relevanceScore,
  };
}

export function isWithinMaxAge(pubDateStr: string, maxAgeDays = 7, nowMs = Date.now()): boolean {
  const parsedMs = Date.parse(pubDateStr);
  if (!Number.isFinite(parsedMs)) return false;
  const ageMs = nowMs - parsedMs;
  if (ageMs < -24 * 60 * 60 * 1000) return false;
  return ageMs <= maxAgeDays * 24 * 60 * 60 * 1000;
}

export function parseRssXml(
  xml: string,
  sourceName: string,
  sourceBoost = 0,
  options: { maxAgeDays?: number; nowMs?: number } = {}
): FeedItem[] {
  const items: FeedItem[] = [];
  const maxAgeDays = options.maxAgeDays ?? 7;
  const nowMs = options.nowMs ?? Date.now();
  const itemMatches = xml.match(/<(item|entry)[\s>][\s\S]*?<\/\1>/gi) || [];

  for (const block of itemMatches.slice(0, 15)) {
    const rawTitle = extractTag(block, 'title');
    const title = cleanFeedText(rawTitle);
    if (!title || title.length < 10) continue;

    let url = extractTag(block, 'link');
    if (!url) {
      const hrefMatch = block.match(/<link[^>]+href=["']([^"']+)["']/i);
      url = hrefMatch ? hrefMatch[1] : '';
    }
    url = decodeHtmlEntities(url).trim();
    if (!url.startsWith('http')) continue;

    const pubDate = extractTag(block, 'pubDate') || extractTag(block, 'updated') || '';
    if (pubDate && !isWithinMaxAge(pubDate, maxAgeDays, nowMs)) {
      continue;
    }

    const rawDesc = extractTag(block, 'description') || extractTag(block, 'summary') || '';
    const summary = cleanFeedText(rawDesc).slice(0, 420);

    const classification = classifyUpscTopic(title, summary, sourceBoost);
    const id = `${sourceName.slice(0, 6).toLowerCase().replace(/[^a-z0-9]/g, '')}-${Math.abs(
      Array.from(url).reduce((acc, ch) => (acc * 31 + ch.charCodeAt(0)) | 0, 0)
    )}`;

    items.push({
      id,
      title,
      summary: summary || title,
      url,
      source: sourceName,
      publishedAt: pubDate || new Date(nowMs).toISOString(),
      gsPaper: classification.gsPaper,
      syllabusTopic: classification.syllabusTopic,
      relevanceScore: classification.relevanceScore,
      seedKeywords: classification.matchedSeeds,
    });
  }

  return items;
}

/**
 * Anti-snowball clustering:
 * Requires >= 2 shared specific seed keywords and Jaccard >= 0.5
 * so distinct subtopics like "RBI inflation" and "RBI digital banking" stay separate.
 */
export function clusterFeedItems(items: FeedItem[]): TopicCluster[] {
  const clusters: TopicCluster[] = [];

  for (const item of items) {
    let targetCluster: TopicCluster | undefined;

    for (const cluster of clusters) {
      if (cluster.gsPaper !== item.gsPaper) continue;
      const overlap = item.seedKeywords.filter((kw) => cluster.seedKeywords.includes(kw));
      const unionSize = new Set([...cluster.seedKeywords, ...item.seedKeywords]).size;
      const jaccard = unionSize > 0 ? overlap.length / unionSize : 0;

      if (overlap.length >= 2 && jaccard >= 0.5) {
        targetCluster = cluster;
        break;
      }
    }

    if (targetCluster) {
      if (!targetCluster.items.some((existing) => existing.url === item.url)) {
        targetCluster.items.push(item);
        targetCluster.relevanceScore = Math.max(targetCluster.relevanceScore, item.relevanceScore);
      }
    } else {
      clusters.push({
        clusterId: `cl-${clusters.length + 1}-${item.id}`,
        canonicalTitle: item.title,
        gsPaper: item.gsPaper,
        syllabusTopic: item.syllabusTopic,
        relevanceScore: item.relevanceScore,
        seedKeywords: [...item.seedKeywords],
        interlinks: [],
        items: [item],
      });
    }
  }

  for (let i = 0; i < clusters.length; i++) {
    for (let j = 0; j < clusters.length; j++) {
      if (i === j) continue;
      const shared = clusters[i].seedKeywords.filter((kw) => clusters[j].seedKeywords.includes(kw));
      if (shared.length >= 2) {
        clusters[i].interlinks.push(clusters[j].clusterId);
      }
    }
  }

  return clusters.sort((a, b) => b.relevanceScore - a.relevanceScore);
}

export async function fetchAllUpscFeeds(): Promise<{
  syncedAt: string;
  clusters: TopicCluster[];
  totalItems: number;
  sourcesChecked: number;
  failedSources: string[];
}> {
  const failedSources: string[] = [];
  const results = await Promise.allSettled(
    UPSC_SOURCES.map(async (src) => {
      const res = await fetch(src.url, {
        signal: AbortSignal.timeout(8000),
        headers: {
          'User-Agent': 'UPSC-Evergreen-OS/1.0',
          Accept: 'application/rss+xml, application/xml, text/xml',
        },
      });
      if (!res.ok) throw new Error(`${src.name}: HTTP ${res.status}`);
      const xml = await res.text();
      return parseRssXml(xml, src.name, src.defaultBoost);
    })
  );

  const allItems: FeedItem[] = [];
  results.forEach((r, idx) => {
    if (r.status === 'fulfilled') {
      allItems.push(...r.value);
    } else {
      failedSources.push(UPSC_SOURCES[idx].name);
    }
  });

  const clusters = clusterFeedItems(allItems);
  return {
    syncedAt: new Date().toISOString(),
    clusters: clusters.slice(0, 35),
    totalItems: allItems.length,
    sourcesChecked: UPSC_SOURCES.length,
    failedSources,
  };
}

/**
 * Fetches and filters all authentic govt/policy RSS feeds for a specific 12-hour IST window.
 * @param dateStr YYYY-MM-DD in IST
 * @param windowType '06-18' (6 AM to 6 PM IST) or '18-06' (6 PM to 6 AM next day IST)
 */
export async function fetchBriefingWindow(
  dateStr: string,
  windowType: '06-18' | '18-06' = '06-18'
): Promise<{
  date: string;
  window: '06-18' | '18-06';
  windowStartIso: string;
  windowEndIso: string;
  clusters: TopicCluster[];
  totalItems: number;
  sourcesChecked: number;
  failedSources: string[];
}> {
  const startHour = windowType === '06-18' ? '06:00:00' : '18:00:00';
  const startMs = Date.parse(`${dateStr}T${startHour}+05:30`);
  if (!Number.isFinite(startMs)) {
    throw new Error('Invalid date format. Expected YYYY-MM-DD.');
  }
  const endMs = startMs + 12 * 60 * 60 * 1000;

  const failedSources: string[] = [];
  const results = await Promise.allSettled(
    UPSC_SOURCES.map(async (src) => {
      const res = await fetch(src.url, {
        signal: AbortSignal.timeout(8000),
        headers: {
          'User-Agent': 'UPSC-Evergreen-OS/1.0',
          Accept: 'application/rss+xml, application/xml, text/xml',
        },
      });
      if (!res.ok) throw new Error(`${src.name}: HTTP ${res.status}`);
      const xml = await res.text();
      return parseRssXml(xml, src.name, src.defaultBoost, { maxAgeDays: 14 });
    })
  );

  const windowItems: FeedItem[] = [];
  results.forEach((r, idx) => {
    if (r.status === 'fulfilled') {
      for (const item of r.value) {
        const pubMs = Date.parse(item.publishedAt);
        if (Number.isFinite(pubMs) && pubMs >= startMs && pubMs <= endMs) {
          windowItems.push(item);
        }
      }
    } else {
      failedSources.push(UPSC_SOURCES[idx].name);
    }
  });

  const clusters = clusterFeedItems(windowItems);
  return {
    date: dateStr,
    window: windowType,
    windowStartIso: new Date(startMs).toISOString(),
    windowEndIso: new Date(endMs).toISOString(),
    clusters,
    totalItems: windowItems.length,
    sourcesChecked: UPSC_SOURCES.length,
    failedSources,
  };
}
