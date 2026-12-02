import { CalendarClock, Download, ExternalLink, FileText, RefreshCw } from 'lucide-react';
import { useState } from 'react';
import type { GsPaper } from '../db/database';
import {
  exportBriefingToA4Pdf,
  exportBriefingToDocx,
  type BriefingPayload,
} from '../engines/exportEngine';
import { loadGatewayConfig } from '../engines/vault';

const PAPERS: Array<GsPaper | 'ALL'> = ['ALL', 'GS-I', 'GS-II', 'GS-III', 'GS-IV', 'Prelims'];

function getYesterdayIstDate(): string {
  const istNow = new Date(Date.now() + 5.5 * 60 * 60 * 1000);
  istNow.setUTCDate(istNow.getUTCDate() - 1);
  return istNow.toISOString().slice(0, 10);
}

export function BriefingPage() {
  const [date, setDate] = useState<string>(getYesterdayIstDate);
  const [windowType, setWindowType] = useState<'06-18' | '18-06'>('06-18');
  const [briefing, setBriefing] = useState<BriefingPayload | null>(null);
  const [gsFilter, setGsFilter] = useState<GsPaper | 'ALL'>('ALL');
  const [sortBy, setSortBy] = useState<'yield' | 'latest'>('yield');
  const [highYieldOnly, setHighYieldOnly] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const visibleClusters = (briefing?.clusters || [])
    .filter((c) => (gsFilter === 'ALL' ? true : c.gsPaper === gsFilter))
    .filter((c) => (!highYieldOnly ? true : c.relevanceScore >= 7))
    .slice()
    .sort((a, b) => {
      if (sortBy === 'yield') return b.relevanceScore - a.relevanceScore;
      const timeA = Date.parse(a.items[0]?.publishedAt || '') || 0;
      const timeB = Date.parse(b.items[0]?.publishedAt || '') || 0;
      return timeB - timeA;
    });

  const exportPayload: BriefingPayload | null = briefing
    ? {
        ...briefing,
        clusters: visibleClusters,
        totalItems: visibleClusters.reduce((acc, c) => acc + c.items.length, 0),
      }
    : null;

  async function fetchBriefing() {
    setLoading(true);
    setError(null);
    try {
      const cfg = loadGatewayConfig();
      const res = await fetch(`${cfg.gatewayUrl.replace(/\/$/, '')}/api/briefing`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ date, window: windowType }),
      });
      const data = (await res.json()) as BriefingPayload & { ok?: boolean; error?: string };
      if (!res.ok || data.ok === false) {
        throw new Error(data.error || `HTTP ${res.status}`);
      }
      setBriefing(data);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  }

  return (
    <div>
      <div className="card">
        <div className="card-header">
          <div>
            <h2 style={{ margin: 0, fontSize: '1.15rem', display: 'flex', alignItems: 'center', gap: 8 }}>
              <CalendarClock size={18} /> 12-Hour Official UPSC Briefing
            </h2>
            <p className="muted" style={{ margin: '4px 0 0' }}>
              Pulls PIB, RBI, PRS, MEA, Supreme Court, MoEFCC, ISRO, NITI Aayog, SEBI &amp; AP Govt for any 12h IST window.
            </p>
          </div>
        </div>

        <div className="grid-2" style={{ gap: 10, marginBottom: 12 }}>
          <label>
            <div className="muted" style={{ fontSize: '0.8rem', marginBottom: 4 }}>Date (IST)</div>
            <input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
          </label>
          <div>
            <div className="muted" style={{ fontSize: '0.8rem', marginBottom: 4 }}>12-Hour Window (IST)</div>
            <div className="pill-row" style={{ marginBottom: 0 }}>
              <button
                className={`filter-pill ${windowType === '06-18' ? 'active' : ''}`}
                onClick={() => setWindowType('06-18')}
              >
                6:00 AM – 6:00 PM
              </button>
              <button
                className={`filter-pill ${windowType === '18-06' ? 'active' : ''}`}
                onClick={() => setWindowType('18-06')}
              >
                6:00 PM – 6:00 AM
              </button>
            </div>
          </div>
        </div>

        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
          <button className="btn-primary" onClick={fetchBriefing} disabled={loading}>
            <RefreshCw size={15} /> {loading ? 'Fetching 12h Official News...' : 'Generate 12h Briefing'}
          </button>
          {exportPayload && exportPayload.clusters.length > 0 && (
            <>
              <button className="btn-secondary" onClick={() => exportBriefingToA4Pdf(exportPayload)}>
                <Download size={15} /> Save as A4 PDF
              </button>
              <button className="btn-secondary" onClick={() => exportBriefingToDocx(exportPayload)}>
                <FileText size={15} /> Save as Word (.docx)
              </button>
            </>
          )}
        </div>

        {briefing && (
          <>
            <div className="pill-row" style={{ marginTop: 12, marginBottom: 8 }}>
              {PAPERS.map((p) => (
                <button
                  key={p}
                  className={`filter-pill ${gsFilter === p ? 'active' : ''}`}
                  onClick={() => setGsFilter(p)}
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
          </>
        )}
      </div>

      {error && <div className="status-banner error">{error}</div>}

      {briefing && (
        <div className="status-banner">
          <strong>{briefing.date}</strong> ({briefing.window === '06-18' ? '6 AM – 6 PM IST' : '6 PM – 6 AM IST'}):{' '}
          Found <strong>{briefing.totalItems}</strong> items across <strong>{briefing.clusters.length}</strong> topics
          ({briefing.sourcesChecked} official/policy sources checked
          {briefing.failedSources.length > 0 ? `; unavailable: ${briefing.failedSources.join(', ')}` : ''}).
        </div>
      )}

      {briefing && briefing.clusters.length === 0 && (
        <div className="card">
          <p className="muted" style={{ margin: 0 }}>
            No official RSS items published strictly inside this 12-hour window ({briefing.date}{' '}
            {briefing.window === '06-18' ? '6 AM–6 PM IST' : '6 PM–6 AM IST'}). Try switching to the other 12h window or today&apos;s date.
          </p>
        </div>
      )}

      {visibleClusters.map((cluster) => (
        <div key={cluster.clusterId} className="card">
          <div className="card-header">
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
              <span className="badge">{cluster.gsPaper}</span>
              <span className="badge success">Yield {cluster.relevanceScore}/10</span>
              <span className="badge warning">{cluster.syllabusTopic}</span>
            </div>
          </div>
          <h3 style={{ margin: '0 0 8px', fontSize: '1.02rem' }}>{cluster.canonicalTitle}</h3>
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
                <div className="muted" style={{ fontSize: '0.8rem', marginTop: 2 }}>{item.summary}</div>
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
                  {item.source} • {new Date(item.publishedAt).toLocaleString()} <ExternalLink size={12} />
                </a>
              </div>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}
