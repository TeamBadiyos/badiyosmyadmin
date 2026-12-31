import { defineTool } from '@lovable.dev/mcp-js';
import { DETAIL_REPORTS, detailSchema } from '../detail-reports';
import { runDetail } from '../detail-handler';
export default defineTool({
  name: 'list_customers', title: DETAIL_REPORTS[3].title, description: DETAIL_REPORTS[3].description,
  inputSchema: { from: detailSchema.from, to: detailSchema.to, city: detailSchema.city, zone: detailSchema.zone, offset: detailSchema.offset, limit: detailSchema.limit, service: detailSchema.service, search: detailSchema.search },
  annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  handler: (args, ctx) => runDetail('list_customers', args, ctx),
});
