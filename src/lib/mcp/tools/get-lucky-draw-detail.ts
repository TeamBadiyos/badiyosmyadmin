import { defineTool } from '@lovable.dev/mcp-js';
import { DETAIL_REPORTS, detailSchema } from '../detail-reports';
import { runDetail } from '../detail-handler';
export default defineTool({
  name: 'get_lucky_draw_detail', title: DETAIL_REPORTS[6].title, description: DETAIL_REPORTS[6].description,
  inputSchema: { from: detailSchema.from, to: detailSchema.to, city: detailSchema.city, zone: detailSchema.zone, offset: detailSchema.offset, limit: detailSchema.limit, campaign_id: detailSchema.id },
  annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  handler: (args, ctx) => runDetail('get_lucky_draw_detail', { ...args, id: args.campaign_id }, ctx),
});
