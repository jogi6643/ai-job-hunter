import { describe, it, expect, vi, beforeEach } from 'vitest';
import { computeContentHash } from '../src/services/jobCollectorService.js';
import { GovHtmlConnector } from '../src/connectors/govHtmlConnector.js';
import { RssConnector } from '../src/connectors/rssConnector.js';
import { SarkariResultConnector } from '../src/connectors/sarkariResultConnector.js';
import { BlockedSourceError, JobSourceRow } from '../src/connectors/types.js';

describe('Phase 6 - Job Connectors & Duplicate Prevention', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('computeContentHash produces deterministic hashes for duplicate detection', () => {
    const h1 = computeContentHash({
      title: 'Senior Backend Engineer',
      organization: 'NIC India',
      sourceUrl: 'https://upsc.gov.in/notice/123.pdf',
    });
    const h2 = computeContentHash({
      title: '  senior backend engineer ',
      organization: 'nic india',
      sourceUrl: 'https://upsc.gov.in/notice/123.pdf',
    });
    expect(h1).toBe(h2);
    expect(h1).toHaveLength(64);
  });

  it('GovHtmlConnector extracts recruitment links and resolves relative URLs', async () => {
    const html = `
      <html><body>
        <a href="/notices/specialist-officer-2026.pdf">Recruitment of Specialist Officer 2026</a>
        <a href="/about">About Us</a>
      </body></html>
    `;
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(new Response(html, { status: 200 }));

    const connector = new GovHtmlConnector();
    const source: JobSourceRow = {
      id: 'src-1',
      name: 'UPSC',
      slug: 'upsc',
      source_type: 'government',
      connector_type: 'html',
      base_url: 'https://upsc.gov.in',
      feed_url: 'https://upsc.gov.in/recruitment',
      requires_manual_import: false,
      config: {},
    };

    const jobs = await connector.fetchJobs(source);
    expect(jobs).toHaveLength(1);
    expect(jobs[0].title).toContain('Specialist Officer');
    expect(jobs[0].officialNotificationUrl).toBe('https://upsc.gov.in/notices/specialist-officer-2026.pdf');
  });

  it('GovHtmlConnector throws BlockedSourceError on CAPTCHA / 403', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response('Please verify you are human (cf-turnstile)', { status: 200 }),
    );

    const connector = new GovHtmlConnector();
    const source: JobSourceRow = {
      id: 'src-2',
      name: 'Protected Portal',
      slug: 'protected',
      source_type: 'government',
      connector_type: 'html',
      base_url: 'https://example.gov.in',
      feed_url: null,
      requires_manual_import: false,
      config: {},
    };

    await expect(connector.fetchJobs(source)).rejects.toThrow(BlockedSourceError);
  });

  it('RssConnector parses RSS XML items cleanly', async () => {
    const xml = `
      <rss version="2.0"><channel>
        <item>
          <title>AI Engineer (LangGraph)</title>
          <link>https://example.com/jobs/ai-engineer</link>
          <description>Build agentic systems in Python and Node.js</description>
        </item>
      </channel></rss>
    `;
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(new Response(xml, { status: 200 }));

    const connector = new RssConnector();
    const source: JobSourceRow = {
      id: 'src-3',
      name: 'Tech RSS',
      slug: 'tech-rss',
      source_type: 'private',
      connector_type: 'rss',
      base_url: 'https://example.com',
      feed_url: 'https://example.com/jobs.rss',
      requires_manual_import: false,
      config: {},
    };

    const jobs = await connector.fetchJobs(source);
    expect(jobs).toHaveLength(1);
    expect(jobs[0].title).toBe('AI Engineer (LangGraph)');
  });

  it('SarkariResultConnector extracts latest jobs and Indian closing dates', async () => {
    const html = `
      <html><body>
        <a href="https://www.sarkariresult.com/2026/bob-hrm-rec-advt-2026-22/">Bank of Baroda Manager AI Engineer Online Form 2026 | Last Date : 28/12/2026</a>
        <a href="https://www.sarkariresult.com/terms-and-conditions/">Terms And Conditions</a>
      </body></html>
    `;
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(new Response(html, { status: 200 }));

    const connector = new SarkariResultConnector();
    const source: JobSourceRow = {
      id: 'src-4',
      name: 'Sarkari Result',
      slug: 'sarkari-result',
      source_type: 'government',
      connector_type: 'html',
      base_url: 'https://www.sarkariresult.com',
      feed_url: 'https://www.sarkariresult.com/latestjob/',
      requires_manual_import: false,
      config: {},
    };

    const jobs = await connector.fetchJobs(source);
    expect(jobs).toHaveLength(1);
    expect(jobs[0].title).toBe('Bank of Baroda Manager AI Engineer Online Form 2026');
    expect(jobs[0].closingDate).toBe('2026-12-28');
  });
});
