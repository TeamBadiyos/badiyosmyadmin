import { defineTool } from '@lovable.dev/mcp-js';
import { REPORTS, rangeSchema } from '../reports';
import { runReport } from '../report-handler';
export default defineTool({
  name: 'get_overview', title: REPORTS[0].title, description: REPORTS[0].description,
  inputSchema: { ...rangeSchema,
  },
  annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  handler: (args, ctx) => runReport('get_overview', args, ctx),
});
