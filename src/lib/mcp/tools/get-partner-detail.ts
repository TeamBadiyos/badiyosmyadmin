import { defineTool } from '@lovable.dev/mcp-js';
import { DETAIL_REPORTS, detailSchema } from '../detail-reports';
import { runDetail } from '../detail-handler';
export default defineTool({
  name: 'get_partner_detail', title: DETAIL_REPORTS[5].title, description: DETAIL_REPORTS[5].description,
  inputSchema: { from: detailSchema.from, to: detailSchema.to, city: detailSchema.city, zone: detailSchema.zone, offset: detailSchema.offset, limit: detailSchema.limit, partner_id: detailSchema.id, name_search: detailSchema.search },
  annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  handler: (args, ctx) => runDetail('get_partner_detail', { ...args, id: args.partner_id, search: args.name_search }, ctx),
});
