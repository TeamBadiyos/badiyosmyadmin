import { defineTool } from '@lovable.dev/mcp-js';
import { DETAIL_REPORTS, detailSchema } from '../detail-reports';
import { runDetail } from '../detail-handler';
export default defineTool({
  name: 'get_expert_statement', title: DETAIL_REPORTS[1].title, description: DETAIL_REPORTS[1].description,
  inputSchema: { from: detailSchema.from, to: detailSchema.to, city: detailSchema.city, zone: detailSchema.zone, offset: detailSchema.offset, limit: detailSchema.limit, expert_id: detailSchema.id, name_search: detailSchema.search },
  annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  handler: (args, ctx) => runDetail('get_expert_statement', { ...args, id: args.expert_id, search: args.name_search }, ctx),
});
