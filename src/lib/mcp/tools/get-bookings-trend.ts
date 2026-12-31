import { defineTool } from '@lovable.dev/mcp-js';
import { z } from 'zod';
import { REPORTS, rangeSchema } from '../reports';
import { runReport } from '../report-handler';
export default defineTool({
  name: 'get_bookings_trend', title: REPORTS[1].title, description: REPORTS[1].description,
  inputSchema: { ...rangeSchema,
    group_by: z.enum(['day', 'week', 'hour', 'weekday', 'service', 'area']).optional().describe('Grouping for booking trends; default day.'),
  },
  annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  handler: (args, ctx) => runReport('get_bookings_trend', args, ctx),
});
