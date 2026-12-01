import { decodeHtmlEntities } from './ssrf';

export interface SearchResultItem {
  provider: string;
  title: string;
  snippet: string;
  url: string;
  publishedAt?: string;
  authors?: string;
}

export async function searchWikipedia(query: string): Promise<SearchResultItem[]> {
  const url = `https://en.wikipedia.org/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(
    query
  )}&format=json&srlimit=5&origin=*`;
  const res = await fetch(url, { headers: { 'User-Agent': 'UPSC-Evergreen-OS/1.0' } });
  if (!res.ok) return [];
  const data = (await res.json()) as {
    query?: { search?: Array<{ title: string; snippet: string; pageid: number }> };
  };
  return (data.query?.search || []).map((item) => ({
    provider: 'Wikipedia',
    title: item.title,
    snippet: decodeHtmlEntities(item.snippet.replace(/<[^>]+>/g, '')),
    url: `https://en.wikipedia.org/?curid=${item.pageid}`,
  }));
}

export async function searchOpenAlex(query: string): Promise<SearchResultItem[]> {
  const url = `https://api.openalex.org/works?search=${encodeURIComponent(query)}&per-page=5`;
  const res = await fetch(url, { headers: { 'User-Agent': 'UPSC-Evergreen-OS/1.0' } });
  if (!res.ok) return [];
  const data = (await res.json()) as {
    results?: Array<{
      id: string;
      title?: string;
      publication_year?: number;
      doi?: string;
      authorships?: Array<{ author?: { display_name?: string } }>;
    }>;
  };
  return (data.results || [])
    .filter((w) => w.title)
    .map((w) => ({
      provider: 'OpenAlex',
      title: w.title!,
      snippet: `Published ${w.publication_year || 'N/A'}`,
      url: w.doi || w.id,
      publishedAt: w.publication_year ? String(w.publication_year) : undefined,
      authors: (w.authorships || [])
        .slice(0, 3)
        .map((a) => a.author?.display_name)
        .filter(Boolean)
        .join(', '),
    }));
}

export async function searchCrossref(query: string): Promise<SearchResultItem[]> {
  const url = `https://api.crossref.org/works?query=${encodeURIComponent(query)}&rows=5`;
  const res = await fetch(url, { headers: { 'User-Agent': 'UPSC-Evergreen-OS/1.0' } });
  if (!res.ok) return [];
  const data = (await res.json()) as {
    message?: { items?: Array<{ title?: string[]; URL?: string; DOI?: string; created?: { 'date-time'?: string } }> };
  };
  return (data.message?.items || [])
    .filter((item) => item.title && item.title[0])
    .map((item) => ({
      provider: 'Crossref',
      title: item.title![0],
      snippet: `DOI: ${item.DOI || 'N/A'}`,
      url: item.URL || `https://doi.org/${item.DOI}`,
      publishedAt: item.created?.['date-time'],
    }));
}

export async function searchArxiv(query: string): Promise<SearchResultItem[]> {
  const url = `https://export.arxiv.org/api/query?search_query=all:${encodeURIComponent(query)}&start=0&max_results=5`;
  const res = await fetch(url, { headers: { 'User-Agent': 'UPSC-Evergreen-OS/1.0' } });
  if (!res.ok) return [];
  const xml = await res.text();
  const entries = xml.match(/<entry>[\s\S]*?<\/entry>/gi) || [];
  return entries.map((entry) => {
    const title = (entry.match(/<title>([\s\S]*?)<\/title>/i)?.[1] || '').replace(/\s+/g, ' ').trim();
    const summary = (entry.match(/<summary>([\s\S]*?)<\/summary>/i)?.[1] || '').replace(/\s+/g, ' ').trim();
    const link = (entry.match(/<id>([\s\S]*?)<\/id>/i)?.[1] || '').trim();
    const published = (entry.match(/<published>([\s\S]*?)<\/published>/i)?.[1] || '').trim();
    return {
      provider: 'arXiv',
      title: decodeHtmlEntities(title),
      snippet: decodeHtmlEntities(summary).slice(0, 260),
      url: link,
      publishedAt: published,
    };
  });
}

