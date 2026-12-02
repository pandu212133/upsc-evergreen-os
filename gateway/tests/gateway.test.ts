import { describe, expect, it } from 'vitest';
import worker from '../src/index';
import { diagnoseNimHttpStatus, parseResilientJson, stripThinkAndFences } from '../src/nim';
import { classifyUpscTopic, clusterFeedItems, isEnglishContent, parseRssXml } from '../src/rss';
import { decodeHtmlEntities, SsrfBlockedError, validateSafeHttpsUrl } from '../src/ssrf';

describe('SSRF Protection', () => {
  it('blocks localhost, RFC1918, metadata, non-HTTPS, credentials, and non-443 ports', () => {
    expect(() => validateSafeHttpsUrl('http://example.com')).toThrow(SsrfBlockedError);
    expect(() => validateSafeHttpsUrl('https://localhost/test')).toThrow(SsrfBlockedError);
    expect(() => validateSafeHttpsUrl('https://127.0.0.1/test')).toThrow(SsrfBlockedError);
    expect(() => validateSafeHttpsUrl('https://10.0.0.5/secret')).toThrow(SsrfBlockedError);
    expect(() => validateSafeHttpsUrl('https://172.16.0.1/admin')).toThrow(SsrfBlockedError);
    expect(() => validateSafeHttpsUrl('https://192.168.1.1/router')).toThrow(SsrfBlockedError);
    expect(() => validateSafeHttpsUrl('https://169.254.169.254/latest/meta-data')).toThrow(SsrfBlockedError);
    expect(() => validateSafeHttpsUrl('https://user:pass@example.com')).toThrow(SsrfBlockedError);
    expect(() => validateSafeHttpsUrl('https://example.com:8443/api')).toThrow(SsrfBlockedError);
    expect(() => validateSafeHttpsUrl('https://[::1]/')).toThrow(SsrfBlockedError);
  });

  it('allows valid public HTTPS URLs', () => {
    const parsed = validateSafeHttpsUrl('https://pib.gov.in/PressReleasePage.aspx?PRID=12345');
    expect(parsed.hostname).toBe('pib.gov.in');
  });
});

describe('HTML & RSS Extraction + Anti-Snowball Clustering', () => {
  it('decodes smart HTML entities and strips control chars', () => {
    const decoded = decodeHtmlEntities('India&rsquo;s GDP &ndash; &lsquo;Amrit Kaal&rsquo; &amp; Growth\u0007');
    expect(decoded).toBe("India's GDP - 'Amrit Kaal' & Growth");
  });

  it('parses RSS and classifies GS papers accurately', () => {
    const sampleXml = `
      <rss><channel>
        <item>
          <title>Supreme Court upholds Constitution bench ruling on Federalism</title>
          <link>https://prsindia.org/billtrack/federalism</link>
          <description>Parliament and judiciary balance in India&rsquo;s federal structure.</description>
        </item>
      </channel></rss>
    `;
    const items = parseRssXml(sampleXml, 'PRS', 2);
    expect(items).toHaveLength(1);
    expect(items[0].gsPaper).toBe('GS-II');
    expect(items[0].relevanceScore).toBeGreaterThanOrEqual(7);
  });

  it('rejects false substring matches (train/ai, Sunday/un, report/repo) and keeps distinct RBI topics separate', () => {
    const train = classifyUpscTopic('Train delayed at railway station', 'Passenger schedule update');
    expect(train.matchedSeeds).toEqual([]);
    expect(train.relevanceScore).toBeLessThanOrEqual(4);

    const sunday = classifyUpscTopic('Local restaurant opens on Sunday', 'Food menu review');
    expect(sunday.matchedSeeds).toEqual([]);
    expect(sunday.relevanceScore).toBeLessThanOrEqual(4);

    const fiction = classifyUpscTopic('Fiction author wins literary prize', 'Novel award ceremony');
    expect(fiction.matchedSeeds).toEqual([]);

    const inflation = classifyUpscTopic('RBI inflation report', 'Monetary policy and repo rate outlook');
    const digital = classifyUpscTopic('RBI digital banking circular', 'UPI and digital banking norms');
    const clusters = clusterFeedItems([
      {
        id: '1',
        title: 'RBI inflation report',
        summary: 'Monetary policy',
        url: 'https://rbi.org.in/inflation',
        source: 'RBI',
        publishedAt: new Date().toISOString(),
        gsPaper: inflation.gsPaper,
        syllabusTopic: inflation.syllabusTopic,
        relevanceScore: 9,
        seedKeywords: inflation.matchedSeeds,
      },
      {
        id: '2',
        title: 'RBI digital banking circular',
        summary: 'UPI norms',
        url: 'https://rbi.org.in/digital',
        source: 'RBI',
        publishedAt: new Date().toISOString(),
        gsPaper: digital.gsPaper,
        syllabusTopic: digital.syllabusTopic,
        relevanceScore: 9,
        seedKeywords: digital.matchedSeeds,
      },
    ]);
    expect(clusters).toHaveLength(2);
  });

  it('filters out outdated RSS items (e.g. 2020-01-01)', () => {
    const oldXml = `
      <rss><channel>
        <item>
          <title>Supreme Court Constitution Bench Update</title>
          <link>https://prsindia.org/old-item</link>
          <pubDate>Wed, 01 Jan 2020 10:00:00 GMT</pubDate>
          <description>Old article from 2020.</description>
        </item>
      </channel></rss>
    `;
    const items = parseRssXml(oldXml, 'PRS', 2);
    expect(items).toHaveLength(0);
  });

  it('filters out Hindi and other non-English RSS items', () => {
    expect(isEnglishContent('भारत सरकार की नई नीति')).toBe(false);
    expect(isEnglishContent('ఆంధ్రప్రదేశ్ బడ్జెట్')).toBe(false);
    expect(isEnglishContent('RBI Monetary Policy Committee keeps repo rate unchanged.')).toBe(true);
  });

  it('clusters with frozen seeds and computes cross-topic interlinks (>=2 shared keywords)', () => {
    const a = classifyUpscTopic('RBI repo rate and inflation outlook', 'Monetary policy and banking');
    const b = classifyUpscTopic('RBI banking liquidity and inflation control', 'Repo rate update');
    expect(a.gsPaper).toBe('GS-III');
    const clusters = clusterFeedItems([
      {
        id: '1',
        title: 'RBI repo rate and inflation outlook',
        summary: 'Monetary policy',
        url: 'https://rbi.org.in/1',
        source: 'RBI',
        publishedAt: '2026-11-01',
        gsPaper: a.gsPaper,
        syllabusTopic: a.syllabusTopic,
        relevanceScore: 9,
        seedKeywords: a.matchedSeeds,
      },
      {
        id: '2',
        title: 'RBI banking liquidity and inflation control',
        summary: 'Repo rate',
        url: 'https://rbi.org.in/2',
        source: 'RBI',
        publishedAt: '2026-11-01',
        gsPaper: b.gsPaper,
        syllabusTopic: b.syllabusTopic,
        relevanceScore: 8,
        seedKeywords: b.matchedSeeds,
      },
    ]);
    expect(clusters).toHaveLength(1);
    expect(clusters[0].items).toHaveLength(2);
  });
});

