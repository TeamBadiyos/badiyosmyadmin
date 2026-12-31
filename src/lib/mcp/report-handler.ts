import { ToolError, type ToolContext } from '@lovable.dev/mcp-js';
import { reportParams, REPORTS, type ReportName, type ReportInput } from './reports';
import { DETAIL_REPORTS } from './detail-reports';
import { supabaseForUser } from './supabase';

export async function runReport(name: ReportName | 'list_available_reports', input: ReportInput, ctx: ToolContext) {
  if (!ctx.isAuthenticated()) throw new ToolError('Staff OAuth sign-in required');
  const sb = supabaseForUser(ctx);
  async function log(outcome: string, rows: number) {
    const { error } = await sb.rpc('mcp_log_call', { _tool: name, _outcome: outcome, _rows: rows }).abortSignal(ctx.signal);
    if (error) throw new ToolError('Unable to record this analytics call; no report was returned');
  }
  // A durable start record remains even if the caller cancels or the report fails.
  await log('started', 0);
  try {
    const params = name === 'list_available_reports' ? null : reportParams(name, input);
    const result = params ? await sb.rpc('mcp_named_analytics_report', params).abortSignal(ctx.signal) : { data: { super_admin_detail_reports: DETAIL_REPORTS.map(({ name, title, description }) => ({ name, title, description })), reports: REPORTS.map(({ name, title, description }) => ({ name, title, description })), timezone: 'Asia/Kolkata', currency: 'INR', access: 'Staff-only; existing city/zone permissions apply. Aggregate reports remain anonymous except Super Admin expert names. Detail tools require Super Admin and return names and masked phones only; no sensitive fields, business writes or arbitrary SQL.', filters: ['from', 'to', 'city (UUID)', 'zone (UUID)', 'service'], unavailable: ['Historical online hours / utilisation / no-show events', 'Reliable net profit / margin', 'City attribution of unbooked signups or unlinked broadcasts'] }, error: null };
    if (result.error) throw new ToolError('Report unavailable for the requested staff scope or filters');
    // Only database-built allowlisted aggregates are serialized; never source rows or error details.
    const text = JSON.stringify(result.data);
    if (text.length > 250000) throw new ToolError('Report is too large; use a smaller date range or narrower filters');
    const rowCount = countRows(result.data);
    await log('success', rowCount);
    return { content: [{ type: 'text' as const, text }] };
  } catch (error) {
    await log('error', 0);
    if (error instanceof ToolError) throw error;
    throw new ToolError(error instanceof Error && /Date|date|calendar/.test(error.message) ? error.message : 'Analytics report unavailable');
  }
}
export function countRows(data: unknown): number {
  if (!data || typeof data !== 'object') return 0;
  if (Array.isArray(data)) return Math.min(500, data.length);
  return Math.min(500, Math.max(1, ...Object.values(data).map(value => Array.isArray(value) ? value.length : value && typeof value === 'object' ? countRows(value) : 0)));
}
