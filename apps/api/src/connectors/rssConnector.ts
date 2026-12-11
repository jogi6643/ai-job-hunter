import * as cheerio from 'cheerio';
import { fetchSafeText } from './httpUtils.js';
import { CollectedJob, JobConnector, JobSourceRow } from './types.js';

export class RssConnector implements JobConnector {
  readonly name = 'rss';

  async fetchJobs(source: JobSourceRow): Promise<CollectedJob[]> {
    if (!source.feed_url) {
      throw new Error(`RSS source ${source.slug} is missing feed_url`);
    }

    const xml = await fetchSafeText(source.feed_url);
    const $ = cheerio.load(xml, { xmlMode: true });
    const results: CollectedJob[] = [];

    $('item, entry').each((_idx, el) => {
      if (results.length >= 30) return;
      const title = $(el).find('title').first().text().trim();
      const link =
        $(el).find('link').first().attr('href') || $(el).find('link').first().text().trim();
      const description =
        $(el).find('description').first().text() || $(el).find('summary').first().text();
      const pubDate =
        $(el).find('pubDate').first().text() || $(el).find('updated').first().text();

      if (!title || !link) return;
      const plainDesc = cheerio.load(description || '').text().replace(/\s+/g, ' ').trim();

      results.push({
        externalId: `${source.slug}-${Buffer.from(link).toString('base64url').slice(0, 48)}`,
        title,
        organization: source.name,
        jobCategory: source.source_type,
        openingDate: pubDate ? new Date(pubDate).toISOString().slice(0, 10) : null,
        officialNotificationUrl: link,
        applicationUrl: link,
        sourceUrl: link,
        rawText: `${title}\n${plainDesc}`,
      });
    });

    return results;
  }
}
