import { JobsExplorer } from '@/components/JobsExplorer';

export default function GovernmentJobsPage() {
  return (
    <JobsExplorer
      title="Government Jobs"
      subtitle="UPSC, SSC, IBPS, SBI, UCO Bank, PSU, and State Government recruitment notices"
      defaultCategory="government,banking,psu,state_govt"
    />
  );
}
