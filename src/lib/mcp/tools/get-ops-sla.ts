import { defineTool } from '@lovable.dev/mcp-js';
import { REPORTS, rangeSchema } from '../reports';
import { runReport } from '../report-handler';
export default defineTool({
  name: 'get_ops_sla', title: REPORTS[4].title, description: REPORTS[4].description,
  inputSchema: { ...rangeSchema,
  },
  annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  handler: (args, ctx) => runReport('get_ops_sla', args, ctx),
});
