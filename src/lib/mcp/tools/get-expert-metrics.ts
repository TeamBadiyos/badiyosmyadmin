import { defineTool } from '@lovable.dev/mcp-js';
import { REPORTS, rangeSchema } from '../reports';
import { runReport } from '../report-handler';
export default defineTool({
  name: 'get_expert_metrics', title: REPORTS[3].title, description: REPORTS[3].description,
  inputSchema: { ...rangeSchema,
  },
  annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  handler: (args, ctx) => runReport('get_expert_metrics', args, ctx),
});
