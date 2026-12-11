import { GovHtmlConnector } from './govHtmlConnector.js';
import { RemotiveConnector } from './remotiveConnector.js';
import { RssConnector } from './rssConnector.js';
import { SarkariResultConnector } from './sarkariResultConnector.js';
import { JobConnector, JobSourceRow } from './types.js';

const remotive = new RemotiveConnector();
const govHtml = new GovHtmlConnector();
const rss = new RssConnector();
const sarkariResult = new SarkariResultConnector();

export function resolveConnector(source: JobSourceRow): JobConnector | null {
  if (source.requires_manual_import || source.connector_type === 'manual') {
    return null;
  }
  if (source.slug === 'remotive-api') {
    return remotive;
  }
  if (source.slug === 'sarkari-result') {
    return sarkariResult;
  }
  if (source.connector_type === 'rss') {
    return rss;
  }
  if (source.connector_type === 'html' || source.connector_type === 'pdf') {
    return govHtml;
  }
  return null;
}
