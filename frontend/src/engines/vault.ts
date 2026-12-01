/**
 * Local Credential Vault using Web Crypto PBKDF2-SHA-256 (150,000 iterations) + AES-GCM-256.
 * Keys never leave the browser unencrypted at rest.
 */

const VAULT_STORAGE_KEY = 'upsc_os_encrypted_nim_vault_v1';
const GATEWAY_CONFIG_KEY = 'upsc_os_gateway_config_v1';
const PBKDF2_ITERATIONS = 150_000;

interface EncryptedVaultPayload {
  salt: string;
  iv: string;
  ciphertext: string;
  updatedAt: string;
}

export interface GatewayConfig {
  gatewayUrl: string;
  gatewayToken: string;
  fastModel: string;
  deepModel: string;
}

function toBase64(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

function fromBase64(b64: string): Uint8Array {
  const binary = atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

async function deriveAesKey(passphrase: string, salt: Uint8Array): Promise<CryptoKey> {
  const enc = new TextEncoder();
  const baseKey = await crypto.subtle.importKey(
    'raw',
    enc.encode(passphrase),
    'PBKDF2',
    false,
    ['deriveKey']
  );

  return crypto.subtle.deriveKey(
    {
      name: 'PBKDF2',
      salt: salt as BufferSource,
      iterations: PBKDF2_ITERATIONS,
      hash: 'SHA-256',
    },
    baseKey,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  );
}

export function hasEncryptedVault(): boolean {
  return Boolean(localStorage.getItem(VAULT_STORAGE_KEY));
}

export async function saveEncryptedNimKey(apiKey: string, passphrase: string): Promise<void> {
  const trimmedKey = apiKey.trim();
  if (!trimmedKey.startsWith('nvapi-')) {
    throw new Error('NVIDIA NIM API key must start with "nvapi-".');
  }
  if (passphrase.length < 8) {
    throw new Error('Vault passphrase must be at least 8 characters.');
  }

  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const aesKey = await deriveAesKey(passphrase, salt);
  const encoded = new TextEncoder().encode(trimmedKey);
  const cipherBuffer = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, aesKey, encoded);

  const payload: EncryptedVaultPayload = {
    salt: toBase64(salt),
    iv: toBase64(iv),
    ciphertext: toBase64(new Uint8Array(cipherBuffer)),
    updatedAt: new Date().toISOString(),
  };
  localStorage.setItem(VAULT_STORAGE_KEY, JSON.stringify(payload));
}

export async function unlockNimKey(passphrase: string): Promise<string> {
  const raw = localStorage.getItem(VAULT_STORAGE_KEY);
  if (!raw) {
    throw new Error('No encrypted NVIDIA NIM key found in vault.');
  }
  const payload = JSON.parse(raw) as EncryptedVaultPayload;
  const salt = fromBase64(payload.salt);
  const iv = fromBase64(payload.iv);
  const ciphertext = fromBase64(payload.ciphertext);
  const aesKey = await deriveAesKey(passphrase, salt);

  try {
    const plainBuffer = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: iv as BufferSource },
      aesKey,
      ciphertext as BufferSource
    );
    return new TextDecoder().decode(plainBuffer);
  } catch {
    throw new Error('Incorrect vault passphrase.');
  }
}

export function clearEncryptedVault(): void {
  localStorage.removeItem(VAULT_STORAGE_KEY);
}

export function loadGatewayConfig(): GatewayConfig {
  const defaultUrl = import.meta.env.VITE_GATEWAY_URL || 'https://upsc-evergreen-gateway.pandu-harry.workers.dev';
  try {
    const raw = localStorage.getItem(GATEWAY_CONFIG_KEY);
    if (!raw) {
      return {
        gatewayUrl: defaultUrl,
        gatewayToken: '',
        fastModel: 'meta/llama-3.1-8b-instruct',
        deepModel: 'deepseek-ai/deepseek-r1',
      };
    }
    const parsed = JSON.parse(raw) as Partial<GatewayConfig>;
    return {
      gatewayUrl: parsed.gatewayUrl || defaultUrl,
      gatewayToken: parsed.gatewayToken || '',
      fastModel: parsed.fastModel || 'meta/llama-3.1-8b-instruct',
      deepModel: parsed.deepModel || 'deepseek-ai/deepseek-r1',
    };
  } catch {
    return {
      gatewayUrl: defaultUrl,
      gatewayToken: '',
      fastModel: 'meta/llama-3.1-8b-instruct',
      deepModel: 'deepseek-ai/deepseek-r1',
    };
  }
}

export function saveGatewayConfig(config: GatewayConfig): void {
  localStorage.setItem(GATEWAY_CONFIG_KEY, JSON.stringify(config));
}
