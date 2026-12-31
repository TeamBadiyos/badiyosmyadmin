import { auth, defineMcp } from '@lovable.dev/mcp-js';
import tool0 from './tools/get-overview';
import tool1 from './tools/get-bookings-trend';
import tool2 from './tools/get-customer-metrics';
import tool3 from './tools/get-expert-metrics';
import tool4 from './tools/get-ops-sla';
import tool5 from './tools/get-finance';
import tool6 from './tools/get-marketing';
import tool7 from './tools/get-cancellations';
import tool8 from './tools/get-support';
import listReports from './tools/list-available-reports';
const projectRef = import.meta.env['VITE_SUPABASE_PROJECT_ID'] ?? 'project-ref-unset';
export default defineMcp({
  name: 'badiyos-command-center',
  title: 'Badiyos Command Center',
  version: '1.0.0',
  auth: auth.oauth.issuer({ issuer: `https://${projectRef}.supabase.co/auth/v1`, acceptedAudiences: 'authenticated', requireOAuthClientClaim: true }),
  instructions: 'Read-only badiyos analytics. Sign in as active Command Center staff. All results respect existing staff city/zone permissions and the saved city selection, include all services, and exclude PII. Use list_available_reports for definitions and limitations. Dates use IST; default last 30 days. Null means unavailable, not zero. GMV/net sales are not HQ profit. Every call is logged without input values or returned data. No arbitrary SQL or mutation tools.',
  tools: [tool0, tool1, tool2, tool3, tool4, tool5, tool6, tool7, tool8, listReports],
});
