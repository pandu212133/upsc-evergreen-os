import { Compass, Target, TrendingUp } from 'lucide-react';
import { useEffect, useState } from 'react';
import { computeSubjectMastery, db, type EvergreenNote, type McqAttempt, type MistakeRecord } from '../db/database';
import { computeDailyAllocation, GEO_ATLAS } from '../db/geoAtlas';
import type { ExamTrack } from '../db/syllabus';
import type { FlashcardRecord } from '../engines/fsrsEngine';

interface Props {
  refreshSignal: number;
  examTrack: ExamTrack;
  onNavigate: (tab: 'digest' | 'notes' | 'clipper' | 'research' | 'recall' | 'settings') => void;
}

export function TodayPage({ refreshSignal, examTrack, onNavigate }: Props) {
  const [notes, setNotes] = useState<EvergreenNote[]>([]);
  const [attempts, setAttempts] = useState<McqAttempt[]>([]);
  const [mistakes, setMistakes] = useState<MistakeRecord[]>([]);
  const [flashcards, setFlashcards] = useState<FlashcardRecord[]>([]);
  const [digestCount, setDigestCount] = useState(0);
  const [hours, setHours] = useState<number>(6);
  const [geoAnswers, setGeoAnswers] = useState<Record<string, number>>({});

  useEffect(() => {
    db.notes.toArray().then(setNotes);
    db.attempts.toArray().then(setAttempts);
    db.mistakes.toArray().then(setMistakes);
    db.flashcards.toArray().then(setFlashcards);
    db.digest.count().then(setDigestCount);
  }, [refreshSignal]);

  const nowIso = new Date().toISOString();
  const dueCards = flashcards.filter((c) => c.dueAt <= nowIso).length;
  const openMistakes = mistakes.filter((m) => !m.remediated).length;
  const correctAttempts = attempts.filter((a) => a.isCorrect).length;
  const accuracyPct = attempts.length > 0 ? Math.round((correctAttempts / attempts.length) * 100) : 0;

  const mastery = computeSubjectMastery(notes, attempts, examTrack);
  const weakestSubject = mastery[0];
  const alloc = computeDailyAllocation(hours);

  return (
    <div>
      <div className="card">
        <div className="card-header">
          <div>
            <h2 style={{ margin: 0, fontSize: '1.2rem' }}>Evergreen OS 2.0 — Daily Mission</h2>
            <p className="muted" style={{ margin: '4px 0 0' }}>
              Active Track: <strong>{examTrack === 'BOTH' ? 'UPSC CSE + AP Group 1' : examTrack}</strong>
            </p>
          </div>
          {weakestSubject && (
            <button className="btn-primary" onClick={() => onNavigate('notes')}>
              <Target size={15} /> Focus: {weakestSubject.subject} ({weakestSubject.masteryPct}%)
            </button>
          )}
        </div>

        <div className="grid-2" style={{ gap: 10 }}>
          <div
            style={{ padding: 12, borderRadius: 10, background: 'var(--surface-2)', cursor: 'pointer' }}
            onClick={() => onNavigate('recall')}
          >
            <div className="muted" style={{ fontSize: '0.78rem' }}>Concepts Due (FSRS)</div>
            <div style={{ fontSize: '1.4rem', fontWeight: 700, color: 'var(--accent)' }}>{dueCards}</div>
          </div>
          <div
            style={{ padding: 12, borderRadius: 10, background: 'var(--surface-2)', cursor: 'pointer' }}
            onClick={() => onNavigate('recall')}
          >
            <div className="muted" style={{ fontSize: '0.78rem' }}>Prelims Accuracy</div>
            <div style={{ fontSize: '1.4rem', fontWeight: 700, color: 'var(--success)' }}>{accuracyPct}%</div>
          </div>
          <div
            style={{ padding: 12, borderRadius: 10, background: 'var(--surface-2)', cursor: 'pointer' }}
            onClick={() => onNavigate('digest')}
          >
            <div className="muted" style={{ fontSize: '0.78rem' }}>High-Yield Digest Clusters</div>
            <div style={{ fontSize: '1.4rem', fontWeight: 700 }}>{digestCount}</div>
          </div>
          <div
            style={{ padding: 12, borderRadius: 10, background: 'var(--surface-2)', cursor: 'pointer' }}
            onClick={() => onNavigate('recall')}
          >
            <div className="muted" style={{ fontSize: '0.78rem' }}>Unfixed Weaknesses</div>
            <div style={{ fontSize: '1.4rem', fontWeight: 700, color: 'var(--warning)' }}>{openMistakes}</div>
          </div>
        </div>
      </div>

      <div className="card">
        <div className="card-header">
          <h3 style={{ margin: 0, fontSize: '1rem', display: 'flex', alignItems: 'center', gap: 6 }}>
            <TrendingUp size={17} /> AIR-1 Daily Study Time Allocator
          </h3>
          <div className="pill-row" style={{ marginBottom: 0 }}>
            {[4, 6, 8, 12].map((h) => (
              <button
                key={h}
                className={`filter-pill ${hours === h ? 'active' : ''}`}
                onClick={() => setHours(h)}
              >
                {h}h
              </button>
            ))}
          </div>
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 6, fontSize: '0.88rem' }}>
          <div>• Static Syllabus Study (35%): <strong>{alloc.staticMinutes} min</strong></div>
          <div>• PYQs &amp; MCQ Practice (25%): <strong>{alloc.pyqMcqMinutes} min</strong></div>
          <div>• FSRS Active Recall (15%): <strong>{alloc.activeRecallMinutes} min</strong></div>
          <div>• Mains Answer Writing (15%): <strong>{alloc.mainsWritingMinutes} min</strong></div>
          <div>• Current Affairs Digest Cap (10%): <strong>{alloc.currentAffairsMinutes} min</strong></div>
        </div>
      </div>

      <div className="card">
        <h3 style={{ margin: '0 0 10px', fontSize: '1rem', display: 'flex', alignItems: 'center', gap: 6 }}>
          <Compass size={17} /> Strategic Geography &amp; Map Intelligence
        </h3>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          {GEO_ATLAS.map((g) => {
            const picked = geoAnswers[g.id];
            return (
              <div key={g.id} style={{ padding: 10, borderRadius: 10, background: 'var(--surface-2)' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 4 }}>
                  <strong>{g.name}</strong>
                  <span className="badge">{g.category}</span>
                </div>
                <div className="muted" style={{ fontSize: '0.8rem', marginBottom: 6 }}>
                  {g.region} — {g.upscSignificance}
                </div>
                <div style={{ fontWeight: 600, fontSize: '0.86rem', marginBottom: 6 }}>{g.quizPrompt}</div>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6 }}>
                  {g.quizOptions.map((opt, oi) => (
                    <button
                      key={oi}
                      className="btn-secondary"
                      style={{
                        fontSize: '0.78rem',
                        justifyContent: 'flex-start',
                        borderColor:
                          picked === oi
                            ? oi === g.answerIndex
                              ? 'var(--success)'
                              : 'var(--danger)'
                            : 'var(--border)',
                      }}
                      onClick={() => setGeoAnswers((prev) => ({ ...prev, [g.id]: oi }))}
                    >
                      {opt}
                    </button>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
