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
 * Frozen seed keywords prevent snowball topic drift during multi-source clustering.
 */
export const SYLLABUS_RULES: SyllabusRule[] = [
  {
    gsPaper: 'GS-II',
    topic: 'Polity, Constitution & Governance',
    frozenSeeds: ['supreme court', 'constitution', 'parliament', 'governor', 'election', 'bill', 'act', 'judiciary', 'fundamental rights', 'federalism', 'tribunal', 'law commission'],
  },
  {
    gsPaper: 'GS-II',
    topic: 'International Relations & Diplomacy',
    frozenSeeds: ['india', 'bilateral', 'summit', 'un', 'brics', 'quad', 'g20', 'asean', 'treaty', 'foreign', 'mea', 'indo-pacific', 'diplomatic'],
  },
  {
    gsPaper: 'GS-III',
    topic: 'Economy, Monetary Policy & Banking',
    frozenSeeds: ['rbi', 'repo', 'inflation', 'gdp', 'fiscal', 'sebi', 'upi', 'banking', 'rupee', 'budget', 'gst', 'export', 'import', 'fdi', 'msme'],
  },
  {
    gsPaper: 'GS-III',
    topic: 'Environment, Climate & Biodiversity',
    frozenSeeds: ['climate', 'cop', 'biodiversity', 'carbon', 'renewable', 'solar', 'hydrogen', 'wildlife', 'forest', 'wetland', 'pollution', 'moefcc', 'net zero'],
  },
  {
    gsPaper: 'GS-III',
    topic: 'Science, Space, AI & Security',
    frozenSeeds: ['isro', 'space', 'satellite', 'artificial intelligence', 'ai', 'quantum', 'cyber', 'semiconductor', 'drdo', 'defence', 'biotech', 'nuclear'],
  },
  {
    gsPaper: 'GS-I',
    topic: 'History, Culture, Society & Geography',
    frozenSeeds: ['heritage', 'unesco', 'archaeology', 'monsoon', 'cyclone', 'earthquake', 'tribal', 'women', 'census', 'urbanization', 'temple', 'gi tag'],
  },
  {
    gsPaper: 'GS-IV',
    topic: 'Ethics, Integrity & Public Probity',
    frozenSeeds: ['ethics', 'transparency', 'rti', 'lokpal', 'accountability', 'citizen charter', 'whistleblower', 'compassion', 'governance ethics'],
  },
];

const UPSC_SOURCES = [
  {
    name: 'PIB India (Official)',
    url: 'https://pib.gov.in/RssMain.aspx?ModId=6&Lang=1&Regid=3',
    defaultBoost: 2,
  },
  {
    name: 'RBI Press Releases',
    url: 'https://www.rbi.org.in/pressreleases_rss.xml',
    defaultBoost: 2,
  },
  {
    name: 'PRS Legislative Research',
    url: 'https://news.google.com/rss/search?q=site:prsindia.org&hl=en-IN&gl=IN&ceid=IN:en',
    defaultBoost: 2,
  },
  {
    name: 'MEA / India Diplomacy',
    url: 'https://news.google.com/rss/search?q=site:mea.gov.in+OR+India+foreign+policy&hl=en-IN&gl=IN&ceid=IN:en',
    defaultBoost: 1,
  },
  {
    name: 'The Hindu / UPSC Policy',
    url: 'https://news.google.com/rss/search?q=site:thehindu.com+Supreme+Court+OR+RBI+OR+Parliament+OR+ISRO&hl=en-IN&gl=IN&ceid=IN:en',
    defaultBoost: 1,
  },
];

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

export function classifyUpscTopic(title: string, summary: string, sourceBoost = 0): {
  gsPaper: GsPaper;
  syllabusTopic: string;
  matchedSeeds: string[];
  relevanceScore: number;
} {
  const haystack = `${title} ${summary}`.toLowerCase();
  let bestRule = SYLLABUS_RULES[0];
  let bestMatches: string[] = [];

  for (const rule of SYLLABUS_RULES) {
    const matches = rule.frozenSeeds.filter((seed) => haystack.includes(seed));
    if (matches.length > bestMatches.length) {
      bestMatches = matches;
      bestRule = rule;
    }
  }

  const baseScore = bestMatches.length > 0 ? 5 + Math.min(3, bestMatches.length) : 4;
  const relevanceScore = Math.min(10, baseScore + sourceBoost);

  if (bestMatches.length === 0) {
    return {
      gsPaper: 'Prelims',
      syllabusTopic: 'General Current Affairs & Facts',
      matchedSeeds: [],
      relevanceScore,
    };
  }

  return {
    gsPaper: bestRule.gsPaper,
    syllabusTopic: bestRule.topic,
    matchedSeeds: bestMatches,
    relevanceScore,
  };
}

export function parseRssXml(xml: string, sourceName: string, sourceBoost = 0): FeedItem[] {
  const items: FeedItem[] = [];
  const itemMatches = xml.match(/<(item|entry)[\s>][\s\S]*?<\/\1>/gi) || [];

  for (const block of itemMatches.slice(0, 12)) {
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

    const rawDesc = extractTag(block, 'description') || extractTag(block, 'summary') || '';
    const summary = cleanFeedText(rawDesc).slice(0, 420);
    const pubDate = extractTag(block, 'pubDate') || extractTag(block, 'updated') || new Date().toISOString();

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
      publishedAt: pubDate,
      gsPaper: classification.gsPaper,
      syllabusTopic: classification.syllabusTopic,
      relevanceScore: classification.relevanceScore,
      seedKeywords: classification.matchedSeeds,
    });
  }

  return items;
}

/**
 * Anti-snowball clustering: groups items strictly by frozen seed keyword overlap,
 * never expanding cluster keywords dynamically, and computes cross-topic interlinks (>= 2 shared seeds).
 */
export function clusterFeedItems(items: FeedItem[]): TopicCluster[] {
  const clusters: TopicCluster[] = [];

  for (const item of items) {
    let targetCluster: TopicCluster | undefined;

    for (const cluster of clusters) {
      if (cluster.gsPaper !== item.gsPaper) continue;
      const overlap = item.seedKeywords.filter((kw) => cluster.seedKeywords.includes(kw));
      if (overlap.length >= 2 || (overlap.length === 1 && cluster.syllabusTopic === item.syllabusTopic)) {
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
        seedKeywords: [...item.seedKeywords], // frozen at creation
        interlinks: [],
        items: [item],
      });
    }
  }

  // Compute meaningful cross-topic interlinks (>= 2 shared domain keywords)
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
}> {
  const results = await Promise.allSettled(
    UPSC_SOURCES.map(async (src) => {
      const res = await fetch(src.url, {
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
  for (const r of results) {
    if (r.status === 'fulfilled') {
      allItems.push(...r.value);
    }
  }

  const clusters = clusterFeedItems(allItems);
  return {
    syncedAt: new Date().toISOString(),
    clusters: clusters.slice(0, 35),
    totalItems: allItems.length,
    sourcesChecked: UPSC_SOURCES.length,
  };
}
