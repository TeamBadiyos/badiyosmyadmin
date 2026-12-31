import { defineTool } from '@lovable.dev/mcp-js';
import { runReport } from '../report-handler';
export default defineTool({
  name: 'list_available_reports', title: 'Available analytics reports',
  description: 'List all predefined read-only reports, supported filters, definitions and data limitations for signed-in staff.',
  inputSchema: {}, annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  handler: (_args, ctx) => runReport('list_available_reports', {}, ctx),
});
