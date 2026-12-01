import { Download, Share2, Trash2, BookOpen } from 'lucide-react';
import { useEffect, useState } from 'react';
import { db, type EvergreenNote, type GsPaper } from '../db/database';
import { exportNotesToA4Pdf, shareToAppleNotes } from '../engines/exportEngine';

const PAPERS: Array<GsPaper | 'ALL'> = ['ALL', 'GS-I', 'GS-II', 'GS-III', 'GS-IV', 'Prelims', 'Essay'];

export function NotesPage({ refreshSignal }: { refreshSignal: number }) {
  const [notes, setNotes] = useState<EvergreenNote[]>([]);
  const [filter, setFilter] = useState<GsPaper | 'ALL'>('ALL');
  const [search, setSearch] = useState('');
  const [activeId, setActiveId] = useState<string | null>(null);
  const [lens, setLens] = useState<'prelims' | 'mains'>('mains');
  const [mcqAnswers, setMcqAnswers] = useState<Record<string, number>>({});
  const [status, setStatus] = useState<string | null>(null);
  const [deletedUndo, setDeletedUndo] = useState<EvergreenNote | null>(null);

  useEffect(() => {
    db.notes.orderBy('updatedAt').reverse().toArray().then(setNotes);
  }, [refreshSignal]);

  const filtered = notes.filter((n) => {
    if (filter !== 'ALL' && n.gsPaper !== filter) return false;
    if (search.trim()) {
      const q = search.toLowerCase();
      return (
        n.title.toLowerCase().includes(q) ||
        n.syllabusTopic.toLowerCase().includes(q) ||
        n.seedKeywords.some((k) => k.toLowerCase().includes(q))
      );
    }
    return true;
  });

  const activeNote = notes.find((n) => n.id === activeId) || filtered[0] || null;

  async function handleDelete(id: string) {
    const target = notes.find((n) => n.id === id);
    if (!target) return;
    await db.notes.delete(id);
    setNotes((prev) => prev.filter((n) => n.id !== id));
    if (activeId === id) setActiveId(null);
    setDeletedUndo(target);
    setStatus(null);
  }

  async function handleUndoDelete() {
    if (!deletedUndo) return;
    await db.notes.put(deletedUndo);
    setNotes((prev) => [deletedUndo, ...prev]);
    setActiveId(deletedUndo.id);
    setDeletedUndo(null);
  }

  async function handleShare(note: EvergreenNote) {
    const shared = await shareToAppleNotes(note);
    setStatus(shared ? 'Opened iOS/macOS Share Sheet.' : 'Copied Markdown note to clipboard.');
  }

  return (
    <div>
      <div className="card">
        <div className="card-header">
          <div>
            <h2 style={{ margin: 0, fontSize: '1.15rem' }}>Evergreen Syllabus Notes ({notes.length})</h2>
            <p className="muted" style={{ margin: '4px 0 0' }}>
              Living topic notes updated incrementally—never duplicated.
            </p>
          </div>
          {filtered.length > 0 && (
            <button
              className="btn-primary"
              onClick={() => exportNotesToA4Pdf(filtered, 'upsc-evergreen-notes.pdf')}
            >
              <Download size={15} /> A4 PDF
            </button>
          )}
        </div>

        <input
          type="search"
          placeholder="Search topic, GS paper, or keyword..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          style={{ marginBottom: 10 }}
        />

        <div className="pill-row" style={{ marginBottom: 0 }}>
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
      </div>

      {status && <div className="status-banner">{status}</div>}
      {deletedUndo && (
        <div className="status-banner" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <span>Deleted &ldquo;{deletedUndo.title}&rdquo;.</span>
          <button className="btn-secondary" onClick={handleUndoDelete}>
            Undo Delete
          </button>
        </div>
      )}

      {filtered.length === 0 ? (
        <div className="card">
          <p className="muted" style={{ margin: 0 }}>
            No Evergreen Notes yet. Merge a cluster from <strong>Digest</strong> or clip a PDF/URL from <strong>Clipper</strong>.
          </p>
        </div>
      ) : (
        <div className="grid-2">
          <div>
            {filtered.map((n) => (
              <div
                key={n.id}
                className="card"
                onClick={() => setActiveId(n.id)}
                style={{
                  cursor: 'pointer',
                  borderColor: activeNote?.id === n.id ? 'var(--accent)' : 'var(--border)',
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
                  <span className="badge">{n.gsPaper}</span>
                  <span className="muted" style={{ fontSize: '0.75rem' }}>
                    {n.updatedAt.slice(0, 10)}
                  </span>
                </div>
                <div style={{ fontWeight: 700, marginBottom: 4 }}>{n.title}</div>
                <div className="muted" style={{ fontSize: '0.8rem' }}>
                  {n.syllabusTopic} • {n.prelimsFacts.length} facts • {n.mcqs.length} MCQs
                </div>
              </div>
            ))}
          </div>

          {activeNote && (
            <div className="card">
              <div className="card-header">
                <div>
                  <span className="badge">{activeNote.gsPaper}</span>
                  <h3 style={{ margin: '6px 0 2px' }}>{activeNote.title}</h3>
                  <div className="muted" style={{ fontSize: '0.8rem' }}>
                    {activeNote.syllabusTopic}
                  </div>
                </div>
                <div style={{ display: 'flex', gap: 6 }}>
                  <button className="btn-secondary" onClick={() => handleShare(activeNote)} title="Share to Apple Notes">
                    <Share2 size={15} />
                  </button>
                  <button
                    className="btn-secondary"
                    onClick={() => exportNotesToA4Pdf([activeNote], `${activeNote.title.slice(0, 28)}.pdf`)}
                    title="Export 1-Page A4 PDF"
                  >
                    <Download size={15} />
                  </button>
                  <button className="btn-danger" onClick={() => handleDelete(activeNote.id)} title="Delete Note">
                    <Trash2 size={15} />
                  </button>
                </div>
              </div>

              <div className="pill-row">
                <button
                  className={`filter-pill ${lens === 'mains' ? 'active' : ''}`}
                  onClick={() => setLens('mains')}
                >
                  Mains Lens
                </button>
                <button
                  className={`filter-pill ${lens === 'prelims' ? 'active' : ''}`}
                  onClick={() => setLens('prelims')}
                >
                  Prelims Lens &amp; MCQs
                </button>
              </div>

              {lens === 'mains' ? (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 10, fontSize: '0.9rem' }}>
                  <div>
                    <strong>Intro Hook:</strong> {activeNote.mainsFramework.introHook}
                  </div>
                  <div>
                    <strong>Core Arguments:</strong>
                    <ul style={{ margin: '4px 0', paddingLeft: 18 }}>
                      {activeNote.mainsFramework.coreArguments.map((a, i) => (
                        <li key={i}>{a}</li>
                      ))}
                    </ul>
                  </div>
                  {activeNote.mainsFramework.dataAndCases.length > 0 && (
                    <div>
                      <strong>Data, Committees &amp; SC Cases:</strong>
                      <ul style={{ margin: '4px 0', paddingLeft: 18 }}>
                        {activeNote.mainsFramework.dataAndCases.map((d, i) => (
                          <li key={i}>{d}</li>
                        ))}
                      </ul>
                    </div>
                  )}
                  <div>
                    <strong>Way Forward:</strong>
                    <ul style={{ margin: '4px 0', paddingLeft: 18 }}>
                      {activeNote.mainsFramework.wayForward.map((w, i) => (
                        <li key={i}>{w}</li>
                      ))}
                    </ul>
                  </div>
                  <div style={{ padding: 10, borderRadius: 10, background: 'var(--surface-2)' }}>
                    <strong>150-Word Model Answer:</strong>
                    <p style={{ margin: '4px 0 0' }}>{activeNote.mainsFramework.modelAnswer150}</p>
                  </div>
                </div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 12, fontSize: '0.9rem' }}>
                  <div>
                    <strong>Prelims Facts &amp; Bodies:</strong>
                    <ul style={{ margin: '4px 0', paddingLeft: 18 }}>
                      {activeNote.prelimsFacts.map((f, i) => (
                        <li key={i}>{f}</li>
                      ))}
                    </ul>
                  </div>
                  {activeNote.mcqs.map((q, qi) => {
                    const key = `${activeNote.id}-${qi}`;
                    const picked = mcqAnswers[key];
                    return (
                      <div key={qi} style={{ padding: 10, borderRadius: 10, background: 'var(--surface-2)' }}>
                        <div style={{ fontWeight: 600, marginBottom: 6 }}>
                          Q{qi + 1}. {q.question}
                        </div>
                        <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                          {q.options.map((opt, oi) => (
                            <button
                              key={oi}
                              className="btn-secondary"
                              style={{
                                justifyContent: 'flex-start',
                                textAlign: 'left',
                                borderColor:
                                  picked === oi
                                    ? oi === q.answerIndex
                                      ? 'var(--success)'
                                      : 'var(--danger)'
                                    : 'var(--border)',
                              }}
                              onClick={() => setMcqAnswers((prev) => ({ ...prev, [key]: oi }))}
                            >
                              {opt}
                            </button>
                          ))}
                        </div>
                        {picked !== undefined && (
                          <div className="muted" style={{ marginTop: 6, fontSize: '0.82rem' }}>
                            {picked === q.answerIndex ? 'Correct! ' : 'Review: '}
                            {q.explanation}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}

              {activeNote.interlinks.length > 0 && (
                <div style={{ marginTop: 12, paddingTop: 10, borderTop: '1px solid var(--border)' }}>
                  <div className="muted" style={{ fontSize: '0.8rem', display: 'flex', alignItems: 'center', gap: 6 }}>
                    <BookOpen size={14} /> Cross-Topic Interlinks:
                  </div>
                  <div className="pill-row" style={{ marginTop: 6, marginBottom: 0 }}>
                    {activeNote.interlinks.map((linkId) => {
                      const target = notes.find((x) => x.id === linkId);
                      if (!target) return null;
                      return (
                        <button key={linkId} className="filter-pill" onClick={() => setActiveId(linkId)}>
                          {target.title}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
