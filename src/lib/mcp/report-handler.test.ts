import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ToolContext } from '@lovable.dev/mcp-js';
const { rpc, factory } = vi.hoisted(() => ({ rpc: vi.fn(), factory: vi.fn() }));
vi.mock('./supabase', () => ({ supabaseForUser: factory }));
import { runReport } from './report-handler';
const context = { isAuthenticated: () => true, signal: new AbortController().signal } as ToolContext;
const answer = (data: unknown, error: unknown = null) => ({ abortSignal: () => Promise.resolve({ data, error }) });
beforeEach(() => { rpc.mockReset(); factory.mockReset(); factory.mockReturnValue({ rpc }); });
describe('analytics caller and log contract', () => {
  it('records start and success while returning only the aggregate response', async () => {
    rpc.mockImplementation((name: string) => answer(name === 'mcp_named_analytics_report' ? { report: 'get_overview', data: { periods: [{ bookings: 2, gmv: 100 }] } } : null));
    const result = await runReport('get_overview', {}, context);
    expect(rpc.mock.calls.map(call => [call[0], call[1]._outcome])).toEqual([['mcp_log_call','started'],['mcp_named_analytics_report',undefined],['mcp_log_call','success']]);
    expect(rpc.mock.calls[2][1]).toEqual({ _tool: 'get_overview', _outcome: 'success', _rows: 1 });
    expect(result.content[0].text).toContain('"gmv":100');
    expect(rpc.mock.calls[0][1]).not.toHaveProperty('data');
  });
  it('blocks report access when durable logging fails', async () => {
    rpc.mockReturnValue(answer(null,{ message: 'private detail' }));
    await expect(runReport('get_overview', {}, context)).rejects.toThrow('Unable to record');
    expect(rpc).toHaveBeenCalledTimes(1);
  });
  it('logs errors without echoing source errors or private data', async () => {
    rpc.mockImplementation((name: string) => name === 'mcp_named_analytics_report' ? answer(null,{ message: 'Customer phone +919999999999' }) : answer(null));
    await expect(runReport('get_overview', {}, context)).rejects.toThrow('Report unavailable');
    expect(rpc.mock.calls[2][1]).toEqual({ _tool: 'get_overview', _outcome: 'error', _rows: 0 });
  });
  it('logs invalid date calls and does not query business data', async () => {
    rpc.mockReturnValue(answer(null));
    await expect(runReport('get_overview',{from:'2026-02-30'},context)).rejects.toThrow('Invalid calendar date');
    expect(rpc.mock.calls.map(call => call[1]._outcome)).toEqual(['started','error']);
  });
  it('requires authentication even for the available reports catalog', async () => {
    await expect(runReport('list_available_reports',{}, { isAuthenticated: () => false } as ToolContext)).rejects.toThrow('Staff OAuth');
    expect(factory).not.toHaveBeenCalled();
  });
  it('logs the catalog and never issues a business read or write', async () => {
    rpc.mockReturnValue(answer(null));
    const result=await runReport('list_available_reports',{},context);
    expect(JSON.parse(result.content[0].text).reports).toHaveLength(9);
    expect(rpc.mock.calls.every(call=>call[0]==='mcp_log_call')).toBe(true);
  });
});
