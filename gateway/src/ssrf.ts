/**
 * Strict SSRF guard and safe HTTPS fetcher with manual redirect validation.
 */

const MAX_REDIRECTS = 4;
const MAX_BODY_BYTES = 1_500_000; // 1.5 MB cap

export class SsrfBlockedError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'SsrfBlockedError';
  }
}

function isPrivateOrReservedIpv4(ip: string): boolean {
  const parts = ip.split('.').map(Number);
  if (parts.length !== 4 || parts.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) {
    return false;
  }
  const [a, b] = parts;
  if (a === 0) return true; // 0.0.0.0/8
  if (a === 10) return true; // 10.0.0.0/8 (RFC1918)
  if (a === 127) return true; // 127.0.0.0/8 (loopback)
  if (a === 169 && b === 254) return true; // 169.254.0.0/16 (link-local / metadata)
  if (a === 172 && b >= 16 && b <= 31) return true; // 172.16.0.0/12 (RFC1918)
  if (a === 192 && b === 168) return true; // 192.168.0.0/16 (RFC1918)
  if (a === 100 && b >= 64 && b <= 127) return true; // 100.64.0.0/10 (CGNAT)
  if (a >= 224) return true; // multicast / reserved
  return false;
}

function isBlockedHost(hostname: string): boolean {
  const host = hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (!host) return true;

  if (
    host === 'localhost' ||
    host.endsWith('.localhost') ||
    host.endsWith('.local') ||
    host.endsWith('.internal') ||
    host === 'metadata.google.internal'
  ) {
    return true;
  }

  // Block integer/hex/octal IP obfuscations (e.g. 2130706433, 0x7f000001, 0177.0.0.1)
  if (/^\d+$/.test(host) || /^0x[0-9a-f]+$/i.test(host)) {
    return true;
  }
  if (/^0\d+\./.test(host)) {
    return true;
  }

  if (isPrivateOrReservedIpv4(host)) {
    return true;
  }

  // IPv6 loopback, ULA (fc00::/7), link-local (fe80::/10), v4-mapped
  if (host.includes(':')) {
    if (
      host === '::1' ||
      host === '::' ||
      host.startsWith('fc') ||
      host.startsWith('fd') ||
      host.startsWith('fe8') ||
      host.startsWith('fe9') ||
      host.startsWith('fea') ||
      host.startsWith('feb') ||
      host.includes('::ffff:')
    ) {
      return true;
    }
  }

  return false;
}

/**
 * Validates that a URL is strictly HTTPS, port 443 (or default), has no credentials,
 * and does not target localhost, private RFC1918, or link-local addresses.
 */
export function validateSafeHttpsUrl(rawUrl: string): URL {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    throw new SsrfBlockedError('Invalid URL format.');
  }

  if (parsed.protocol !== 'https:') {
    throw new SsrfBlockedError('Only HTTPS URLs are permitted.');
  }
  if (parsed.username || parsed.password) {
    throw new SsrfBlockedError('URLs containing credentials are blocked.');
  }
  if (parsed.port && parsed.port !== '443') {
    throw new SsrfBlockedError('Only default HTTPS port 443 is permitted.');
  }
  if (isBlockedHost(parsed.hostname)) {
    throw new SsrfBlockedError(`Blocked target host: ${parsed.hostname}`);
  }
  return parsed;
}

export function decodeHtmlEntities(input: string): string {
  const named: Record<string, string> = {
    '&amp;': '&',
    '&lt;': '<',
    '&gt;': '>',
    '&quot;': '"',
    '&#39;': "'",
    '&apos;': "'",
    '&lsquo;': "'",
    '&rsquo;': "'",
    '&ldquo;': '"',
    '&rdquo;': '"',
    '&ndash;': '-',
    '&mdash;': ' - ',
    '&nbsp;': ' ',
    '&hellip;': '...',
    '&rsquor;': "'",
  };

  return input
    .replace(/&[a-zA-Z0-9#]+;/g, (entity) => {
      if (named[entity]) return named[entity];
      if (entity.startsWith('&#x') || entity.startsWith('&#X')) {
        const code = Number.parseInt(entity.slice(3, -1), 16);
        return Number.isFinite(code) && code > 0 ? String.fromCodePoint(code) : '';
      }
      if (entity.startsWith('&#')) {
        const code = Number.parseInt(entity.slice(2, -1), 10);
        return Number.isFinite(code) && code > 0 ? String.fromCodePoint(code) : '';
      }
      return entity;
    })
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '');
}

