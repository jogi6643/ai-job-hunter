import * as cheerio from 'cheerio';
import { fetchSafeJson } from './httpUtils.js';
import { CollectedJob, JobConnector, JobSourceRow } from './types.js';

interface RemotiveJob {
  id: number;
  url: string;
  title: string;
  company_name: string;
  category: string;
  job_type: string;
  publication_date: string;
  candidate_required_location: string;
  salary: string;
  description: string;
}

interface RemotiveResponse {
  jobs?: RemotiveJob[];
}

export class RemotiveConnector implements JobConnector {
  readonly name = 'remotive-api';

  async fetchJobs(source: JobSourceRow): Promise<CollectedJob[]> {
    const url = source.feed_url || 'https://remotive.com/api/remote-jobs?category=software-dev';
    const data = await fetchSafeJson<RemotiveResponse>(url);
    const items = (data.jobs ?? []).slice(0, 40);

    return items.map((job) => {
      const plainText = cheerio.load(job.description || '').text().replace(/\s+/g, ' ').trim();
      return {
        externalId: `remotive-${job.id}`,
        title: job.title.trim(),
        organization: job.company_name.trim(),
        jobCategory: 'private',
        department: job.category || null,
        location: job.candidate_required_location || 'Remote',
        isRemote: true,
        salaryDisplay: job.salary || null,
        openingDate: job.publication_date ? job.publication_date.slice(0, 10) : null,
        closingDate: null,
        officialNotificationUrl: job.url,
        applicationUrl: job.url,
        sourceUrl: job.url,
        rawText: `${job.title} at ${job.company_name}. Location: ${job.candidate_required_location}. ${plainText}`,
      };
    });
  }
}
