import { defineTool } from '@lovable.dev/mcp-js';
import { DETAIL_REPORTS, detailSchema } from '../detail-reports';
import { runDetail } from '../detail-handler';
export default defineTool({
  name: 'get_bookings_detail', title: DETAIL_REPORTS[2].title, description: DETAIL_REPORTS[2].description,
  inputSchema: { from: detailSchema.from, to: detailSchema.to, city: detailSchema.city, zone: detailSchema.zone, offset: detailSchema.offset, limit: detailSchema.limit, service: detailSchema.service, status: detailSchema.status, expert_id: detailSchema.id, expert: detailSchema.search },
  annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  handler: (args, ctx) => runDetail('get_bookings_detail', { ...args, id: args.expert_id, search: args.expert }, ctx),
});
