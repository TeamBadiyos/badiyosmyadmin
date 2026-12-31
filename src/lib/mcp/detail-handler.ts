import { ToolError, type ToolContext } from '@lovable.dev/mcp-js';
import { detailParams, type DetailInput, type DetailName } from './detail-reports';
import { supabaseForUser } from './supabase';
export function detailRowCount(data: unknown): number {
  if (!data || typeof data !== 'object') return 0;
  if (Array.isArray(data)) return Math.min(1000, data.length);
  return Math.min(1000, Math.max(1, ...Object.values(data).map(detailRowCount)));
}
export async function runDetail(name: DetailName, input: DetailInput, ctx: ToolContext) {
  if (!ctx.isAuthenticated()) throw new ToolError('Staff OAuth sign-in required');
  const sb = supabaseForUser(ctx);
  const log = async (outcome: string, rows: number) => {
    const { error } = await sb.rpc('mcp_log_detail', { _tool: name, _outcome: outcome, _rows: rows }).abortSignal(ctx.signal);
    if (error) throw new ToolError('Unable to record this analytics call; no detail was returned');
  };
  await log('started', 0);
  try {
    const { data, error } = await sb.rpc('mcp_detail_report', detailParams(name, input)).abortSignal(ctx.signal);
    if (error) throw new ToolError('Detail unavailable: Super Admin access, an accessible unique ID/name and valid scope filters are required');
    const text = JSON.stringify(data);
    if (text.length > 750000) throw new ToolError('Detail is too large; reduce limit or narrow the date range');
    await log('success', detailRowCount(data));
    return { content: [{ type: 'text' as const, text }] };
  } catch (error) {
    await log('error', 0);
    if (error instanceof ToolError) throw error;
    throw new ToolError(error instanceof Error && /Date|date|calendar/.test(error.message) ? error.message : 'Analytics detail unavailable');
  }
}