export async function searchEuropePmc(query: string): Promise<SearchResultItem[]> {
  const url = `https://www.ebi.ac.uk/europepmc/webservices/rest/search?query=${encodeURIComponent(
    query
  )}&format=json&pageSize=5`;
  const res = await fetch(url, { headers: { 'User-Agent': 'UPSC-Evergreen-OS/1.0' } });
  if (!res.ok) return [];
  const data = (await res.json()) as {
    resultList?: {
      result?: Array<{ title?: string; journalTitle?: string; pubYear?: string; id?: string; source?: string }>;
    };
  };
  return (data.resultList?.result || [])
    .filter((r) => r.title)
    .map((r) => ({
      provider: 'Europe PMC',
      title: r.title!,
      snippet: `${r.journalTitle || 'Journal'} (${r.pubYear || 'N/A'})`,
      url: `https://europepmc.org/article/${r.source || 'MED'}/${r.id}`,
      publishedAt: r.pubYear,
    }));
}

async function searchGoogleSiteRss(
  query: string,
  sites: string[],
  providerLabel: string
): Promise<SearchResultItem[]> {
  const siteFilter = sites.map((s) => `site:${s}`).join('+OR+');
  const url = `https://news.google.com/rss/search?q=${encodeURIComponent(query)}+(${siteFilter})&hl=en-IN&gl=IN&ceid=IN:en`;
  const res = await fetch(url, {
    signal: AbortSignal.timeout(7000),
    headers: { 'User-Agent': 'UPSC-Evergreen-OS/1.0' },
  });
  if (!res.ok) return [];
  const xml = await res.text();
  const items = xml.match(/<item>[\s\S]*?<\/item>/gi) || [];
  return items.slice(0, 5).map((block) => {
    const title = decodeHtmlEntities((block.match(/<title>([\s\S]*?)<\/title>/i)?.[1] || '').replace(/<!\[CDATA\[|\]\]>/g, '')).trim();
    const link = decodeHtmlEntities((block.match(/<link>([\s\S]*?)<\/link>/i)?.[1] || '')).trim();
    const pubDate = (block.match(/<pubDate>([\s\S]*?)<\/pubDate>/i)?.[1] || '').trim();
    const desc = decodeHtmlEntities(
      (block.match(/<description>([\s\S]*?)<\/description>/i)?.[1] || '')
        .replace(/<!\[CDATA\[|\]\]>/g, '')
        .replace(/<[^>]+>/g, ' ')
    )
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 260);
    return {
      provider: providerLabel,
      title,
      snippet: desc || title,
      url: link,
      publishedAt: pubDate || undefined,
    };
  });
}

export async function runPublicSearch(query: string, providers: string[]): Promise<SearchResultItem[]> {
  const active = providers.length > 0 ? providers : ['govin', 'prs', 'wikipedia', 'openalex'];
  const tasks: Promise<SearchResultItem[]>[] = [];

  if (active.includes('govin')) {
    tasks.push(
      searchGoogleSiteRss(
        query,
        ['pib.gov.in', 'rbi.org.in', 'niti.gov.in', 'mea.gov.in', 'moef.gov.in', 'isro.gov.in'],
        'Govt of India (PIB/RBI/NITI)'
      )
    );
  }
  if (active.includes('prs')) {
    tasks.push(searchGoogleSiteRss(query, ['prsindia.org', 'indiacode.nic.in'], 'PRS / India Code'));
  }
  if (active.includes('sc')) {
    tasks.push(searchGoogleSiteRss(query, ['sci.gov.in', 'livelaw.in'], 'Supreme Court / Law'));
  }
  if (active.includes('appsc')) {
    tasks.push(searchGoogleSiteRss(query, ['ap.gov.in', 'thehindu.com'], 'Andhra Pradesh / Policy'));
  }
  if (active.includes('wikipedia')) tasks.push(searchWikipedia(query));
  if (active.includes('openalex')) tasks.push(searchOpenAlex(query));
  if (active.includes('crossref')) tasks.push(searchCrossref(query));
  if (active.includes('arxiv')) tasks.push(searchArxiv(query));
  if (active.includes('europepmc')) tasks.push(searchEuropePmc(query));

  const settled = await Promise.allSettled(tasks);
  const results: SearchResultItem[] = [];
  for (const s of settled) {
    if (s.status === 'fulfilled') {
      results.push(...s.value);
    }
  }
  return results;
}
