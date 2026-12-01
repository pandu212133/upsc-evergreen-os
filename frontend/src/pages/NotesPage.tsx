import { BookOpen, Download, History, Layers, Share2, Trash2, Upload } from 'lucide-react';
import { useEffect, useState } from 'react';
import {
  computeSubjectMastery,
  db,
  getAllOfficialPyqs,
  importOfficialPyqsJson,
  recordMcqAttempt,
  type ConfidenceLevel,
  type EvergreenNote,
  type GsPaper,
  type McqAttempt,
} from '../db/database';
import { DIRECTIVE_GUIDE, findRelatedPyqs, type PyqRecord } from '../db/pyqs';
import { OFFICIAL_SYLLABUS, type ExamTrack } from '../db/syllabus';
import { exportNotesToA4Pdf, shareToAppleNotes } from '../engines/exportEngine';

const PAPERS: Array<GsPaper | 'ALL'> = ['ALL', 'GS-I', 'GS-II', 'GS-III', 'GS-IV', 'Prelims', 'Essay'];

export function NotesPage({ refreshSignal, examTrack }: { refreshSignal: number; examTrack: ExamTrack }) {
  const [notes, setNotes] = useState<EvergreenNote[]>([]);
  const [attempts, setAttempts] = useState<McqAttempt[]>([]);
  const [pyqs, setPyqs] = useState<PyqRecord[]>([]);
  const [viewMode, setViewMode] = useState<'notes' | 'syllabus' | 'pyqs'>('notes');
  const [pyqFilter, setPyqFilter] = useState<'ALL' | 'UPSC_PRELIMS' | 'UPSC_MAINS'>('ALL');
  const [filter, setFilter] = useState<GsPaper | 'ALL'>('ALL');
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [activeId, setActiveId] = useState<string | null>(null);
  const [lens, setLens] = useState<'prelims' | 'mains'>('mains');
  const [confidence, setConfidence] = useState<ConfidenceLevel>('certain');
  const [mcqAnswers, setMcqAnswers] = useState<Record<string, number>>({});
  const [status, setStatus] = useState<string | null>(null);
  const [deletedUndo, setDeletedUndo] = useState<EvergreenNote | null>(null);

  useEffect(() => {
    db.notes.orderBy('updatedAt').reverse().toArray().then(setNotes);
    db.attempts.toArray().then(setAttempts);
    getAllOfficialPyqs().then(setPyqs);
  }, [refreshSignal]);

  const filtered = notes.filter((n) => {
    if (filter !== 'ALL' && n.gsPaper !== filter) return false;
    if (selectedNodeId && !(n.syllabusNodeIds || []).includes(selectedNodeId)) return false;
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
  const masteryList = computeSubjectMastery(notes, attempts, examTrack);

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

  async function handleAnswerMcq(note: EvergreenNote, qi: number, optionIndex: number, correctIndex: number, question: string) {
    const key = `${note.id}-${qi}`;
    setMcqAnswers((prev) => ({ ...prev, [key]: optionIndex }));
    const saved = await recordMcqAttempt({
      noteId: note.id,
      question,
      selectedIndex: optionIndex,
      correctIndex,
      confidence,
    });
    setAttempts((prev) => [...prev, saved]);
  }

  return (
    <div>
      <div className="card">
        <div className="card-header">
          <div>
            <h2 style={{ margin: 0, fontSize: '1.15rem' }}>
              Evergreen Syllabus Notes ({notes.length})
            </h2>
            <p className="muted" style={{ margin: '4px 0 0' }}>
              Exam Lens: <strong>{examTrack === 'BOTH' ? 'UPSC + AP Group 1' : examTrack}</strong> • {attempts.length} MCQ attempts tracked
            </p>
          </div>
          <div style={{ display: 'flex', gap: 6 }}>
            <button
              className={viewMode === 'notes' ? 'btn-primary' : 'btn-secondary'}
              onClick={() => setViewMode('notes')}
            >
              Notes
            </button>
            <button
              className={viewMode === 'syllabus' ? 'btn-primary' : 'btn-secondary'}
              onClick={() => setViewMode('syllabus')}
            >
              <Layers size={15} /> Syllabus Tree
            </button>
            <button
              className={viewMode === 'pyqs' ? 'btn-primary' : 'btn-secondary'}
              onClick={() => setViewMode('pyqs')}
            >
              <History size={15} /> Official PYQs
            </button>
            {filtered.length > 0 && (
              <button
                className="btn-secondary"
                onClick={() => exportNotesToA4Pdf(filtered, 'upsc-evergreen-notes.pdf')}
                title="Export A4 PDF"
              >
                <Download size={15} />
              </button>
            )}
          </div>
        </div>

        {viewMode === 'notes' && (
          <>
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
              {selectedNodeId && (
                <button className="filter-pill active" onClick={() => setSelectedNodeId(null)}>
                  Clear Syllabus Filter ×
                </button>
              )}
            </div>
          </>
        )}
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

      {viewMode === 'pyqs' ? (
        <div>
          <div className="card">
            <div className="card-header">
              <div>
                <h3 style={{ margin: 0 }}>Verified Official PYQ Bank ({pyqs.length})</h3>
                <p className="muted" style={{ margin: '4px 0 0' }}>
                  Strictly official UPSC/APPSC questions—never mixed with AI-generated MCQs.
                </p>
              </div>
              <label className="btn-secondary" style={{ cursor: 'pointer' }}>
                <Upload size={15} /> Import PYQ JSON
                <input
                  type="file"
                  accept=".json"
                  style={{ display: 'none' }}
                  onChange={async (e) => {
                    const f = e.target.files?.[0];
                    if (!f) return;
                    try {
                      const count = await importOfficialPyqsJson(await f.text());
                      setPyqs(await getAllOfficialPyqs());
                      setStatus(`Imported ${count} official PYQs.`);
                    } catch (err) {
                      setStatus((err as Error).message);
                    }
                  }}
                />
              </label>
            </div>
            <div className="pill-row" style={{ marginBottom: 0 }}>
              {(['ALL', 'UPSC_PRELIMS', 'UPSC_MAINS'] as const).map((t) => (
                <button
                  key={t}
                  className={`filter-pill ${pyqFilter === t ? 'active' : ''}`}
                  onClick={() => setPyqFilter(t)}
                >
                  {t === 'ALL' ? 'All Official' : t === 'UPSC_PRELIMS' ? 'Prelims' : 'Mains'}
                </button>
              ))}
            </div>
          </div>

          {pyqs
            .filter((p) => pyqFilter === 'ALL' || p.type === pyqFilter)
            .map((p) => {
              const picked = mcqAnswers[p.id];
              return (
                <div key={p.id} className="card">
                  <div className="card-header">
                    <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                      <span className="badge">{p.year}</span>
                      <span className="badge success">{p.paper}</span>
                      {p.directive && <span className="badge warning">Directive: {p.directive}</span>}
                    </div>
                  </div>
                  <div style={{ fontWeight: 600, marginBottom: 8 }}>{p.question}</div>

                  {p.options && p.answerIndex !== undefined ? (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                      {p.options.map((opt, oi) => (
                        <button
                          key={oi}
                          className="btn-secondary"
                          style={{
                            justifyContent: 'flex-start',
                            textAlign: 'left',
                            borderColor:
                              picked === oi
                                ? oi === p.answerIndex
                                  ? 'var(--success)'
                                  : 'var(--danger)'
                                : 'var(--border)',
                          }}
                          onClick={async () => {
                            setMcqAnswers((prev) => ({ ...prev, [p.id]: oi }));
                            const att = await recordMcqAttempt({
                              noteId: p.id,
                              question: p.question,
                              selectedIndex: oi,
                              correctIndex: p.answerIndex!,
                              confidence,
                            });
                            setAttempts((prev) => [...prev, att]);
                          }}
                        >
                          {opt}
                        </button>
                      ))}
                      {picked !== undefined && (
                        <div style={{ padding: 10, borderRadius: 10, background: 'var(--surface-2)', fontSize: '0.84rem' }}>
                          <div><strong>Official Key Note:</strong> {p.officialKeyNote}</div>
                          {p.distractorTrap && <div className="muted" style={{ marginTop: 4 }}>{p.distractorTrap}</div>}
                        </div>
                      )}
                    </div>
                  ) : (
                    <div style={{ padding: 10, borderRadius: 10, background: 'var(--surface-2)', fontSize: '0.84rem' }}>
                      {p.directive && (
                        <div style={{ marginBottom: 4 }}>
                          <strong>Examiner Demand ({p.directive}):</strong> {DIRECTIVE_GUIDE[p.directive]}
                        </div>
                      )}
                      <div><strong>Answer Framework Key:</strong> {p.officialKeyNote}</div>
                    </div>
                  )}
                </div>
              );
            })}
        </div>
      ) : viewMode === 'syllabus' ? (
        <div className="grid-2">
          {masteryList.map((m) => {
            const subjectNodes = OFFICIAL_SYLLABUS.filter(
              (n) =>
                n.subject === m.subject &&
                (examTrack === 'BOTH' || n.exam === 'BOTH' || n.exam === examTrack)
            );
            return (
              <div key={m.subject} className="card">
                <div className="card-header">
                  <div>
                    <h3 style={{ margin: 0, fontSize: '1rem' }}>{m.subject}</h3>
                    <div className="muted" style={{ fontSize: '0.8rem' }}>
                      {m.coveredNodes}/{m.nodeCount} nodes covered • Accuracy {m.accuracyPct}%
                    </div>
                  </div>
                  <span className={`badge ${m.masteryPct >= 70 ? 'success' : 'warning'}`}>
                    Mastery {m.masteryPct}%
                  </span>
                </div>
                <div
                  style={{
                    height: 6,
                    borderRadius: 999,
                    background: 'var(--surface-2)',
                    overflow: 'hidden',
                    marginBottom: 10,
                  }}
                >
                  <div
                    style={{
                      width: `${m.masteryPct}%`,
                      height: '100%',
                      background: m.masteryPct >= 70 ? 'var(--success)' : 'var(--accent)',
                    }}
                  />
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                  {subjectNodes.map((node) => {
                    const count = notes.filter((x) => (x.syllabusNodeIds || []).includes(node.id)).length;
                    return (
                      <button
                        key={node.id}
                        className="btn-secondary"
                        style={{ justifyContent: 'space-between', textAlign: 'left', fontSize: '0.82rem' }}
                        onClick={() => {
                          setSelectedNodeId(node.id);
                          setViewMode('notes');
                        }}
                      >
                        <span>{node.title}</span>
                        <span className="badge">{count} notes</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      ) : filtered.length === 0 ? (
        <div className="card">
          <p className="muted" style={{ margin: 0 }}>
            No Evergreen Notes match this filter yet. Merge a cluster from <strong>Digest</strong> or clip a PDF/URL from <strong>Clip/PDF</strong>.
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
                  <div style={{ display: 'flex', gap: 6 }}>
                    <span className="badge">{n.gsPaper}</span>
                    {n.examLens && <span className="badge success">{n.examLens}</span>}
                  </div>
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

              {(examTrack === 'APPSC' || examTrack === 'BOTH') && activeNote.appscContext && (
                <div
                  style={{
                    padding: 10,
                    borderRadius: 10,
                    background: 'var(--accent-soft)',
                    fontSize: '0.84rem',
                    marginBottom: 12,
                  }}
                >
                  <strong>APPSC Group 1 Regional Lens:</strong> {activeNote.appscContext}
                </div>
              )}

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
                  <div className="pill-row" style={{ marginBottom: 0 }}>
                    <span className="muted" style={{ fontSize: '0.8rem', alignSelf: 'center' }}>
                      Confidence before answering:
                    </span>
                    {(['certain', 'probable', 'guessed'] as const).map((c) => (
                      <button
                        key={c}
                        className={`filter-pill ${confidence === c ? 'active' : ''}`}
                        onClick={() => setConfidence(c)}
                      >
                        {c}
                      </button>
                    ))}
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
                              onClick={() => handleAnswerMcq(activeNote, qi, oi, q.answerIndex, q.question)}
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

              {(() => {
                const relatedPyqs = findRelatedPyqs(
                  `${activeNote.title} ${activeNote.seedKeywords.join(' ')}`,
                  activeNote.syllabusNodeIds || [],
                  pyqs
                );
                if (relatedPyqs.length === 0) return null;
                return (
                  <div style={{ marginTop: 12, paddingTop: 10, borderTop: '1px solid var(--border)' }}>
                    <div className="muted" style={{ fontSize: '0.8rem', fontWeight: 600, marginBottom: 6 }}>
                      Related Official UPSC PYQs ({relatedPyqs.length}):
                    </div>
                    {relatedPyqs.slice(0, 2).map((rp) => (
                      <div
                        key={rp.id}
                        style={{
                          padding: 8,
                          borderRadius: 8,
                          background: 'var(--surface-2)',
                          fontSize: '0.82rem',
                          marginBottom: 6,
                        }}
                      >
                        <strong>[{rp.year} {rp.paper}]</strong> {rp.question}
                      </div>
                    ))}
                  </div>
                );
              })()}

              {activeNote.claims && activeNote.claims.length > 0 && (
                <div style={{ marginTop: 12, paddingTop: 10, borderTop: '1px solid var(--border)' }}>
                  <div className="muted" style={{ fontSize: '0.8rem', fontWeight: 600, marginBottom: 6 }}>
                    Claim-Level Evidence Ledger ({activeNote.claims.length}):
                  </div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                    {activeNote.claims.slice(0, 6).map((c) => (
                      <div
                        key={c.id}
                        style={{
                          padding: 8,
                          borderRadius: 8,
                          background: 'var(--surface-2)',
                          fontSize: '0.8rem',
                        }}
                      >
                        <div style={{ display: 'flex', justifyContent: 'space-between', gap: 6, marginBottom: 2 }}>
                          <span className={`badge ${c.verificationStatus === 'verified-primary' ? 'success' : 'warning'}`}>
                            {c.verificationStatus}
                          </span>
                          <span className="muted">{c.publishedDate}</span>
                        </div>
                        <div>{c.statement}</div>
                      </div>
                    ))}
                  </div>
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
