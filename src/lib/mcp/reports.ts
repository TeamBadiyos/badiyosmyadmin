import { z } from 'zod';
export const REPORTS = [
  { name: 'get_overview', title: 'Overview', description: 'Scoped orders, GMV, net sales, AOV, new/repeat customers, cancellations and experts versus the previous equal-length period.' },
  { name: 'get_bookings_trend', title: 'Booking trends', description: 'Order counts and GMV grouped by IST day, week, hour, weekday, service or area.' },
  { name: 'get_customer_metrics', title: 'Customer metrics', description: 'Scoped new/repeat customers, churn, signup cohorts and top areas; no customer identities.' },
  { name: 'get_expert_metrics', title: 'Expert metrics', description: 'Jobs, hours, payout snapshots, cancellations and ratings by expert UUID. Expert names only for Super Admin; no contacts.' },
  { name: 'get_ops_sla', title: 'Operations SLA', description: 'Assignment and arrival times, instant 30-minute arrival performance, scheduled on-time arrivals and area/hour delays.' },
  { name: 'get_finance', title: 'Finance', description: 'Scoped sales, GST, discounts, refunds, payout snapshots, wallet movements and matched settled gateway fees.' },
  { name: 'get_marketing', title: 'Marketing', description: 'Scoped signup/referral counts, coupon usage and attributed broadcasts; global campaign/click counts only for unrestricted staff.' },
  { name: 'get_cancellations', title: 'Cancellations', description: 'Cancellation counts by normalized reason, actor, service and IST hour; never free-text reasons.' },
  { name: 'get_support', title: 'Support', description: 'Scoped ticket counts by normalized category/status and resolution time; no messages or customer information.' },
] as const;
export type ReportName = typeof REPORTS[number]['name'];
export const rangeSchema = {
  from: z.string().optional().describe('Inclusive IST start date YYYY-MM-DD; default 29 days before today.'),
  to: z.string().optional().describe('Inclusive IST end date YYYY-MM-DD; default today. Maximum 366 days.'),
  city: z.string().uuid().optional().describe('Optional allowed city UUID; existing selected city and permissions still apply.'),
  zone: z.string().uuid().optional().describe('Optional allowed zone UUID; never expands staff zone access.'),
  service: z.enum(['clean', 'wash', 'solar', 'store', 'food', 'courier']).optional().describe('Optional service; reports include hidden services too.'),
};
export interface ReportInput { from?: string; to?: string; city?: string; zone?: string; service?: string; group_by?: string }
function dateValue(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) throw new Error('Dates must be YYYY-MM-DD');
  const date = new Date(`${value}T00:00:00Z`);
  if (!Number.isFinite(date.getTime()) || date.toISOString().slice(0, 10) !== value) throw new Error('Invalid calendar date');
  return date;
}
export function reportParams(name: ReportName, input: ReportInput, now = new Date()) {
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);
  const to = input.to ?? today;
  const end = dateValue(to);
  const from = input.from ?? new Date(end.getTime() - 29 * 86400000).toISOString().slice(0, 10);
  const start = dateValue(from);
  const days = (end.getTime() - start.getTime()) / 86400000;
  if (days < 0 || days > 365) throw new Error('Date range must be 1–366 days');
  return { _report: name, _from: from, _to: to, _city: input.city ?? null, _zone: input.zone ?? null, _service: input.service ?? null, _group: input.group_by ?? 'day' };
}
