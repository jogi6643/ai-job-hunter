import * as cheerio from 'cheerio';
import { fetchSafeText } from './httpUtils.js';
import { CollectedJob, JobConnector, JobSourceRow } from './types.js';

const RECRUITMENT_KEYWORDS = [
  'recruit',
  'vacancy',
  'vacancies',
  'advertisement',
  'notification',
  'corrigendum',
  'engagement',
  'specialist',
  'officer',
  'engineer',
  'crp',
  'cgl',
  'chsl',
  'exam',
  'career',
  'apply',
];

export class GovHtmlConnector implements JobConnector {
  readonly name = 'gov-html';

  async fetchJobs(source: JobSourceRow): Promise<CollectedJob[]> {
    const targetUrl = source.feed_url || source.base_url;
    const html = await fetchSafeText(targetUrl);
    const $ = cheerio.load(html);
    const seenUrls = new Set<string>();
    const results: CollectedJob[] = [];

    $('a[href]').each((_idx, el) => {
      if (results.length >= 25) return;
      const rawHref = $(el).attr('href')?.trim();
      const rawTitle = $(el).text().replace(/\s+/g, ' ').trim();
      if (!rawHref || rawTitle.length < 10 || rawTitle.length > 300) return;

      const lower = `${rawTitle} ${rawHref}`.toLowerCase();
      if (!RECRUITMENT_KEYWORDS.some((kw) => lower.includes(kw))) return;

      let resolvedUrl: string;
      try {
        resolvedUrl = new URL(rawHref, targetUrl).toString();
      } catch {
        return;
      }

      if (!resolvedUrl.startsWith('http') || seenUrls.has(resolvedUrl)) return;
      seenUrls.add(resolvedUrl);

      const isPdf = resolvedUrl.toLowerCase().endsWith('.pdf');
      results.push({
        externalId: `${source.slug}-${Buffer.from(resolvedUrl).toString('base64url').slice(0, 48)}`,
        title: rawTitle,
        organization: source.name,
        jobCategory: source.source_type,
        location: 'India',
        isRemote: false,
        officialNotificationUrl: isPdf ? resolvedUrl : targetUrl,
        applicationUrl: resolvedUrl,
        sourceUrl: resolvedUrl,
        rawText: `${rawTitle}\nSource: ${source.name}\nURL: ${resolvedUrl}`,
      });
    });

    return results;
  }
}
