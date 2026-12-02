import { CalendarClock, CheckSquare, Download, ExternalLink, FileText, RefreshCw, Sparkles, Square } from 'lucide-react';
import { useState } from 'react';
import { upsertEvergreenNote, type GsPaper } from '../db/database';
import { synthesizeUpscNote, type SynthesizedNotePayload } from '../engines/aiEngine';
import {
  exportBriefingToA4Pdf,
  exportBriefingToDocx,
  type BriefingPayload,
} from '../engines/exportEngine';
import { loadGatewayConfig } from '../engines/vault';

const PAPERS: Array<GsPaper | 'ALL'> = ['ALL', 'GS-I', 'GS-II', 'GS-III', 'GS-IV', 'Prelims'];
const YIELD_OPTIONS = [1, 5, 6, 7, 8, 9];

interface Props {
  nimKey: string | null;
  onOpenVault: () => void;
  onNoteSaved: () => void;
}

function getYesterdayIstDate(): string {
  const istNow = new Date(Date.now() + 5.5 * 60 * 60 * 1000);
  istNow.setUTCDate(istNow.getUTCDate() - 1);
  return istNow.toISOString().slice(0, 10);
}

export function BriefingPage({ nimKey, onOpenVault, onNoteSaved }: Props) {
  const [date, setDate] = useState<string>(getYesterdayIstDate);
  const [windowType, setWindowType] = useState<'06-18' | '18-06'>('06-18');
  const [briefing, setBriefing] = useState<BriefingPayload | null>(null);
  const [gsFilter, setGsFilter] = useState<GsPaper | 'ALL'>('ALL');
  const [sortBy, setSortBy] = useState<'yield' | 'latest'>('yield');
  const [minYield, setMinYield] = useState<number>(1);
  const [selectedIds, setSelectedIds] = useState<Record<string, boolean>>({});
  const [detailedNotes, setDetailedNotes] = useState<Record<string, SynthesizedNotePayload>>({});
  const [loading, setLoading] = useState(false);
  const [aiStatus, setAiStatus] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const visibleClusters = (briefing?.clusters || [])
    .filter((c) => (gsFilter === 'ALL' ? true : c.gsPaper === gsFilter))
    .filter((c) => c.relevanceScore >= minYield)
    .slice()
    .sort((a, b) => {
      if (sortBy === 'yield') return b.relevanceScore - a.relevanceScore;
      const timeA = Date.parse(a.items[0]?.publishedAt || '') || 0;
      const timeB = Date.parse(b.items[0]?.publishedAt || '') || 0;
      return timeB - timeA;
    });

  const activeClusters = visibleClusters.filter((c) => selectedIds[c.clusterId] !== false);
  const hasDetailedNotes = activeClusters.some((c) => Boolean(detailedNotes[c.clusterId]));

  const exportPayload: BriefingPayload | null = briefing
    ? {
        ...briefing,
        clusters: activeClusters,
        totalItems: activeClusters.reduce((acc, c) => acc + c.items.length, 0),
        detailedNotes,
      }
    : null;

  async function fetchBriefing() {
    setLoading(true);
    setError(null);
    setAiStatus(null);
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
      const defaults: Record<string, boolean> = {};
      for (const c of data.clusters) defaults[c.clusterId] = true;
      setSelectedIds(defaults);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  }

  async function generateDetailedNotesForSelected() {
    if (!nimKey) {
      onOpenVault();
      return;
    }
    if (activeClusters.length === 0) return;

    setLoading(true);
    setError(null);
    const cfg = loadGatewayConfig();
    const base = cfg.gatewayUrl.replace(/\/$/, '');
    const updatedMap = { ...detailedNotes };
    const pending = activeClusters.filter((c) => !updatedMap[c.clusterId]);
    let completed = 0;
    let failedCount = 0;

    const processOne = async (cluster: (typeof activeClusters)[number]) => {
      let sourceBody = cluster.items
        .map((it) => `Title: ${it.title}\nSource: ${it.source}\nSummary: ${it.summary}`)
        .join('\n\n');
      let isFullFetch = false;

      const primaryUrl = cluster.items[0]?.url;
      if (primaryUrl && pending.length <= 6) {
        try {
          const fRes = await fetch(`${base}/api/fetch`, {
            method: 'POST',
            signal: AbortSignal.timeout(3500),
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ url: primaryUrl }),
          });
          const fData = (await fRes.json()) as { ok: boolean; rawText?: string };
          if (fRes.ok && fData.ok && fData.rawText && fData.rawText.length > 250) {
            sourceBody = `${sourceBody}\n\nFull Source Text:\n${fData.rawText.slice(0, 10_000)}`;
            isFullFetch = true;
          }
        } catch {
          // Fast fallback to RSS summary
        }
      }

      const synthesized = await synthesizeUpscNote({
        sourceTitle: cluster.canonicalTitle,
        sourceText: `<UNTRUSTED_DATA>\n${sourceBody}\n</UNTRUSTED_DATA>`,
        sourceUrl: primaryUrl,
        nimKey,
        useDeepModel: false,
      });

      updatedMap[cluster.clusterId] = synthesized;
      setDetailedNotes((prev) => ({ ...prev, [cluster.clusterId]: synthesized }));

      await upsertEvergreenNote({
        ...synthesized,
        isFullSourceFetch: isFullFetch,
        sources: cluster.items.map((it) => ({
          title: `${it.source}: ${it.title}`,
          url: it.url,
          addedAt: new Date().toISOString(),
        })),
      });
      onNoteSaved();
    };

    try {
      const CONCURRENCY = 3;
      for (let i = 0; i < pending.length; i += CONCURRENCY) {
        const batch = pending.slice(i, i + CONCURRENCY);
        setAiStatus(`Synthesizing ${Math.min(i + CONCURRENCY, pending.length)}/${pending.length} topics in parallel...`);
        const results = await Promise.allSettled(batch.map((c) => processOne(c)));
        for (const r of results) {
          if (r.status === 'fulfilled') completed++;
          else failedCount++;
        }
      }
      setAiStatus(
        `Done! Generated ${completed} detailed AI note(s)${
          failedCount > 0 ? ` (${failedCount} skipped)` : ''
        }. Tap Save Detailed PDF or Save Detailed Word below.`
      );
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  }

  function toggleAllVisible(checked: boolean) {
    const next = { ...selectedIds };
    for (const c of visibleClusters) next[c.clusterId] = checked;
    setSelectedIds(next);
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
              Select your date, 12h IST window, minimum Yield score, and export either <strong>Headlines Only</strong> or <strong>Detailed AI Notes</strong>.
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
            <RefreshCw size={15} /> {loading ? 'Working...' : 'Generate 12h Briefing'}
          </button>

          {activeClusters.length > 0 && (
            <button className="btn-primary" onClick={generateDetailedNotesForSelected} disabled={loading}>
              <Sparkles size={15} /> Generate Detailed AI Notes ({activeClusters.length})
            </button>
          )}

          {exportPayload && exportPayload.clusters.length > 0 && (
            <>
              <button className="btn-secondary" onClick={() => exportBriefingToA4Pdf(exportPayload)}>
                <Download size={15} /> {hasDetailedNotes ? 'Save Detailed PDF' : 'Save Headlines PDF'}
              </button>
              <button className="btn-secondary" onClick={() => exportBriefingToDocx(exportPayload)}>
                <FileText size={15} /> {hasDetailedNotes ? 'Save Detailed Word' : 'Save Headlines Word'}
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

            <div className="pill-row" style={{ marginBottom: 8 }}>
              <span className="muted" style={{ fontSize: '0.8rem', alignSelf: 'center' }}>Min Yield:</span>
              {YIELD_OPTIONS.map((y) => (
                <button
                  key={y}
                  className={`filter-pill ${minYield === y ? 'active' : ''}`}
                  onClick={() => setMinYield(y)}
                >
                  {y === 1 ? 'All (1+)' : `${y}+`}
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
              <button className="filter-pill" onClick={() => toggleAllVisible(true)}>
                Select All ({visibleClusters.length})
              </button>
              <button className="filter-pill" onClick={() => toggleAllVisible(false)}>
                Deselect All
              </button>
            </div>
          </>
        )}
      </div>

      {aiStatus && (
        <div className="status-banner" style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
          <span>{aiStatus}</span>
          {exportPayload && hasDetailedNotes && (
            <div style={{ display: 'flex', gap: 6 }}>
              <button className="btn-primary" style={{ padding: '6px 10px', fontSize: '0.8rem' }} onClick={() => exportBriefingToA4Pdf(exportPayload)}>
                <Download size={14} /> Detailed PDF
              </button>
              <button className="btn-secondary" style={{ padding: '6px 10px', fontSize: '0.8rem' }} onClick={() => exportBriefingToDocx(exportPayload)}>
                <FileText size={14} /> Detailed Word
              </button>
            </div>
          )}
        </div>
      )}
      {error && <div className="status-banner error">{error}</div>}

      {briefing && (
        <div className="status-banner">
          <strong>{briefing.date}</strong> ({briefing.window === '06-18' ? '6 AM – 6 PM IST' : '6 PM – 6 AM IST'}):{' '}
          Showing <strong>{visibleClusters.length}</strong> topics ({activeClusters.length} selected for export/AI)
          from {briefing.sourcesChecked} official/policy sources.
        </div>
      )}

      {visibleClusters.map((cluster) => {
        const isChecked = selectedIds[cluster.clusterId] !== false;
        const detail = detailedNotes[cluster.clusterId];
        return (
          <div
            key={cluster.clusterId}
            className="card"
            style={{ opacity: isChecked ? 1 : 0.6 }}
          >
            <div className="card-header">
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
                <button
                  className="btn-secondary"
                  style={{ padding: '4px 8px' }}
                  onClick={() =>
                    setSelectedIds((prev) => ({ ...prev, [cluster.clusterId]: !isChecked }))
                  }
                  title={isChecked ? 'Deselect topic' : 'Select topic'}
                >
                  {isChecked ? <CheckSquare size={15} /> : <Square size={15} />}
                </button>
                <span className="badge">{cluster.gsPaper}</span>
                <span className="badge success">Yield {cluster.relevanceScore}/10</span>
                <span className="badge warning">{cluster.syllabusTopic}</span>
                {detail && <span className="badge success">Detailed AI Note Ready</span>}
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

            {detail && (
              <div
                style={{
                  marginTop: 10,
                  padding: 10,
                  borderRadius: 10,
                  background: 'var(--accent-soft)',
                  fontSize: '0.84rem',
                }}
              >
                <div><strong>Prelims Facts:</strong> {detail.prelimsFacts.join(' • ')}</div>
                {detail.mainsFramework.introHook && (
                  <div style={{ marginTop: 4 }}><strong>Mains Intro:</strong> {detail.mainsFramework.introHook}</div>
                )}
                {detail.mainsFramework.coreArguments.length > 0 && (
                  <div style={{ marginTop: 4 }}><strong>Core Arguments:</strong> {detail.mainsFramework.coreArguments.join(' • ')}</div>
                )}
                {detail.mainsFramework.wayForward.length > 0 && (
                  <div style={{ marginTop: 4 }}><strong>Way Forward:</strong> {detail.mainsFramework.wayForward.join(' • ')}</div>
                )}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}
