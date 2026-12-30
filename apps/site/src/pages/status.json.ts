import { lastSuccess } from '../lib/data';

// When the data on this site was last updated. The weekly run's gate asks the live site for it, so a run that could not
// publish is tried again (.github/workflows/weekly.yml)
export function GET() {
  return new Response(JSON.stringify({ last_success: lastSuccess }), { headers: { 'Content-Type': 'application/json' } });
}
