import { defineTool } from '@lovable.dev/mcp-js';
import { DETAIL_REPORTS, detailSchema } from '../detail-reports';
import { runDetail } from '../detail-handler';
export default defineTool({
  name: 'get_bookings_detail', title: DETAIL_REPORTS[2].title, description: DETAIL_REPORTS[2].description,
  inputSchema: detailSchema,
  annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  handler: (args, ctx) => runDetail('get_bookings_detail', args, ctx),
});
