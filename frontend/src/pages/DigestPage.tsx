import { RefreshCw, Sparkles, ExternalLink } from 'lucide-react';
import { useEffect, useState } from 'react';
import { db, getAllOfficialPyqs, upsertEvergreenNote, type DigestCluster, type GsPaper } from '../db/database';
import { matchGeoLocations } from '../db/geoAtlas';
import { findRelatedPyqs, type PyqRecord } from '../db/pyqs';
import { synthesizeUpscNote } from '../engines/aiEngine';
import { loadGatewayConfig } from '../engines/vault';

interface Props {
  nimKey: string | null;
  onOpenVault: () => void;
  onNoteSaved: () => void;
}

const PAPERS: Array<GsPaper | 'ALL'> = ['ALL', 'GS-I', 'GS-II', 'GS-III', 'GS-IV', 'Prelims'];

export function DigestPage({ nimKey, onOpenVault, onNoteSaved }: Props) {
  const [clusters, setClusters] = useState<DigestCluster[]>([]);
  const [pyqs, setPyqs] = useState<PyqRecord[]>([]);
  const [filter, setFilter] = useState<GsPaper | 'ALL'>('ALL');
  const [sortBy, setSortBy] = useState<'yield' | 'latest'>('yield');
  const [highYieldOnly, setHighYieldOnly] = useState(false);
  const [syncedAt, setSyncedAt] = useState<string>('');
  const [loading, setLoading] = useState(false);
  const [synthesizingId, setSynthesizingId] = useState<string | null>(null);
  const [message, setMessage] = useState<{ text: string; error?: boolean } | null>(null);

  useEffect(() => {
    getAllOfficialPyqs().then(setPyqs);
    db.digest.toArray().then((cached) => {
      if (cached.length > 0) {
        setClusters(cached.sort((a, b) => b.relevanceScore - a.relevanceScore));
      }
    });
  }, []);

  async function syncDigest(forceRefresh = false) {
    setLoading(true);
    setMessage(null);
    try {
      const cfg = loadGatewayConfig();
      const base = cfg.gatewayUrl.replace(/\/$/, '');
      const res = await fetch(`${base}${forceRefresh ? '/api/digest/sync' : '/api/digest'}`, {
        method: forceRefresh ? 'POST' : 'GET',
      });
      if (!res.ok) throw new Error(`Gateway returned HTTP ${res.status}`);
      const data = (await res.json()) as {
        syncedAt: string;
        clusters: DigestCluster[];
        totalItems: number;
      };
      setClusters(data.clusters);
      setSyncedAt(data.syncedAt);
      await db.digest.clear();
      await db.digest.bulkPut(data.clusters);
      setMessage({ text: `Synced ${data.clusters.length} UPSC clusters from ${data.totalItems} official/policy items.` });
    } catch (err) {
      setMessage({ text: `Sync failed: ${(err as Error).message}`, error: true });
    } finally {
      setLoading(false);
    }
  }

  async function handleSynthesize(cluster: DigestCluster) {
    if (!nimKey) {
      onOpenVault();
      return;
    }
    setSynthesizingId(cluster.clusterId);
    setMessage(null);
    try {
      const combinedText = cluster.items
        .map((it) => `Title: ${it.title}\nSource: ${it.source}\nURL: ${it.url}\nSummary: ${it.summary}`)
        .join('\n\n');

      const synthesized = await synthesizeUpscNote({
        sourceTitle: cluster.canonicalTitle,
        sourceText: `<UNTRUSTED_DATA>\n${combinedText}\n</UNTRUSTED_DATA>`,
        sourceUrl: cluster.items[0]?.url,
        nimKey,
      });

      const saved = await upsertEvergreenNote({
        ...synthesized,
        sources: cluster.items.map((it) => ({
          title: `${it.source}: ${it.title}`,
          url: it.url,
          addedAt: new Date().toISOString(),
        })),
      });

      setMessage({ text: `Merged into Evergreen Note: "${saved.title}" (${saved.gsPaper})` });
      onNoteSaved();
    } catch (err) {
      setMessage({ text: (err as Error).message, error: true });
    } finally {
      setSynthesizingId(null);
    }
  }

  const visible = clusters
    .filter((c) => (filter === 'ALL' ? true : c.gsPaper === filter))
    .filter((c) => (!highYieldOnly ? true : c.relevanceScore >= 7))
    .slice()
    .sort((a, b) => {
      if (sortBy === 'yield') return b.relevanceScore - a.relevanceScore;
      const timeA = Date.parse(a.items[0]?.publishedAt || '') || 0;
      const timeB = Date.parse(b.items[0]?.publishedAt || '') || 0;
      return timeB - timeA;
    });

  return (
    <div>
      <div className="card">
        <div className="card-header">
          <div>
            <h2 style={{ margin: 0, fontSize: '1.15rem' }}>Daily UPSC Intelligence Digest</h2>
            <p className="muted" style={{ margin: '4px 0 0' }}>
              Zero-noise 6-hr IST clusters from PIB, RBI, PRS, MEA &amp; policy feeds.
              {syncedAt ? ` Last synced: ${new Date(syncedAt).toLocaleTimeString()}` : ''}
            </p>
          </div>
          <button className="btn-primary" onClick={() => syncDigest(true)} disabled={loading}>
            <RefreshCw size={16} />
            {loading ? 'Syncing...' : 'Sync Now'}
          </button>
        </div>

        <div className="pill-row" style={{ marginBottom: 8 }}>
          {PAPERS.map((p) => (
            <button
              key={p}
              className={`filter-pill ${filter === p ? 'active' : ''}`}
              onClick={() => setFilter(p)}
            >
              {p}
            </button>
          ))}
        </div>

        <div className="pill-row" style={{ marginBottom: 0 }}>
          <button
            className={`filter-pill ${sortBy === 'yield' ? 'active' : ''}`}
            onClick={() => setSortBy('yield')}
          >
            Sort: Highest Yield (10→1)
          </button>
          <button
            className={`filter-pill ${sortBy === 'latest' ? 'active' : ''}`}
            onClick={() => setSortBy('latest')}
          >
            Sort: Latest First
          </button>
          <button
            className={`filter-pill ${highYieldOnly ? 'active' : ''}`}
            onClick={() => setHighYieldOnly((v) => !v)}
          >
            High Yield Only (7+)
          </button>
        </div>
      </div>

      {message && (
        <div className={`status-banner ${message.error ? 'error' : ''}`}>{message.text}</div>
      )}

      {visible.length === 0 && !loading && (
        <div className="card">
          <p className="muted" style={{ margin: 0 }}>
            No cached digest yet. Tap <strong>Sync Now</strong> to pull today&apos;s official PIB/RBI/PRS clusters.
          </p>
        </div>
      )}

      {visible.map((cluster) => {
        const relatedPyqs = findRelatedPyqs(
          `${cluster.canonicalTitle} ${cluster.seedKeywords.join(' ')}`,
          [],
          pyqs
        );
        const geoMatches = matchGeoLocations(
          `${cluster.canonicalTitle} ${cluster.items.map((i) => i.summary).join(' ')}`
        );
        return (
        <div key={cluster.clusterId} className="card">
          <div className="card-header">
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
              <span className="badge">{cluster.gsPaper}</span>
              <span className="badge success">Yield {cluster.relevanceScore}/10</span>
              <span className="badge warning">{cluster.syllabusTopic}</span>
              {relatedPyqs.length > 0 && (
                <span className="badge">Official PYQs: {relatedPyqs.length}</span>
              )}
              {geoMatches.map((g) => (
                <span key={g.id} className="badge success">Map: {g.name}</span>
              ))}
            </div>
            <button
              className="btn-primary"
              onClick={() => handleSynthesize(cluster)}
              disabled={synthesizingId === cluster.clusterId}
            >
              <Sparkles size={15} />
              {synthesizingId === cluster.clusterId ? 'Synthesizing...' : 'Merge to Note'}
            </button>
          </div>

          <h3 style={{ margin: '0 0 8px', fontSize: '1.02rem' }}>{cluster.canonicalTitle}</h3>

          {relatedPyqs.length > 0 && (
            <div
              style={{
                padding: '8px 10px',
                borderRadius: 10,
                background: 'var(--accent-soft)',
                fontSize: '0.82rem',
                marginBottom: 10,
              }}
            >
              <strong>Reverse PYQ Link ({relatedPyqs[0].year} {relatedPyqs[0].paper}):</strong>{' '}
              {relatedPyqs[0].question.slice(0, 180)}
              {relatedPyqs[0].question.length > 180 ? '...' : ''}
            </div>
          )}

          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {cluster.items.map((item) => (
              <div
                key={item.id}
                style={{
                  padding: '8px 10px',
                  borderRadius: 10,
                  background: 'var(--surface-2)',
                  fontSize: '0.86rem',
                }}
              >
                <div style={{ fontWeight: 600 }}>{item.title}</div>
                <div className="muted" style={{ fontSize: '0.8rem', marginTop: 2 }}>
                  {item.summary}
                </div>
                <a
                  href={item.url}
                  target="_blank"
                  rel="noreferrer"
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 4,
                    marginTop: 4,
                    fontSize: '0.78rem',
                    color: 'var(--accent)',
                    textDecoration: 'none',
                  }}
                >
                  {item.source} <ExternalLink size={12} />
                </a>
              </div>
            ))}
          </div>
        </div>
        );
      })}
    </div>
  );
}
