import DOMPurify from 'dompurify';
import { FileUp, Globe, Sparkles } from 'lucide-react';
import { useState } from 'react';
import { upsertEvergreenNote } from '../db/database';
import { synthesizeUpscNote } from '../engines/aiEngine';
import { extractTextFromFile } from '../engines/extractor';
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
  const [progress, setProgress] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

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
      const result = await extractTextFromFile(file, (msg) => setProgress(msg));
      setTitle(file.name.replace(/\.[^.]+$/, ''));
      setExtractedText(`<UNTRUSTED_DATA source="${file.name}">\n${result.text}\n</UNTRUSTED_DATA>`);
      setSourceUrl('');
      setProgress(
        result.usedOcr
          ? 'Completed OCR extraction via Tesseract.js.'
          : 'Extracted multi-column PDF/text cleanly.'
      );
    } catch (err) {
      setError((err as Error).message);
      setProgress(null);
    } finally {
      setBusy(false);
    }
  }

  async function handleSynthesize() {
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
        <h2 style={{ margin: '0 0 6px', fontSize: '1.15rem' }}>PDF, OCR &amp; URL Clipper</h2>
        <p className="muted" style={{ margin: '0 0 12px' }}>
          Clip PRS/PIB/editorial URLs safely or upload Yojana/coaching PDFs &amp; photos (with local Tesseract OCR).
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
          <FileUp size={16} /> Upload PDF, Image (OCR), or Markdown/Text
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

      {extractedText && (
        <div className="card">
          <div className="card-header">
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Evergreen Topic Title"
            />
            <button className="btn-primary" onClick={handleSynthesize} disabled={busy}>
              <Sparkles size={15} /> Synthesize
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
