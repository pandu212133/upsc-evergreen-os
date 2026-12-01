import { CheckCircle2, Download, FileText, Upload } from 'lucide-react';
import { useEffect, useState } from 'react';
import { db, exportFullBackupJson, importFullBackupJson, type EvergreenNote } from '../db/database';
import {
  downloadBlob,
  exportNotesToA4Pdf,
  exportNotesToCsv,
  exportNotesToDocx,
  notesToMarkdown,
} from '../engines/exportEngine';

export function RecallPage({ refreshSignal, onImported }: { refreshSignal: number; onImported: () => void }) {
  const [notes, setNotes] = useState<EvergreenNote[]>([]);
  const [status, setStatus] = useState<string | null>(null);

  useEffect(() => {
    db.notes.toArray().then(setNotes);
  }, [refreshSignal]);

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

  async function handleJsonBackup() {
    const json = await exportFullBackupJson();
    downloadBlob(new Blob([json], { type: 'application/json' }), 'upsc-evergreen-backup.json');
    setStatus('Exported full JSON backup.');
  }

  async function handleJsonRestore(file: File) {
    const text = await file.text();
    const count = await importFullBackupJson(text);
    setStatus(`Restored ${count} Evergreen Notes from JSON backup.`);
    onImported();
  }

  return (
    <div>
      <div className="card">
        <h2 style={{ margin: '0 0 6px', fontSize: '1.15rem' }}>
          Active Recall Queue ({dueNotes.length} Due Today)
        </h2>
        <p className="muted" style={{ margin: 0 }}>
          Spaced repetition ensures Prelims facts &amp; Mains frameworks stay exam-ready.
        </p>
      </div>

      {status && <div className="status-banner">{status}</div>}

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
    </div>
  );
}
