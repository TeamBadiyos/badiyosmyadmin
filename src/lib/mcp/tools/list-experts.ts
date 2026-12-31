import { defineTool } from '@lovable.dev/mcp-js';
import { DETAIL_REPORTS, detailSchema } from '../detail-reports';
import { runDetail } from '../detail-handler';
export default defineTool({
  name: 'list_experts', title: DETAIL_REPORTS[0].title, description: DETAIL_REPORTS[0].description,
  inputSchema: { from: detailSchema.from, to: detailSchema.to, city: detailSchema.city, zone: detailSchema.zone, offset: detailSchema.offset, limit: detailSchema.limit, service: detailSchema.service, status: detailSchema.status, search: detailSchema.search },
  annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  handler: (args, ctx) => runDetail('list_experts', args, ctx),
});
