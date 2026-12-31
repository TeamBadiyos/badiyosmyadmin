import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ToolContext } from '@lovable.dev/mcp-js';
const { rpc, factory } = vi.hoisted(() => ({ rpc: vi.fn(), factory: vi.fn() }));
vi.mock('./supabase', () => ({ supabaseForUser: factory }));
import { runDetail } from './detail-handler';
import { detailParams } from './detail-reports';
const ctx = { isAuthenticated: () => true, signal: new AbortController().signal } as ToolContext;
const answer = (data: unknown, error: unknown = null) => ({ abortSignal: () => Promise.resolve({ data, error }) });
beforeEach(() => { rpc.mockReset(); factory.mockReset(); factory.mockReturnValue({ rpc }); });
describe('Super Admin detail contracts', () => {
  it('uses inclusive IST dates and forwards bounded pagination and expert identity', () => {
    expect(detailParams('get_expert_statement', { id: 'expert-id', from: '2026-12-01', to: '2026-12-31', offset: 200, limit: 200 })).toMatchObject({ _id: 'expert-id', _from: '2026-12-01', _to: '2026-12-31', _offset: 200, _limit: 200 });
  });
  it('rejects an invalid date before reading details and logs the failed call', async () => {
    rpc.mockReturnValue(answer(null));
    await expect(runDetail('list_experts', { from: '2026-02-30' }, ctx)).rejects.toThrow('Invalid calendar date');
    expect(rpc.mock.calls.map(c => c[1]._outcome)).toEqual(['started','error']);
  });
  it('requires OAuth before querying or logging', async () => {
    await expect(runDetail('list_experts', {}, { isAuthenticated: () => false } as ToolContext)).rejects.toThrow('Staff OAuth');
    expect(factory).not.toHaveBeenCalled();
  });
  it('logs metadata only before and after the read-only RPC', async () => {
    rpc.mockImplementation((name: string) => answer(name === 'mcp_detail_report' ? { data: { entries: [{ amount: 80, masked_phone: '98XXXXXX21' }] } } : null));
    const result = await runDetail('get_expert_statement', { search: 'Expert name' }, ctx);
    expect(rpc.mock.calls.map(c => c[0])).toEqual(['mcp_log_detail','mcp_detail_report','mcp_log_detail']);
    expect(rpc.mock.calls[0][1]).toEqual({ _tool: 'get_expert_statement', _outcome: 'started', _rows: 0 });
    expect(rpc.mock.calls[2][1]).toEqual({ _tool: 'get_expert_statement', _outcome: 'success', _rows: 1 });
    expect(result.content[0].text).toContain('98XXXXXX21');
  });
  it('refuses results when durable logging fails', async () => {
    rpc.mockReturnValue(answer(null, { message: 'private value' }));
    await expect(runDetail('list_experts', {}, ctx)).rejects.toThrow('Unable to record');
    expect(rpc).toHaveBeenCalledTimes(1);
  });
  it('redacts database errors and logs denial without names, phones or tokens', async () => {
    rpc.mockImplementation((name: string) => name === 'mcp_detail_report' ? answer(null, { message: 'token secret full phone' }) : answer(null));
    await expect(runDetail('list_customers', {}, ctx)).rejects.toThrow('Super Admin access');
    expect(rpc.mock.calls[2][1]).toEqual({ _tool: 'list_customers', _outcome: 'error', _rows: 0 });
  });
});
