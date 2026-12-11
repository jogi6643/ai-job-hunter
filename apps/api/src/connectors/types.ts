export interface CollectedJob {
  externalId: string;
  title: string;
  organization: string;
  jobCategory: 'government' | 'banking' | 'psu' | 'state_govt' | 'private' | 'mnc';
  department?: string | null;
  location?: string | null;
  isRemote?: boolean;
  salaryDisplay?: string | null;
  openingDate?: string | null;
  closingDate?: string | null;
  officialNotificationUrl?: string | null;
  applicationUrl?: string | null;
  sourceUrl: string;
  rawText: string;
}

export interface JobSourceRow {
  id: string;
  name: string;
  slug: string;
  source_type: CollectedJob['jobCategory'];
  connector_type: string;
  base_url: string;
  feed_url: string | null;
  requires_manual_import: boolean;
  config: Record<string, unknown>;
}

export interface JobConnector {
  readonly name: string;
  fetchJobs(source: JobSourceRow): Promise<CollectedJob[]>;
}

export class BlockedSourceError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'BlockedSourceError';
  }
}
