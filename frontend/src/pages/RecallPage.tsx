import { AlertTriangle, Clock, Download, FileText, FileUp, PenTool, Play, RefreshCw, Upload } from 'lucide-react';
import { useEffect, useState } from 'react';
import {
  db,
  exportFullBackupJson,
  getAllOfficialPyqs,
  importFullBackupJson,
  syncAllNoteFlashcards,
  type ConfidenceLevel,
  type EvergreenNote,
  type MainsAnswerRecord,
  type MistakeRecord,
  type MockSessionRecord,
} from '../db/database';
import { VERIFIED_PYQ_SEEDS } from '../db/pyqs';
import {
  downloadBlob,
  exportNotesToA4Pdf,
  exportNotesToCsv,
  exportNotesToDocx,
  notesToMarkdown,
} from '../engines/exportEngine';
import { extractFullDocument } from '../engines/extractor';
import { scheduleFsrsReview, type FlashcardRecord, type FsrsRating } from '../engines/fsrsEngine';
import { countWords, evaluateMainsAnswer } from '../engines/mainsEngine';
import {
  BUILTIN_CSAT_QUESTIONS,
  BUILTIN_TRAP_CARDS,
  classifyMistake,
  scorePrelimsSession,
  type PrelimsScorecard,
  type SimulatorQuestion,
  type SimulatorResponse,
} from '../engines/prelimsEngine';

type SubTab = 'recall' | 'mock' | 'mains' | 'mistakes' | 'export';

interface RecallProps {
  refreshSignal: number;
  onImported: () => void;
  nimKey: string | null;
  onOpenVault: () => void;
}

