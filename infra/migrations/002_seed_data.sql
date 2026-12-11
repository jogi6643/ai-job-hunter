-- ==============================================================================
-- AI Job Hunter Agent - Initial Seed Data (Official Job Sources)
-- Note: Sources marked requires_manual_import=true show official portal links
--       and allow manual notification/PDF import without bypassing protections.
-- ==============================================================================

INSERT INTO job_sources (name, slug, source_type, connector_type, base_url, feed_url, is_enabled, requires_manual_import, check_interval_minutes, config)
VALUES
  (
    'UPSC (Union Public Service Commission)',
    'upsc',
    'government',
    'html',
    'https://upsc.gov.in',
    'https://upsc.gov.in/recruitment/recruitment-advertisement',
    TRUE,
    FALSE,
    360,
    '{"notes": "Official UPSC recruitment advertisements & PDF notices"}'::jsonb
  ),
  (
    'SSC (Staff Selection Commission)',
    'ssc',
    'government',
    'html',
    'https://ssc.gov.in',
    'https://ssc.gov.in/home/notice-board',
    TRUE,
    FALSE,
    360,
    '{"notes": "Official SSC notice board"}'::jsonb
  ),
  (
    'IBPS (Institute of Banking Personnel Selection)',
    'ibps',
    'banking',
    'html',
    'https://www.ibps.in',
    'https://www.ibps.in/',
    TRUE,
    FALSE,
    360,
    '{"notes": "Official IBPS CRP / recruitment notifications"}'::jsonb
  ),
  (
    'SBI Careers (State Bank of India)',
    'sbi-careers',
    'banking',
    'html',
    'https://sbi.co.in/web/careers',
    'https://sbi.co.in/web/careers/current-openings',
    TRUE,
    FALSE,
    360,
    '{"notes": "Official SBI current openings"}'::jsonb
  ),
  (
    'UCO Bank Careers',
    'uco-bank',
    'banking',
    'html',
    'https://www.ucobank.com',
    'https://www.ucobank.com/en/career',
    TRUE,
    FALSE,
    360,
    '{"notes": "Official UCO Bank recruitment notices"}'::jsonb
  ),
  (
    'National Career Service (NCS)',
    'ncs-india',
    'government',
    'manual',
    'https://www.ncs.gov.in',
    NULL,
    TRUE,
    TRUE,
    720,
    '{"notes": "Manual import supported if portal restricts automated access"}'::jsonb
  ),
  (
    'Remotive Remote Tech Jobs API',
    'remotive-api',
    'private',
    'api',
    'https://remotive.com',
    'https://remotive.com/api/remote-jobs?category=software-dev',
    TRUE,
    FALSE,
    180,
    '{"notes": "Public official Remotive JSON API for remote software roles"}'::jsonb
  ),
  (
    'LinkedIn Jobs (Manual / Permitted Import)',
    'linkedin-manual',
    'mnc',
    'manual',
    'https://www.linkedin.com/jobs',
    NULL,
    TRUE,
    TRUE,
    720,
    '{"notes": "No unauthorized scraping; supports manual job URL/text import"}'::jsonb
  ),
  (
    'Naukri (Manual / Permitted Import)',
    'naukri-manual',
    'private',
    'manual',
    'https://www.naukri.com',
    NULL,
    TRUE,
    TRUE,
    720,
    '{"notes": "No unauthorized scraping; supports manual job URL/text import"}'::jsonb
  ),
  (
    'Indeed (Manual / Permitted Import)',
    'indeed-manual',
    'private',
    'manual',
    'https://in.indeed.com',
    NULL,
    TRUE,
    TRUE,
    720,
    '{"notes": "No unauthorized scraping; supports manual job URL/text import"}'::jsonb
  ),
  (
    'Sarkari Result (Latest Govt Jobs)',
    'sarkari-result',
    'government',
    'html',
    'https://www.sarkariresult.com',
    'https://www.sarkariresult.com/latestjob/',
    TRUE,
    FALSE,
    180,
    '{"notes": "Latest Government, PSU, Banking & State recruitment notices with closing dates"}'::jsonb
  )
ON CONFLICT (slug) DO NOTHING;
