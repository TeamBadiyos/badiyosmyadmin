import { defineTool } from '@lovable.dev/mcp-js';
import { REPORTS, rangeSchema } from '../reports';
import { runReport } from '../report-handler';
export default defineTool({
  name: 'get_support', title: REPORTS[8].title, description: REPORTS[8].description,
  inputSchema: { ...rangeSchema,
  },
  annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  handler: (args, ctx) => runReport('get_support', args, ctx),
});