export function stripHtmlToCleanText(html: string): { title: string; text: string } {
  const titleMatch = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  const title = titleMatch ? decodeHtmlEntities(titleMatch[1]).replace(/\s+/g, ' ').trim() : '';

  const withoutScripts = html
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<noscript[\s\S]*?<\/noscript>/gi, ' ')
    .replace(/<svg[\s\S]*?<\/svg>/gi, ' ')
    .replace(/<(nav|footer|header|aside)[^>]*>[\s\S]*?<\/\1>/gi, ' ');

  const withBreaks = withoutScripts.replace(/<\/(p|div|h[1-6]|li|tr|article|section|br)>/gi, '\n');
  const plain = decodeHtmlEntities(withBreaks.replace(/<[^>]+>/g, ' '));
  const lines = plain
    .split('\n')
    .map((line) => line.replace(/\s+/g, ' ').trim())
    .filter((line) => line.length > 0);

  return {
    title,
    text: lines.join('\n').slice(0, 40_000),
  };
}

export interface SafeFetchResult {
  finalUrl: string;
  contentType: string;
  title: string;
  untrustedText: string;
  rawText: string;
}

/**
 * Fetches an external HTTPS URL with manual redirect validation and wraps extracted
 * content inside <UNTRUSTED_DATA> boundaries against prompt injection.
 */
export async function safeFetchExternal(rawUrl: string): Promise<SafeFetchResult> {
  let currentUrl = validateSafeHttpsUrl(rawUrl);

  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    const response = await fetch(currentUrl.toString(), {
      method: 'GET',
      redirect: 'manual',
      signal: AbortSignal.timeout(10_000),
      headers: {
        'User-Agent': 'UPSC-Evergreen-OS/1.0 (+https://github.com)',
        Accept: 'text/html,application/xhtml+xml,application/xml,text/plain;q=0.9,*/*;q=0.8',
      },
    });

    if (response.status >= 300 && response.status < 400) {
      const location = response.headers.get('location');
      if (!location) {
        throw new SsrfBlockedError('Redirect response missing Location header.');
      }
      const resolved = new URL(location, currentUrl).toString();
      currentUrl = validateSafeHttpsUrl(resolved);
      continue;
    }

    if (!response.ok) {
      throw new Error(`Upstream returned HTTP ${response.status}`);
    }

    const contentType = response.headers.get('content-type') || 'text/plain';
    const declaredLen = Number(response.headers.get('content-length') || '0');
    if (declaredLen > MAX_BODY_BYTES) {
      throw new Error('Response exceeds 1.5 MB safety limit.');
    }

    const chunks: Uint8Array[] = [];
    let totalBytes = 0;
    if (response.body) {
      const reader = response.body.getReader();
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        if (value) {
          totalBytes += value.byteLength;
          if (totalBytes > MAX_BODY_BYTES) {
            await reader.cancel();
            throw new Error('Response exceeds 1.5 MB safety limit.');
          }
          chunks.push(value);
        }
      }
    }

    const buffer = new Uint8Array(totalBytes);
    let offset = 0;
    for (const chunk of chunks) {
      buffer.set(chunk, offset);
      offset += chunk.byteLength;
    }

    const rawBody = new TextDecoder('utf-8', { fatal: false, ignoreBOM: false }).decode(buffer);
    const isHtml = contentType.includes('html') || rawBody.trimStart().startsWith('<');
    const extracted = isHtml
      ? stripHtmlToCleanText(rawBody)
      : { title: '', text: decodeHtmlEntities(rawBody).slice(0, 40_000) };

    return {
      finalUrl: currentUrl.toString(),
      contentType,
      title: extracted.title,
      rawText: extracted.text,
      untrustedText: `<UNTRUSTED_DATA source="${currentUrl.toString()}">\n${extracted.text}\n</UNTRUSTED_DATA>`,
    };
  }

  throw new SsrfBlockedError('Exceeded maximum safe redirect hops.');
}
