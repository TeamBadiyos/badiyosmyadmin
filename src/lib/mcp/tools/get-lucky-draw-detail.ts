import { defineTool } from '@lovable.dev/mcp-js';
import { DETAIL_REPORTS, detailSchema } from '../detail-reports';
import { runDetail } from '../detail-handler';
export default defineTool({
  name: 'get_lucky_draw_detail', title: DETAIL_REPORTS[6].title, description: DETAIL_REPORTS[6].description,
  inputSchema: detailSchema,
  annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  handler: (args, ctx) => runDetail('get_lucky_draw_detail', args, ctx),
});
