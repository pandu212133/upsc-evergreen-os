import { Eye, EyeOff, KeyRound, Lock, RefreshCw, ShieldCheck } from 'lucide-react';
import { useState } from 'react';
import type { ExamTrack } from '../db/syllabus';
import { discoverModels, testNimConnection } from '../engines/aiEngine';
import {
  clearEncryptedVault,
  hasEncryptedVault,
  loadGatewayConfig,
  saveEncryptedNimKey,
  saveGatewayConfig,
  unlockNimKey,
} from '../engines/vault';

interface Props {
  nimKey: string | null;
  onSetNimKey: (key: string | null) => void;
  theme: 'system' | 'light' | 'dark';
  onChangeTheme: (t: 'system' | 'light' | 'dark') => void;
  fontSize: 'sm' | 'md' | 'lg';
  onChangeFontSize: (s: 'sm' | 'md' | 'lg') => void;
  examTrack: ExamTrack;
  onChangeExamTrack: (e: ExamTrack) => void;
}

export function SettingsPage({
  nimKey,
  onSetNimKey,
  theme,
  onChangeTheme,
  fontSize,
  onChangeFontSize,
  examTrack,
  onChangeExamTrack,
}: Props) {
  const [cfg, setCfg] = useState(loadGatewayConfig);
  const [apiKeyInput, setApiKeyInput] = useState('');
  const [passphrase, setPassphrase] = useState('');
  const [showKey, setShowKey] = useState(false);
  const [showPass, setShowPass] = useState(false);
  const [models, setModels] = useState<Array<{ id: string; tier: 'fast' | 'deep' }>>([]);
  const [status, setStatus] = useState<{ text: string; error?: boolean } | null>(null);
  const [vaultExists, setVaultExists] = useState(hasEncryptedVault);

  async function handleSaveVault() {
    setStatus(null);
    try {
      await saveEncryptedNimKey(apiKeyInput, passphrase);
      onSetNimKey(apiKeyInput.trim());
      setVaultExists(true);
      setApiKeyInput('');
      setPassphrase('');
      setStatus({ text: 'NVIDIA NIM key encrypted locally (PBKDF2-SHA-256 + AES-GCM-256) and unlocked.' });
    } catch (err) {
      setStatus({ text: (err as Error).message, error: true });
    }
  }

  async function handleUnlockVault() {
    setStatus(null);
    try {
      const key = await unlockNimKey(passphrase);
      onSetNimKey(key);
      setPassphrase('');
      setStatus({ text: 'AI Vault unlocked for this session.' });
    } catch (err) {
      setStatus({ text: (err as Error).message, error: true });
    }
  }

  async function handleTestConnection() {
    setStatus(null);
    try {
      const res = await testNimConnection(nimKey, cfg.fastModel);
      setStatus({ text: res.message, error: !res.ok });
    } catch (err) {
      setStatus({ text: (err as Error).message, error: true });
    }
  }

  async function handleDiscoverModels() {
    setStatus(null);
    try {
      const res = await discoverModels(nimKey);
      setModels(res.models);
      const updated = {
        ...cfg,
        fastModel: res.recommendedFast,
        deepModel: res.recommendedDeep,
      };
      setCfg(updated);
      saveGatewayConfig(updated);
      setStatus({ text: `Discovered ${res.models.length} live NVIDIA NIM models.` });
    } catch (err) {
      setStatus({ text: (err as Error).message, error: true });
    }
  }

  function handleSaveConfig() {
    saveGatewayConfig(cfg);
    setStatus({ text: 'Gateway & model routing preferences saved.' });
  }

  return (
    <div>
      {status && (
        <div className={`status-banner ${status.error ? 'error' : ''}`}>{status.text}</div>
      )}

      <div className="card">
        <div className="card-header">
          <div>
            <h2 style={{ margin: 0, fontSize: '1.15rem', display: 'flex', alignItems: 'center', gap: 8 }}>
              <ShieldCheck size={18} /> Mode A: Encrypted NVIDIA NIM Vault (BYOK)
            </h2>
            <p className="muted" style={{ margin: '4px 0 0' }}>
              Encrypted locally with PBKDF2-SHA-256 (150,000 iterations) + AES-GCM-256. Never stored in plaintext.
            </p>
          </div>
          <span className={`badge ${nimKey ? 'success' : 'warning'}`}>
            {nimKey ? 'Unlocked' : vaultExists ? 'Locked' : 'Not Set'}
          </span>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          {!vaultExists || !nimKey ? (
            <>
              <div style={{ position: 'relative' }}>
                <input
                  type={showKey ? 'text' : 'password'}
                  placeholder="Enter nvapi-... key (only needed when creating/updating vault)"
                  value={apiKeyInput}
                  onChange={(e) => setApiKeyInput(e.target.value)}
                />
                <button
                  type="button"
                  className="btn-secondary"
                  style={{ position: 'absolute', right: 6, top: 6, padding: '4px 8px' }}
                  onClick={() => setShowKey((s) => !s)}
                >
                  {showKey ? <EyeOff size={15} /> : <Eye size={15} />}
                </button>
              </div>

              <div style={{ position: 'relative' }}>
                <input
                  type={showPass ? 'text' : 'password'}
                  placeholder="Vault passphrase (8+ characters)"
                  value={passphrase}
                  onChange={(e) => setPassphrase(e.target.value)}
                />
                <button
                  type="button"
                  className="btn-secondary"
                  style={{ position: 'absolute', right: 6, top: 6, padding: '4px 8px' }}
                  onClick={() => setShowPass((s) => !s)}
                >
                  {showPass ? <EyeOff size={15} /> : <Eye size={15} />}
                </button>
              </div>

              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                {apiKeyInput && (
                  <button className="btn-primary" onClick={handleSaveVault}>
                    <KeyRound size={15} /> Encrypt &amp; Save Key
                  </button>
                )}
                {vaultExists && (
                  <button className="btn-primary" onClick={handleUnlockVault}>
                    <Lock size={15} /> Unlock Vault
                  </button>
                )}
              </div>
            </>
          ) : (
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
              <button className="btn-primary" onClick={handleTestConnection}>
                Test NIM Connection
              </button>
              <button className="btn-secondary" onClick={handleDiscoverModels}>
                <RefreshCw size={15} /> Discover Live Models
              </button>
              <button className="btn-secondary" onClick={() => onSetNimKey(null)}>
                Lock Vault
              </button>
              <button
                className="btn-danger"
                onClick={() => {
                  clearEncryptedVault();
                  onSetNimKey(null);
                  setVaultExists(false);
                  setStatus({ text: 'Cleared encrypted key from browser storage.' });
                }}
              >
                Erase Vault
              </button>
            </div>
          )}
        </div>
      </div>

      <div className="card">
        <h3 style={{ margin: '0 0 10px' }}>Mode B &amp; Capability Model Routing</h3>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <label>
            <div className="muted" style={{ marginBottom: 4 }}>Cloudflare Worker Gateway URL</div>
            <input
              type="url"
              value={cfg.gatewayUrl}
              onChange={(e) => setCfg({ ...cfg, gatewayUrl: e.target.value })}
            />
          </label>
          <label>
            <div className="muted" style={{ marginBottom: 4 }}>Optional Gateway Token (Mode B)</div>
            <input
              type="password"
              placeholder="X-Gateway-Token (optional if using BYOK)"
              value={cfg.gatewayToken}
              onChange={(e) => setCfg({ ...cfg, gatewayToken: e.target.value })}
            />
          </label>
          <label>
            <div className="muted" style={{ marginBottom: 4 }}>Fast Triage Model</div>
            {models.length > 0 ? (
              <select
                value={cfg.fastModel}
                onChange={(e) => setCfg({ ...cfg, fastModel: e.target.value })}
              >
                {models.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.id} ({m.tier})
                  </option>
                ))}
              </select>
            ) : (
              <input
                type="text"
                value={cfg.fastModel}
                onChange={(e) => setCfg({ ...cfg, fastModel: e.target.value })}
              />
            )}
          </label>
          <label>
            <div className="muted" style={{ marginBottom: 4 }}>Deep Reasoning &amp; Synthesis Model</div>
            {models.length > 0 ? (
              <select
                value={cfg.deepModel}
                onChange={(e) => setCfg({ ...cfg, deepModel: e.target.value })}
              >
                {models.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.id} ({m.tier})
                  </option>
                ))}
              </select>
            ) : (
              <input
                type="text"
                value={cfg.deepModel}
                onChange={(e) => setCfg({ ...cfg, deepModel: e.target.value })}
              />
            )}
          </label>
          <button className="btn-primary" onClick={handleSaveConfig}>
            Save Routing Settings
          </button>
        </div>
      </div>

      <div className="card">
        <h3 style={{ margin: '0 0 10px' }}>Target Examination Lens</h3>
        <div className="pill-row" style={{ marginBottom: 14 }}>
          {(
            [
              { id: 'BOTH', label: 'Combined (UPSC + AP Group 1)' },
              { id: 'UPSC', label: 'UPSC CSE Only' },
              { id: 'APPSC', label: 'APPSC Group 1 Focus' },
            ] as const
          ).map((item) => (
            <button
              key={item.id}
              className={`filter-pill ${examTrack === item.id ? 'active' : ''}`}
              onClick={() => onChangeExamTrack(item.id)}
            >
              {item.label}
            </button>
          ))}
        </div>

        <h3 style={{ margin: '0 0 10px' }}>Appearance &amp; Readability</h3>
        <div className="pill-row">
          {(['system', 'light', 'dark'] as const).map((t) => (
            <button
              key={t}
              className={`filter-pill ${theme === t ? 'active' : ''}`}
              onClick={() => onChangeTheme(t)}
            >
              Theme: {t}
            </button>
          ))}
        </div>
        <div className="pill-row" style={{ marginBottom: 0 }}>
          {(['sm', 'md', 'lg'] as const).map((s) => (
            <button
              key={s}
              className={`filter-pill ${fontSize === s ? 'active' : ''}`}
              onClick={() => onChangeFontSize(s)}
            >
              Font: {s.toUpperCase()}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
