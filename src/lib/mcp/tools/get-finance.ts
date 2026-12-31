import { defineTool } from '@lovable.dev/mcp-js';
import { REPORTS, rangeSchema } from '../reports';
import { runReport } from '../report-handler';
export default defineTool({
  name: 'get_finance', title: REPORTS[5].title, description: REPORTS[5].description,
  inputSchema: { ...rangeSchema,
  },
  annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  handler: (args, ctx) => runReport('get_finance', args, ctx),
});
