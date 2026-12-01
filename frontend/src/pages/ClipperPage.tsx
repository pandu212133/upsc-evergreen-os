import DOMPurify from 'dompurify';
import { FileUp, Globe, Play, Sparkles, Trash2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import { db, upsertEvergreenNote, type DocumentJob } from '../db/database';
import { synthesizeUpscNote } from '../engines/aiEngine';
import { extractFullDocument } from '../engines/extractor';
import { loadGatewayConfig } from '../engines/vault';

interface Props {
  nimKey: string | null;
  onOpenVault: () => void;
  onNoteSaved: () => void;
}

export function ClipperPage({ nimKey, onOpenVault, onNoteSaved }: Props) {
  const [urlInput, setUrlInput] = useState('');
  const [title, setTitle] = useState('');
  const [extractedText, setExtractedText] = useState('');
  const [sourceUrl, setSourceUrl] = useState('');
  const [jobs, setJobs] = useState<DocumentJob[]>([]);
  const [progress, setProgress] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    db.processingJobs.orderBy('updatedAt').reverse().toArray().then(setJobs);
  }, []);

  async function handleFetchUrl() {
    if (!urlInput.trim()) return;
    setBusy(true);
    setError(null);
    setProgress('Fetching URL via SSRF-protected Cloudflare Worker...');
    try {
      const cfg = loadGatewayConfig();
      const res = await fetch(`${cfg.gatewayUrl.replace(/\/$/, '')}/api/fetch`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url: urlInput.trim() }),
      });
      const data = (await res.json()) as {
        ok: boolean;
        title?: string;
        rawText?: string;
        untrustedText?: string;
        finalUrl?: string;
        error?: string;
      };
      if (!res.ok || !data.ok) {
        throw new Error(data.error || `HTTP ${res.status}`);
      }
      setTitle(DOMPurify.sanitize(data.title || 'Clipped Web Article', { ALLOWED_TAGS: [] }));
      setExtractedText(data.untrustedText || data.rawText || '');
      setSourceUrl(data.finalUrl || urlInput.trim());
      setProgress('Article extracted safely inside <UNTRUSTED_DATA> boundary.');
    } catch (err) {
      setError((err as Error).message);
      setProgress(null);
    } finally {
      setBusy(false);
    }
  }

  async function handleFileUpload(file: File) {
    setBusy(true);
    setError(null);
    try {
      const result = await extractFullDocument(file, (msg) => setProgress(msg));
      const baseName = file.name.replace(/\.[^.]+$/, '');
      setTitle(baseName);
      setExtractedText(`<UNTRUSTED_DATA source="${file.name}">\n${result.fullText.slice(0, 35_000)}\n</UNTRUSTED_DATA>`);
      setSourceUrl('');

      const job: DocumentJob = {
        id: `job-${Date.now()}`,
        filename: file.name,
        chunks: result.chunks,
        coverage: result.coverage,
        completedChunkIndices: [],
        status: 'ready',
        updatedAt: new Date().toISOString(),
      };
      await db.processingJobs.put(job);
      setJobs((prev) => [job, ...prev]);
      setProgress(
        `Extracted ${result.coverage.totalPages} page(s) (${result.coverage.coveragePct}% coverage: ${result.coverage.textPages} text, ${result.coverage.ocrPages} OCR, ${result.coverage.failedPages.length} failed) into ${result.chunks.length} synthesis chunk(s).`
      );
    } catch (err) {
      setError((err as Error).message);
      setProgress(null);
    } finally {
      setBusy(false);
    }
  }

  async function runDocumentJob(job: DocumentJob) {
    if (!nimKey) {
      onOpenVault();
      return;
    }
    setBusy(true);
    setError(null);
    let current = { ...job, status: 'synthesizing' as DocumentJob['status'], updatedAt: new Date().toISOString() };
    await db.processingJobs.put(current);
    setJobs((prev) => prev.map((j) => (j.id === current.id ? current : j)));

    try {
      for (const chunk of current.chunks) {
        if (current.completedChunkIndices.includes(chunk.index)) continue;
        setProgress(
          `Synthesizing ${current.filename}: chunk ${chunk.index + 1}/${current.chunks.length} (Pages ${chunk.startPage}-${chunk.endPage})...`
        );
        const notePayload = await synthesizeUpscNote({
          sourceTitle: `${current.filename.replace(/\.[^.]+$/, '')} (pp. ${chunk.startPage}-${chunk.endPage})`,
          sourceText: `<UNTRUSTED_DATA source="${current.filename} p.${chunk.startPage}-${chunk.endPage}">\n${chunk.text}\n</UNTRUSTED_DATA>`,
          nimKey,
          useDeepModel: true,
        });
        await upsertEvergreenNote({
          ...notePayload,
          sources: [
            {
              title: `${current.filename} (Pages ${chunk.startPage}-${chunk.endPage})`,
              url: `local://${encodeURIComponent(current.filename)}#page=${chunk.startPage}`,
              addedAt: new Date().toISOString(),
            },
          ],
        });
        current = {
          ...current,
          completedChunkIndices: [...current.completedChunkIndices, chunk.index],
          updatedAt: new Date().toISOString(),
        };
        await db.processingJobs.put(current);
        setJobs((prev) => prev.map((j) => (j.id === current.id ? current : j)));
        onNoteSaved();
      }
      current = { ...current, status: 'completed', updatedAt: new Date().toISOString() };
      await db.processingJobs.put(current);
      setJobs((prev) => prev.map((j) => (j.id === current.id ? current : j)));
      setProgress(`Completed full synthesis of ${current.filename} (${current.chunks.length} chunks).`);
    } catch (err) {
      current = {
        ...current,
        status: 'paused',
        lastError: (err as Error).message,
        updatedAt: new Date().toISOString(),
      };
      await db.processingJobs.put(current);
      setJobs((prev) => prev.map((j) => (j.id === current.id ? current : j)));
      setError(`Paused at chunk ${current.completedChunkIndices.length + 1}: ${(err as Error).message}`);
    } finally {
      setBusy(false);
    }
  }

  async function handleSynthesizeUrlText() {
    if (!nimKey) {
      onOpenVault();
      return;
    }
    if (!extractedText.trim()) return;
    setBusy(true);
    setError(null);
    setProgress('Synthesizing dual-track UPSC note with NVIDIA NIM...');
    try {
      const notePayload = await synthesizeUpscNote({
        sourceTitle: title || 'Uploaded Study Material',
        sourceText: extractedText,
        sourceUrl: sourceUrl || undefined,
        nimKey,
        useDeepModel: true,
      });
      const saved = await upsertEvergreenNote({
        ...notePayload,
        sources: sourceUrl
          ? [{ title: title || sourceUrl, url: sourceUrl, addedAt: new Date().toISOString() }]
          : [],
      });
      setProgress(`Saved & merged into Evergreen Note: "${saved.title}" (${saved.gsPaper})`);
      onNoteSaved();
    } catch (err) {
      setError((err as Error).message);
      setProgress(null);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div>
      <div className="card">
        <h2 style={{ margin: '0 0 6px', fontSize: '1.15rem' }}>Full-PDF, OCR &amp; URL Clipper</h2>
        <p className="muted" style={{ margin: '0 0 12px' }}>
          100% page coverage (mixed text + scanned OCR), explicit coverage reports, and resumable chunked synthesis.
        </p>

        <div style={{ display: 'flex', gap: 8, marginBottom: 12 }}>
          <input
            type="url"
            placeholder="https://prsindia.org/..."
            value={urlInput}
            onChange={(e) => setUrlInput(e.target.value)}
          />
          <button className="btn-primary" onClick={handleFetchUrl} disabled={busy}>
            <Globe size={15} /> Fetch
          </button>
        </div>

        <label
          className="btn-secondary"
          style={{ width: '100%', justifyContent: 'center', cursor: 'pointer' }}
        >
          <FileUp size={16} /> Upload Full PDF, Image (OCR), or Markdown/Text
          <input
            type="file"
            accept=".pdf,.txt,.md,image/*"
            style={{ display: 'none' }}
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) handleFileUpload(f);
            }}
          />
        </label>
      </div>

      {progress && <div className="status-banner">{progress}</div>}
      {error && <div className="status-banner error">{error}</div>}

      {jobs.length > 0 && (
        <div className="card">
          <h3 style={{ margin: '0 0 10px', fontSize: '1rem' }}>Resumable Document Queue ({jobs.length})</h3>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            {jobs.map((job) => (
              <div
                key={job.id}
                style={{
                  padding: 12,
                  borderRadius: 10,
                  background: 'var(--surface-2)',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 6,
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                  <strong>{job.filename}</strong>
                  <span className={`badge ${job.status === 'completed' ? 'success' : 'warning'}`}>
                    {job.status} ({job.completedChunkIndices.length}/{job.chunks.length} chunks)
                  </span>
                </div>
                <div className="muted" style={{ fontSize: '0.8rem' }}>
                  Coverage: {job.coverage.coveragePct}% • {job.coverage.totalPages} pages ({job.coverage.textPages} text, {job.coverage.ocrPages} OCR, {job.coverage.failedPages.length} failed)
                </div>
                <div style={{ display: 'flex', gap: 8 }}>
                  {job.status !== 'completed' && (
                    <button className="btn-primary" onClick={() => runDocumentJob(job)} disabled={busy}>
                      <Play size={14} /> {job.completedChunkIndices.length > 0 ? 'Resume Synthesis' : 'Start Full Synthesis'}
                    </button>
                  )}
                  <button
                    className="btn-danger"
                    onClick={async () => {
                      await db.processingJobs.delete(job.id);
                      setJobs((prev) => prev.filter((j) => j.id !== job.id));
                    }}
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {extractedText && (
        <div className="card">
          <div className="card-header">
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Evergreen Topic Title"
            />
            <button className="btn-primary" onClick={handleSynthesizeUrlText} disabled={busy}>
              <Sparkles size={15} /> Synthesize Preview
            </button>
          </div>
          <textarea
            rows={10}
            value={extractedText}
            onChange={(e) => setExtractedText(e.target.value)}
          />
        </div>
      )}
    </div>
  );
}