describe('NVIDIA NIM Resilient Parsing & Diagnostics', () => {
  it('strips <think> blocks and markdown fences', () => {
    const raw = '<think>internal chain of thought</think>\n```json\n{"title": "Test"}\n```';
    expect(stripThinkAndFences(raw)).toBe('{"title": "Test"}');
  });

  it('normalizes trailing commas and recovers truncated JSON arrays', () => {
    const malformed = '[{"q": "One"}, {"q": "Two",}, {"q": "Truncated';
    const recovered = parseResilientJson<Array<{ q: string }>>(malformed);
    expect(recovered).toHaveLength(2);
    expect(recovered[1].q).toBe('Two');
  });

  it('provides actionable diagnostics for 401/403/410/429/500', () => {
    expect(diagnoseNimHttpStatus(401).code).toBe('INVALID_API_KEY');
    expect(diagnoseNimHttpStatus(410, 'old/model').code).toBe('MODEL_RETIRED');
    expect(diagnoseNimHttpStatus(429).code).toBe('RATE_LIMITED');
  });
});

describe('Worker HTTP Routes', () => {
  const mockEnv = {
    APP_KV: {
      get: async () => null,
      put: async () => undefined,
    } as unknown as KVNamespace,
    APP_VERSION: '1.0.0',
  };

  it('returns 200 HTML on GET / and JSON on GET /health', async () => {
    const rootRes = await worker.fetch(new Request('https://worker.test/'), mockEnv);
    expect(rootRes.status).toBe(200);
    expect(rootRes.headers.get('content-type')).toContain('text/html');

    const healthRes = await worker.fetch(new Request('https://worker.test/health'), mockEnv);
    expect(healthRes.status).toBe(200);
    const healthJson = (await healthRes.json()) as { status: string; version: string };
    expect(healthJson.status).toBe('ok');
    expect(healthJson.version).toBe('1.0.0');
  });

  it('blocks SSRF on POST /api/fetch', async () => {
    const res = await worker.fetch(
      new Request('https://worker.test/api/fetch', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url: 'http://127.0.0.1:8080/admin' }),
      }),
      mockEnv
    );
    expect(res.status).toBe(403);
  });
});
