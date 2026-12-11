import { JobsExplorer } from '@/components/JobsExplorer';

export default function PrivateJobsPage() {
  return (
    <JobsExplorer
      title="Private / MNC Jobs"
      subtitle="Private company and MNC openings from permitted APIs, RSS feeds, and manual imports"
      defaultCategory="private,mnc"
    />
  );
}
