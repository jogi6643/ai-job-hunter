import * as cheerio from 'cheerio';
import { fetchSafeText } from './httpUtils.js';
import { CollectedJob, JobConnector, JobSourceRow } from './types.js';

function parseIndianDate(text: string): string | null {
  const m = text.match(/Last\s*Date\s*:\s*(\d{2})\/(\d{2})\/(\d{4})/i);
  if (!m) return null;
  const [, dd, mm, yyyy] = m;
  return `${yyyy}-${mm}-${dd}`;
}

export class SarkariResultConnector implements JobConnector {
  readonly name = 'sarkari-result';

  async fetchJobs(source: JobSourceRow): Promise<CollectedJob[]> {
    const targetUrl = source.feed_url || 'https://www.sarkariresult.com/latestjob/';
    const html = await fetchSafeText(targetUrl);
    const $ = cheerio.load(html);
    const seen = new Set<string>();
    const results: CollectedJob[] = [];

    $('a[href]').each((_idx, el) => {
      if (results.length >= 40) return;
      const href = $(el).attr('href')?.trim();
      const rawTitle = $(el).text().replace(/\s+/g, ' ').trim();
      if (!href || !rawTitle || rawTitle.length < 15) return;

      // Match Sarkari Result job detail URLs like /2026/some-post/ or /2027/some-post/
      if (!/sarkariresult\.com\/20\d{2}\//i.test(href)) return;
      if (seen.has(href)) return;
      seen.add(href);

      const closingDate = parseIndianDate(rawTitle);
      const cleanTitle = rawTitle.split('|')[0].trim();

      results.push({
        externalId: `sr-${Buffer.from(href).toString('base64url').slice(0, 48)}`,
        title: cleanTitle,
        organization: 'Government / PSU (via Sarkari Result)',
        jobCategory: 'government',
        location: 'India',
        isRemote: false,
        closingDate,
        officialNotificationUrl: href,
        applicationUrl: href,
        sourceUrl: href,
        rawText: `${rawTitle}\nSource: Sarkari Result Latest Jobs\nURL: ${href}`,
      });
    });

    return results;
  }
}