export function RecallPage({ refreshSignal, onImported, nimKey, onOpenVault }: RecallProps) {
  const [subTab, setSubTab] = useState<SubTab>('recall');
  const [notes, setNotes] = useState<EvergreenNote[]>([]);
  const [mistakes, setMistakes] = useState<MistakeRecord[]>([]);
  const [sessions, setSessions] = useState<MockSessionRecord[]>([]);
  const [mainsHistory, setMainsHistory] = useState<MainsAnswerRecord[]>([]);
  const [flashcards, setFlashcards] = useState<FlashcardRecord[]>([]);
  const [revealedId, setRevealedId] = useState<string | null>(null);
  const [reviewedCount, setReviewedCount] = useState(0);
  const [status, setStatus] = useState<string | null>(null);

  // Mains Answer Lab State
  const [mainsQuestion, setMainsQuestion] = useState(
    VERIFIED_PYQ_SEEDS.find((p) => p.type === 'UPSC_MAINS')?.question ||
      'Discuss the role of cooperative federalism in India’s fiscal architecture.'
  );
  const [mainsWordLimit, setMainsWordLimit] = useState<150 | 250>(150);
  const [mainsText, setMainsText] = useState('');
  const [mainsBusy, setMainsBusy] = useState(false);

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
    db.mainsAnswers.orderBy('createdAt').reverse().toArray().then(setMainsHistory);
    db.flashcards.toArray().then(setFlashcards);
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
  const dueCards = flashcards.filter((c) => c.dueAt <= nowIso);

  async function handleRateCard(card: FlashcardRecord, rating: FsrsRating) {
    const updated = scheduleFsrsReview(card, rating);
    await db.flashcards.put(updated);
    setFlashcards((prev) => prev.map((c) => (c.id === card.id ? updated : c)));
    setRevealedId(null);
    setReviewedCount((r) => r + 1);
    setStatus(
      `Scheduled next review for ${new Date(updated.dueAt).toLocaleDateString()} (Stability: ${updated.stability}d, Difficulty: ${updated.difficulty}/10).`
    );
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
            FSRS Recall ({dueCards.length})
          </button>
          <button
            className={`filter-pill ${subTab === 'mock' ? 'active' : ''}`}
            onClick={() => setSubTab('mock')}
          >
            Prelims &amp; CSAT Mock
          </button>
          <button
            className={`filter-pill ${subTab === 'mains' ? 'active' : ''}`}
            onClick={() => setSubTab('mains')}
          >
            <PenTool size={13} /> Mains Lab ({mainsHistory.length})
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
          <div className="card">
            <div className="card-header" style={{ marginBottom: 0 }}>
              <div>
                <strong>FSRS Adaptive Recall</strong>
                <div className="muted" style={{ fontSize: '0.8rem' }}>
                  Due: {dueCards.length} / {flashcards.length} atomic cards • Reviewed this session: {reviewedCount}
                </div>
              </div>
              <button
                className="btn-secondary"
                onClick={async () => {
                  const added = await syncAllNoteFlashcards();
                  setFlashcards(await db.flashcards.toArray());
                  setStatus(`Generated ${added} new atomic flashcard(s) from Evergreen Notes.`);
                }}
              >
                <RefreshCw size={14} /> Sync Cards
              </button>
            </div>
          </div>

          {dueCards.length === 0 ? (
            <div className="card">
              <p className="muted" style={{ margin: 0 }}>
                All atomic concepts caught up for today! ({flashcards.length} total cards across {notes.length} Evergreen Notes.)
              </p>
            </div>
          ) : (
            (() => {
              const card = dueCards[0];
              const isRevealed = revealedId === card.id;
              return (
                <div className="card">
                  <div className="card-header">
                    <span className="badge">{card.subject}</span>
                    <span className="muted" style={{ fontSize: '0.78rem' }}>
                      1/{dueCards.length} • Stability {card.stability}d • Diff {card.difficulty}/10
                    </span>
                  </div>
                  <h3 style={{ margin: '0 0 12px', fontSize: '1.05rem' }}>{card.front}</h3>
                  {!isRevealed ? (
                    <button className="btn-primary" onClick={() => setRevealedId(card.id)}>
                      Reveal Answer
                    </button>
                  ) : (
                    <>
                      <div
                        style={{
                          padding: 12,
                          borderRadius: 10,
                          background: 'var(--surface-2)',
                          marginBottom: 12,
                          fontSize: '0.94rem',
                        }}
                      >
                        {card.back}
                      </div>
                      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 8 }}>
                        <button className="btn-danger" onClick={() => handleRateCard(card, 1)}>
                          Again (6h)
                        </button>
                        <button className="btn-secondary" onClick={() => handleRateCard(card, 2)}>
                          Hard
                        </button>
                        <button className="btn-primary" onClick={() => handleRateCard(card, 3)}>
                          Good
                        </button>
                        <button className="btn-primary" onClick={() => handleRateCard(card, 4)}>
                          Easy
                        </button>
                      </div>
                    </>
                  )}
                </div>
              );
            })()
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

      {subTab === 'mains' && (
        <div>
          <div className="card">
            <h3 style={{ margin: '0 0 6px' }}>Mains Answer Writing &amp; 15-Mark Evaluator</h3>
            <p className="muted" style={{ margin: '0 0 10px', fontSize: '0.82rem' }}>
              Note: AI rubric scores (/15) are training estimates for structured feedback, not official UPSC marking.
            </p>
            <div className="pill-row">
              <button
                className={`filter-pill ${mainsWordLimit === 150 ? 'active' : ''}`}
                onClick={() => setMainsWordLimit(150)}
              >
                150 Words (10 Marks / 7 min)
              </button>
              <button
                className={`filter-pill ${mainsWordLimit === 250 ? 'active' : ''}`}
                onClick={() => setMainsWordLimit(250)}
              >
                250 Words (15 Marks / 11 min)
              </button>
            </div>
            <textarea
              rows={2}
              value={mainsQuestion}
              onChange={(e) => setMainsQuestion(e.target.value)}
              placeholder="Enter Mains / Ethics / Essay question..."
              style={{ marginBottom: 8 }}
            />
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
              <span className="muted" style={{ fontSize: '0.8rem' }}>
                Words: <strong>{countWords(mainsText)}</strong> / {mainsWordLimit}
              </span>
              <label className="btn-secondary" style={{ padding: '5px 10px', fontSize: '0.78rem', cursor: 'pointer' }}>
                <FileUp size={13} /> Handwriting OCR Upload
                <input
                  type="file"
                  accept="image/*,.pdf"
                  style={{ display: 'none' }}
                  onChange={async (e) => {
                    const f = e.target.files?.[0];
                    if (!f) return;
                    setMainsBusy(true);
                    setStatus('Running OCR on handwritten answer...');
                    try {
                      const res = await extractFullDocument(f, (m) => setStatus(m));
                      setMainsText(res.fullText);
                      setStatus('OCR complete — review/correct any text before evaluating.');
                    } catch (err) {
                      setStatus((err as Error).message);
                    } finally {
                      setMainsBusy(false);
                    }
                  }}
                />
              </label>
            </div>
            <textarea
              rows={8}
              value={mainsText}
              onChange={(e) => setMainsText(e.target.value)}
              placeholder="Write your structured Intro -> Core Dimensions -> Data/Cases -> Way Forward -> Conclusion..."
              style={{ marginBottom: 10 }}
            />
            <button
              className="btn-primary"
              disabled={mainsBusy || countWords(mainsText) < 20}
              onClick={async () => {
                if (!nimKey) {
                  onOpenVault();
                  return;
                }
                setMainsBusy(true);
                setStatus('Evaluating answer against 15-mark UPSC rubric...');
                try {
                  const evaluation = await evaluateMainsAnswer({
                    question: mainsQuestion,
                    answerText: mainsText,
                    wordLimit: mainsWordLimit,
                    nimKey,
                  });
                  const rec: MainsAnswerRecord = {
                    id: `mains-${Date.now()}`,
                    question: mainsQuestion,
                    wordLimit: mainsWordLimit,
                    wordCount: countWords(mainsText),
                    answerText: mainsText,
                    evaluation,
                    createdAt: new Date().toISOString(),
                  };
                  await db.mainsAnswers.put(rec);
                  setMainsHistory((prev) => [rec, ...prev]);
                  setStatus(`Evaluated: ${evaluation.totalScore}/15.`);
                } catch (err) {
                  setStatus((err as Error).message);
                } finally {
                  setMainsBusy(false);
                }
              }}
            >
              {mainsBusy ? 'Evaluating...' : 'Evaluate Answer (/15)'}
            </button>
          </div>

          {mainsHistory.map((h) => (
            <div key={h.id} className="card">
              <div className="card-header">
                <span className="badge success">Score: {h.evaluation.totalScore}/15</span>
                <span className="muted" style={{ fontSize: '0.78rem' }}>
                  {h.wordCount} words • {h.createdAt.slice(0, 10)}
                </span>
              </div>
              <div style={{ fontWeight: 600, marginBottom: 6 }}>{h.question}</div>
              <div className="muted" style={{ fontSize: '0.82rem', marginBottom: 6 }}>
                Demand: {h.evaluation.breakdown.questionDemand}/2 • Intro: {h.evaluation.breakdown.introContext}/1 •
                Core: {h.evaluation.breakdown.coreArguments}/4 • Multidim: {h.evaluation.breakdown.multidimensional}/2 •
                Facts: {h.evaluation.breakdown.factsEvidence}/2 • Balance: {h.evaluation.breakdown.criticalBalance}/1 •
                Structure: {h.evaluation.breakdown.structurePresentation}/1 • Way Forward: {h.evaluation.breakdown.wayForwardConclusion}/2
              </div>
              {h.evaluation.missingDimensions.length > 0 && (
                <div style={{ fontSize: '0.84rem' }}>
                  <strong>Missing Dimensions:</strong> {h.evaluation.missingDimensions.join(' | ')}
                </div>
              )}
              {h.evaluation.actionableImprovements.length > 0 && (
                <div style={{ fontSize: '0.84rem', marginTop: 4, color: 'var(--accent)' }}>
                  <strong>Next Rewrite Focus:</strong> {h.evaluation.actionableImprovements.join(' | ')}
                </div>
              )}
            </div>
          ))}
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
