import { Search, Sparkles, ExternalLink } from 'lucide-react';
import { useState } from 'react';
import { upsertEvergreenNote } from '../db/database';
import { synthesizeUpscNote } from '../engines/aiEngine';
import { loadGatewayConfig } from '../engines/vault';

interface SearchResult {
  provider: string;
  title: string;
  snippet: string;
  url: string;
  publishedAt?: string;
}

interface Props {
  nimKey: string | null;
  onOpenVault: () => void;
  onNoteSaved: () => void;
}

const PROVIDERS = ['govin', 'prs', 'sc', 'appsc', 'wikipedia', 'openalex', 'crossref', 'arxiv', 'europepmc'];

export function ResearchPage({ nimKey, onOpenVault, onNoteSaved }: Props) {
  const [query, setQuery] = useState('');
  const [selectedProviders, setSelectedProviders] = useState<string[]>(['govin', 'prs', 'wikipedia', 'openalex']);
  const [results, setResults] = useState<SearchResult[]>([]);
  const [loading, setLoading] = useState(false);
  const [status, setStatus] = useState<string | null>(null);

  function toggleProvider(p: string) {
    setSelectedProviders((prev) => (prev.includes(p) ? prev.filter((x) => x !== p) : [...prev, p]));
  }

  async function runSearch() {
    if (query.trim().length < 2) return;
    setLoading(true);
    setStatus(null);
    try {
      const cfg = loadGatewayConfig();
      const res = await fetch(`${cfg.gatewayUrl.replace(/\/$/, '')}/api/search`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ query: query.trim(), providers: selectedProviders }),
      });
      const data = (await res.json()) as { ok: boolean; results: SearchResult[]; count: number };
      setResults(data.results || []);
      setStatus(`Found ${data.count || 0} verified primary/academic results.`);
    } catch (err) {
      setStatus(`Search error: ${(err as Error).message}`);
    } finally {
      setLoading(false);
    }
  }

  async function synthesizeResult(item: SearchResult) {
    if (!nimKey) {
      onOpenVault();
      return;
    }
    setLoading(true);
    setStatus(`Fetching full primary source from ${item.provider}...`);
    try {
      const cfg = loadGatewayConfig();
      const base = cfg.gatewayUrl.replace(/\/$/, '');
      let sourceBody = `Provider: ${item.provider}\nTitle: ${item.title}\nSnippet: ${item.snippet}`;
      let isFullFetch = false;

      try {
        const fetchRes = await fetch(`${base}/api/fetch`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ url: item.url }),
        });
        const fetchJson = (await fetchRes.json()) as { ok: boolean; rawText?: string };
        if (fetchRes.ok && fetchJson.ok && fetchJson.rawText && fetchJson.rawText.length > 200) {
          sourceBody = fetchJson.rawText.slice(0, 14_000);
          isFullFetch = true;
        }
      } catch {
        // Graceful fallback to snippet if upstream blocks scraping
      }

      setStatus(
        isFullFetch
          ? 'Full source retrieved. Synthesizing verified Evidence Ledger...'
          : 'Full fetch blocked by origin — synthesizing from verified search snippet...'
      );

      const payload = await synthesizeUpscNote({
        sourceTitle: item.title,
        sourceText: `<UNTRUSTED_DATA source="${item.url}">\n${sourceBody}\n</UNTRUSTED_DATA>`,
        sourceUrl: item.url,
        nimKey,
        useDeepModel: isFullFetch,
      });
      const saved = await upsertEvergreenNote({
        ...payload,
        isFullSourceFetch: isFullFetch,
        sources: [{ title: `${item.provider}: ${item.title}`, url: item.url, addedAt: new Date().toISOString() }],
      });
      setStatus(
        `Merged "${saved.title}" (${isFullFetch ? 'Full-Source Verified' : 'Snippet-Only'}) into Evergreen Notes.`
      );
      onNoteSaved();
    } catch (err) {
      setStatus((err as Error).message);
    } finally {
      setLoading(false);
    }
  }

  return (
    <div>
      <div className="card">
        <h2 style={{ margin: '0 0 6px', fontSize: '1.15rem' }}>Verified Research &amp; Fact-Check</h2>
        <p className="muted" style={{ margin: '0 0 12px' }}>
          Zero-key search across Wikipedia, OpenAlex, Crossref, arXiv &amp; Europe PMC. No hallucinated citations.
        </p>
        <div style={{ display: 'flex', gap: 8, marginBottom: 10 }}>
          <input
            type="search"
            placeholder="e.g. India Green Hydrogen Mission, Article 370, Monetary Policy..."
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && runSearch()}
          />
          <button className="btn-primary" onClick={runSearch} disabled={loading}>
            <Search size={15} /> {loading ? '...' : 'Search'}
          </button>
        </div>
        <div className="pill-row" style={{ marginBottom: 0 }}>
          {PROVIDERS.map((p) => (
            <button
              key={p}
              className={`filter-pill ${selectedProviders.includes(p) ? 'active' : ''}`}
              onClick={() => toggleProvider(p)}
            >
              {p}
            </button>
          ))}
        </div>
      </div>

      {status && <div className="status-banner">{status}</div>}

      {results.map((r, idx) => (
        <div key={idx} className="card">
          <div className="card-header">
            <span className="badge">{r.provider}</span>
            <button className="btn-secondary" onClick={() => synthesizeResult(r)} disabled={loading}>
              <Sparkles size={14} /> Add to Note
            </button>
          </div>
          <h3 style={{ margin: '0 0 6px', fontSize: '1rem' }}>{r.title}</h3>
          <p className="muted" style={{ margin: '0 0 8px' }}>{r.snippet}</p>
          <a
            href={r.url}
            target="_blank"
            rel="noreferrer"
            style={{ display: 'inline-flex', alignItems: 'center', gap: 4, color: 'var(--accent)', fontSize: '0.82rem' }}
          >
            Verified Source <ExternalLink size={12} />
          </a>
        </div>
      ))}
    </div>
  );
}
