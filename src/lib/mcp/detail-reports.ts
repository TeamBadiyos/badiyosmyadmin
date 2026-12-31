import { z } from 'zod';
import { reportParams, rangeSchema, type ReportInput } from './reports';
export const DETAIL_REPORTS = [
  { name: 'list_experts', title: 'Expert directory', description: 'Super Admin: scoped expert names, masked phones, skills, zones, status, joined date, lifetime ratings/jobs and date-filtered period jobs/hours/ratings.' },
  { name: 'get_expert_statement', title: 'Expert statement', description: 'Super Admin: effective-date wallet entries, normalized earning/debit types, linked booking numbers, running ledger balance, totals, jobs, hours and tracked leave.' },
  { name: 'get_bookings_detail', title: 'Booking details', description: 'Super Admin: scoped booking times, service, customer/expert names, masked customer phone, zone, bill and payout snapshots.' },
  { name: 'list_customers', title: 'Customer directory', description: 'Super Admin: customers with accessible orders in the selected period, masked phones, scoped lifetime counters, coupons and current wallet.' },
  { name: 'get_customer_detail', title: 'Customer details', description: 'Super Admin: find an accessible customer by ID or name and read scoped bookings, coupons, referrals and current wallet.' },
  { name: 'get_partner_detail', title: 'Partner details', description: 'Super Admin: one accessible partner, plan, masked phone, city/zone, commission lines and payout batches.' },
  { name: 'get_lucky_draw_detail', title: 'Lucky Draw details', description: 'Super Admin: campaigns overlapping the period, prizes, scoped winner names, coupon status and leaderboard adjustments. Requires all-city access and no scope filter.' },
  { name: 'list_mcp_read_tables', title: 'Approved read tables', description: 'Super Admin: list curated, privacy-reviewed mcp_read views and columns. No arbitrary SQL or unreviewed tables.' },
  { name: 'get_meg_statements', title: 'MEG statements', description: 'Super Admin: scoped monthly MEG drafts/approvals, attendance deductions, earnings, top-ups and travel totals with masked phones.' },
] as const;
export type DetailName = typeof DETAIL_REPORTS[number]['name'];
export interface DetailInput extends ReportInput { id?: string; search?: string; status?: string; offset?: number; limit?: number }
export const detailSchema = {
  ...rangeSchema,
  id: z.string().uuid().optional().describe('Expert/customer/partner/campaign UUID, depending on the tool; for bookings this is the assigned expert UUID.'),
  search: z.string().trim().min(1).max(100).optional().describe('Name search. Statements and partner detail require exactly one match; choose an ID from the directory if ambiguous.'),
  status: z.string().min(1).max(50).optional().describe('Exact expert or booking status, where supported.'),
  offset: z.number().int().min(0).max(1000000).default(0).describe('Zero-based page offset. Repeat with offset + limit while has_more is true.'),
  limit: z.number().int().min(1).max(1000).default(200).describe('Maximum rows per collection, 1–1000. Reduce for large responses.'),
};
export function detailParams(name: DetailName, input: DetailInput, now?: Date) {
  const dates = reportParams('get_overview', input, now);
  return { _report: name, _from: dates._from, _to: dates._to, _city: dates._city, _zone: dates._zone, _service: dates._service, _id: input.id ?? null, _search: input.search ?? null, _status: input.status ?? null, _offset: input.offset ?? 0, _limit: input.limit ?? 200 };
}
