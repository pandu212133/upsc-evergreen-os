import { AlertTriangle, CheckCircle2, Clock, Download, FileText, Play, Upload } from 'lucide-react';
import { useEffect, useState } from 'react';
import {
  db,
  exportFullBackupJson,
  getAllOfficialPyqs,
  importFullBackupJson,
  type ConfidenceLevel,
  type EvergreenNote,
  type MistakeRecord,
  type MockSessionRecord,
} from '../db/database';
import {
  downloadBlob,
  exportNotesToA4Pdf,
  exportNotesToCsv,
  exportNotesToDocx,
  notesToMarkdown,
} from '../engines/exportEngine';
import {
  BUILTIN_CSAT_QUESTIONS,
  BUILTIN_TRAP_CARDS,
  classifyMistake,
  scorePrelimsSession,
  type PrelimsScorecard,
  type SimulatorQuestion,
  type SimulatorResponse,
} from '../engines/prelimsEngine';

type SubTab = 'recall' | 'mock' | 'mistakes' | 'export';

export function RecallPage({ refreshSignal, onImported }: { refreshSignal: number; onImported: () => void }) {
  const [subTab, setSubTab] = useState<SubTab>('recall');
  const [notes, setNotes] = useState<EvergreenNote[]>([]);
  const [mistakes, setMistakes] = useState<MistakeRecord[]>([]);
  const [sessions, setSessions] = useState<MockSessionRecord[]>([]);
  const [status, setStatus] = useState<string | null>(null);

  // Timed Prelims Mock State
  const [mockMode, setMockMode] = useState<'gs' | 'pyq' | 'csat'>('gs');
  const [mockQuestions, setMockQuestions] = useState<SimulatorQuestion[]>([]);
  const [mockResponses, setMockResponses] = useState<Record<string, SimulatorResponse>>({});
  const [currentIdx, setCurrentIdx] = useState(0);
  const [confidence, setConfidence] = useState<ConfidenceLevel>('certain');
  const [secondsLeft, setSecondsLeft] = useState(0);
  const [mockRunning, setMockRunning] = useState(false);
  const [scorecard, setScorecard] = useState<PrelimsScorecard | null>(null);

  useEffect(() => {
    db.notes.toArray().then(setNotes);
    db.mistakes.orderBy('createdAt').reverse().toArray().then(setMistakes);
    db.mockSessions.orderBy('completedAt').reverse().toArray().then(setSessions);
  }, [refreshSignal]);

  useEffect(() => {
    if (!mockRunning || secondsLeft <= 0) return;
    const timer = setInterval(() => {
      setSecondsLeft((s) => {
        if (s <= 1) {
          clearInterval(timer);
          return 0;
        }
        return s - 1;
      });
    }, 1000);
    return () => clearInterval(timer);
  }, [mockRunning, secondsLeft]);

  const nowIso = new Date().toISOString();
  const dueNotes = notes.filter((n) => n.nextReviewAt <= nowIso);

  async function markRevised(note: EvergreenNote, confident: boolean) {
    const nextInterval = confident ? Math.min(30, note.reviewIntervalDays * 2) : 1;
    const nextReviewAt = new Date(Date.now() + nextInterval * 24 * 60 * 60 * 1000).toISOString();
    await db.notes.update(note.id, {
      reviewIntervalDays: nextInterval,
      nextReviewAt,
      revisionCount: note.revisionCount + 1,
    });
    setNotes((prev) =>
      prev.map((n) => (n.id === note.id ? { ...n, reviewIntervalDays: nextInterval, nextReviewAt } : n))
    );
    setStatus(`Scheduled "${note.title}" for next review in ${nextInterval} day(s).`);
  }

  async function startMockSession() {
    const officialPyqs = await getAllOfficialPyqs();
    const pyqQs: SimulatorQuestion[] = officialPyqs
      .filter((p) => p.options && p.answerIndex !== undefined)
      .map((p) => ({
        id: p.id,
        sourceLabel: `${p.year} ${p.paper}`,
        topic: p.syllabusNodeId,
        question: p.question,
        options: p.options!,
        answerIndex: p.answerIndex!,
        explanation: p.officialKeyNote,
      }));

    const noteQs: SimulatorQuestion[] = notes.flatMap((n) =>
      (n.mcqs || []).map((m, idx) => ({
        id: `${n.id}-q${idx}`,
        sourceLabel: n.gsPaper,
        topic: n.title,
        question: m.question,
        options: m.options,
        answerIndex: m.answerIndex,
        explanation: m.explanation,
      }))
    );

    const pool =
      mockMode === 'csat'
        ? BUILTIN_CSAT_QUESTIONS
        : mockMode === 'pyq'
        ? pyqQs
        : [...pyqQs, ...noteQs];

    if (pool.length === 0) {
      setStatus('No questions available in this mode yet. Add notes or switch to Official PYQs / CSAT.');
      return;
    }

    const selected = pool.slice(0, 20);
    setMockQuestions(selected);
    setMockResponses({});
    setCurrentIdx(0);
    setScorecard(null);
    setSecondsLeft(selected.length * 72);
    setMockRunning(true);
    setStatus(null);
  }

  async function finishMockSession() {
    setMockRunning(false);
    const marksPerCorrect = mockMode === 'csat' ? 2.5 : 2;
    const card = scorePrelimsSession(mockQuestions, mockResponses, marksPerCorrect);
    setScorecard(card);

    const sessionRecord: MockSessionRecord = {
      id: `sess-${Date.now()}`,
      mode: mockMode.toUpperCase(),
      ...card,
      completedAt: new Date().toISOString(),
    };
    await db.mockSessions.put(sessionRecord);
    setSessions((prev) => [sessionRecord, ...prev]);

    const newMistakes: MistakeRecord[] = [];
    for (const q of mockQuestions) {
      const resp = mockResponses[q.id];
      if (!resp || resp.selectedIndex === null) continue;
      const isCorrect = resp.selectedIndex === q.answerIndex;
      const category = classifyMistake(isCorrect, resp.confidence);
      if (category) {
        newMistakes.push({
          id: `mst-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          question: q.question,
          topic: q.topic,
          category,
          selectedOption: q.options[resp.selectedIndex] || 'N/A',
          correctOption: q.options[q.answerIndex] || 'N/A',
          explanation: q.explanation,
          remediated: false,
          createdAt: new Date().toISOString(),
        });
      }
    }
    if (newMistakes.length > 0) {
      await db.mistakes.bulkPut(newMistakes);
      setMistakes((prev) => [...newMistakes, ...prev]);
    }
  }

  async function handleJsonBackup() {
    const json = await exportFullBackupJson();
    downloadBlob(new Blob([json], { type: 'application/json' }), 'upsc-evergreen-backup.json');
    setStatus('Exported full JSON backup.');
  }

  async function handleJsonRestore(file: File) {
    try {
      const text = await file.text();
      const count = await importFullBackupJson(text);
      setStatus(`Restored ${count} Evergreen Notes from JSON backup.`);
      onImported();
    } catch (err) {
      setStatus((err as Error).message);
    }
  }

  const activeQuestion = mockQuestions[currentIdx];

  return (
    <div>
      <div className="card">
        <h2 style={{ margin: '0 0 8px', fontSize: '1.15rem' }}>Practice, Recall &amp; Diagnostics</h2>
        <div className="pill-row" style={{ marginBottom: 0 }}>
          <button
            className={`filter-pill ${subTab === 'recall' ? 'active' : ''}`}
            onClick={() => setSubTab('recall')}
          >
            Spaced Recall ({dueNotes.length})
          </button>
          <button
            className={`filter-pill ${subTab === 'mock' ? 'active' : ''}`}
            onClick={() => setSubTab('mock')}
          >
            Prelims &amp; CSAT Mock
          </button>
          <button
            className={`filter-pill ${subTab === 'mistakes' ? 'active' : ''}`}
            onClick={() => setSubTab('mistakes')}
          >
            Mistakes &amp; Traps ({mistakes.filter((m) => !m.remediated).length})
          </button>
          <button
            className={`filter-pill ${subTab === 'export' ? 'active' : ''}`}
            onClick={() => setSubTab('export')}
          >
            Export &amp; Backup
          </button>
        </div>
      </div>

      {status && <div className="status-banner">{status}</div>}

      {subTab === 'recall' && (
        <>
          {dueNotes.length === 0 ? (
            <div className="card">
              <p className="muted" style={{ margin: 0 }}>
                All caught up for today! ({notes.length} total Evergreen Notes in your vault.)
              </p>
            </div>
          ) : (
            dueNotes.map((n) => (
              <div key={n.id} className="card">
                <div className="card-header">
                  <span className="badge">{n.gsPaper}</span>
                  <span className="muted" style={{ fontSize: '0.78rem' }}>
                    Revisions: {n.revisionCount}
                  </span>
                </div>
                <h3 style={{ margin: '0 0 8px' }}>{n.title}</h3>
                <p className="muted" style={{ margin: '0 0 10px' }}>
                  <strong>2-Min Mains Drill:</strong> {n.mainsFramework.introHook}
                </p>
                <div style={{ display: 'flex', gap: 8 }}>
                  <button className="btn-primary" onClick={() => markRevised(n, true)}>
                    <CheckCircle2 size={15} /> Recalled Easily (2x Interval)
                  </button>
                  <button className="btn-secondary" onClick={() => markRevised(n, false)}>
                    Reset to 1 Day
                  </button>
                </div>
              </div>
            ))
          )}
        </>
      )}

      {subTab === 'mock' && (
        <div>
          {!mockRunning && !scorecard && (
            <div className="card">
              <h3 style={{ margin: '0 0 8px' }}>Timed Prelims &amp; CSAT Simulator</h3>
              <p className="muted" style={{ margin: '0 0 12px' }}>
                UPSC negative marking (+2 / -0.66 for GS, +2.5 / -0.83 for CSAT) with confidence &amp; lucky-guess tracking.
              </p>
              <div className="pill-row">
                {(
                  [
                    { id: 'gs', label: 'GS + Official PYQs' },
                    { id: 'pyq', label: 'Official PYQs Only' },
                    { id: 'csat', label: 'CSAT Numeracy & Logic' },
                  ] as const
                ).map((m) => (
                  <button
                    key={m.id}
                    className={`filter-pill ${mockMode === m.id ? 'active' : ''}`}
                    onClick={() => setMockMode(m.id)}
                  >
                    {m.label}
                  </button>
                ))}
              </div>
              <button className="btn-primary" onClick={startMockSession}>
                <Play size={15} /> Start Timed Test
              </button>

              {sessions.length > 0 && (
                <div style={{ marginTop: 14, paddingTop: 10, borderTop: '1px solid var(--border)' }}>
                  <div className="muted" style={{ fontSize: '0.82rem', fontWeight: 600, marginBottom: 6 }}>
                    Recent Mock Sessions:
                  </div>
                  {sessions.slice(0, 4).map((s) => (
                    <div key={s.id} className="muted" style={{ fontSize: '0.82rem', marginBottom: 4 }}>
                      [{s.mode}] Net: <strong>{s.netMarks}</strong> • Accuracy: {s.accuracyPct}% • Lucky Guesses: {s.luckyGuesses}
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {mockRunning && activeQuestion && (
            <div className="card">
              <div className="card-header">
                <span className="badge">
                  Q {currentIdx + 1}/{mockQuestions.length} • {activeQuestion.sourceLabel}
                </span>
                <span className="badge warning">
                  <Clock size={13} /> {Math.floor(secondsLeft / 60)}:{String(secondsLeft % 60).padStart(2, '0')}
                </span>
              </div>
              <div style={{ fontWeight: 600, marginBottom: 10 }}>{activeQuestion.question}</div>

              <div className="pill-row">
                {(['certain', 'probable', 'guessed'] as const).map((c) => (
                  <button
                    key={c}
                    className={`filter-pill ${confidence === c ? 'active' : ''}`}
                    onClick={() => setConfidence(c)}
                  >
                    Confidence: {c}
                  </button>
                ))}
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginBottom: 12 }}>
                {activeQuestion.options.map((opt, oi) => {
                  const picked = mockResponses[activeQuestion.id]?.selectedIndex === oi;
                  return (
                    <button
                      key={oi}
                      className="btn-secondary"
                      style={{
                        justifyContent: 'flex-start',
                        textAlign: 'left',
                        borderColor: picked ? 'var(--accent)' : 'var(--border)',
                        background: picked ? 'var(--accent-soft)' : 'var(--surface-2)',
                      }}
                      onClick={() =>
                        setMockResponses((prev) => ({
                          ...prev,
                          [activeQuestion.id]: {
                            questionId: activeQuestion.id,
                            selectedIndex: oi,
                            confidence,
                          },
                        }))
                      }
                    >
                      {opt}
                    </button>
                  );
                })}
              </div>

              <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}>
                <button
                  className="btn-secondary"
                  disabled={currentIdx === 0}
                  onClick={() => setCurrentIdx((i) => i - 1)}
                >
                  Previous
                </button>
                {currentIdx < mockQuestions.length - 1 ? (
                  <button className="btn-primary" onClick={() => setCurrentIdx((i) => i + 1)}>
                    Next
                  </button>
                ) : (
                  <button className="btn-primary" onClick={finishMockSession}>
                    Submit &amp; Score
                  </button>
                )}
              </div>
            </div>
          )}

          {scorecard && (
            <div className="card">
              <h3 style={{ margin: '0 0 8px' }}>Prelims Scorecard ({mockMode.toUpperCase()})</h3>
              <div className="grid-2" style={{ marginBottom: 12 }}>
                <div style={{ padding: 10, borderRadius: 10, background: 'var(--surface-2)' }}>
                  <div>Net Marks: <strong>{scorecard.netMarks}</strong></div>
                  <div className="muted">Accuracy: {scorecard.accuracyPct}%</div>
                </div>
                <div style={{ padding: 10, borderRadius: 10, background: 'var(--surface-2)' }}>
                  <div>Correct: {scorecard.correct} (+{scorecard.positiveMarks})</div>
                  <div>Wrong: {scorecard.wrong} (-{scorecard.negativeMarks}) • Skipped: {scorecard.skipped}</div>
                </div>
              </div>
              <div className="muted" style={{ fontSize: '0.85rem', marginBottom: 10 }}>
                Overconfidence Errors: <strong>{scorecard.overconfidenceErrors}</strong> • Lucky Guesses (retest recommended): <strong>{scorecard.luckyGuesses}</strong>
              </div>
              <button className="btn-primary" onClick={() => setScorecard(null)}>
                New Mock Session
              </button>
            </div>
          )}
        </div>
      )}

      {subTab === 'mistakes' && (
        <div>
          <div className="card">
            <h3 style={{ margin: '0 0 8px', display: 'flex', alignItems: 'center', gap: 6 }}>
              <AlertTriangle size={18} /> Mistake Intelligence Notebook ({mistakes.length})
            </h3>
            {mistakes.length === 0 ? (
              <p className="muted" style={{ margin: 0 }}>
                No logged mistakes yet. Complete a Prelims Mock to auto-diagnose Overconfidence, Elimination Failures, and Lucky Guesses.
              </p>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                {mistakes.map((m) => (
                  <div
                    key={m.id}
                    style={{
                      padding: 10,
                      borderRadius: 10,
                      background: 'var(--surface-2)',
                      opacity: m.remediated ? 0.6 : 1,
                    }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 4 }}>
                      <span className="badge warning">{m.category}</span>
                      <button
                        className="btn-secondary"
                        style={{ padding: '4px 10px', fontSize: '0.75rem' }}
                        onClick={async () => {
                          await db.mistakes.update(m.id, { remediated: !m.remediated });
                          setMistakes((prev) =>
                            prev.map((x) => (x.id === m.id ? { ...x, remediated: !x.remediated } : x))
                          );
                        }}
                      >
                        {m.remediated ? 'Remediated ✓' : 'Mark Fixed'}
                      </button>
                    </div>
                    <div style={{ fontWeight: 600, fontSize: '0.88rem' }}>{m.question}</div>
                    <div className="muted" style={{ fontSize: '0.8rem', marginTop: 4 }}>
                      Your pick: {m.selectedOption} | Correct: {m.correctOption}
                    </div>
                    <div className="muted" style={{ fontSize: '0.8rem', marginTop: 2 }}>{m.explanation}</div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="card">
            <h3 style={{ margin: '0 0 8px' }}>UPSC Trap Intelligence File</h3>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {BUILTIN_TRAP_CARDS.map((t) => (
                <div key={t.id} style={{ padding: 10, borderRadius: 10, background: 'var(--surface-2)' }}>
                  <div style={{ fontWeight: 700 }}>{t.title}</div>
                  <div className="muted" style={{ fontSize: '0.82rem', marginTop: 2 }}>Trap: {t.trap}</div>
                  <div style={{ fontSize: '0.82rem', marginTop: 4, color: 'var(--accent)' }}>Rule: {t.rule}</div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {subTab === 'export' && (
        <div className="card">
          <h3 style={{ margin: '0 0 10px' }}>Export &amp; Backup Center</h3>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
            <button
              className="btn-primary"
              disabled={notes.length === 0}
              onClick={() => exportNotesToA4Pdf(notes)}
            >
              <Download size={15} /> A4 PDF Capsule
            </button>
            <button
              className="btn-secondary"
              disabled={notes.length === 0}
              onClick={() => exportNotesToDocx(notes)}
            >
              <FileText size={15} /> DOCX
            </button>
            <button
              className="btn-secondary"
              disabled={notes.length === 0}
              onClick={() =>
                downloadBlob(
                  new Blob([notesToMarkdown(notes)], { type: 'text/markdown' }),
                  'upsc-evergreen-notes.md'
                )
              }
            >
              Markdown
            </button>
            <button
              className="btn-secondary"
              disabled={notes.length === 0}
              onClick={() => exportNotesToCsv(notes)}
            >
              CSV
            </button>
            <button className="btn-secondary" onClick={handleJsonBackup}>
              JSON Backup
            </button>
            <label className="btn-secondary" style={{ cursor: 'pointer' }}>
              <Upload size={15} /> Restore JSON
              <input
                type="file"
                accept=".json"
                style={{ display: 'none' }}
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) handleJsonRestore(f);
                }}
              />
            </label>
          </div>
        </div>
      )}
    </div>
  );
}
