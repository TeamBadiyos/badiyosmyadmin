import { describe, expect, it, vi } from 'vitest';
import { REPORTS, reportParams } from './reports';
import { oauthReturnPath, authorizationRedirect } from '../oauth-return-path';

describe('analytics report rules', () => {
  it('uses the last 30 IST days at a UTC day boundary', () => {
    expect(reportParams('get_overview', {}, new Date('2026-12-30T20:00:00Z'))).toMatchObject({ _from: '2026-12-02', _to: '2026-12-31', _city: null, _zone: null });
  });
  it('accepts exactly 366 inclusive days and rejects larger/reversed/invalid dates', () => {
    expect(reportParams('get_overview', { from: '2026-01-01', to: '2027-01-01' })._from).toBe('2026-01-01');
    for (const input of [{ from: '2026-01-01', to: '2027-01-02' }, { from: '2026-12-31', to: '2026-12-30' }, { from: '2026-02-30' }]) expect(() => reportParams('get_overview', input)).toThrow();
  });
  it('preserves supplied scope rather than substituting caller identity', () => {
    expect(reportParams('get_support', { city: 'city', zone: 'zone', service: 'clean' })).toMatchObject({ _city: 'city', _zone: 'zone', _service: 'clean' });
  });
  it('offers only all nine approved reports, without SQL or mutation', () => {
    expect(REPORTS.map(r => r.name)).toEqual(['get_overview','get_bookings_trend','get_customer_metrics','get_expert_metrics','get_ops_sla','get_finance','get_marketing','get_cancellations','get_support']);
  });
});
describe('OAuth returns', () => {
  it('preserves local consent query and fragment', () => {
    expect(oauthReturnPath('/.lovable/oauth/consent?authorization_id=abc#return')).toBe('/.lovable/oauth/consent?authorization_id=abc#return');
  });
  it('rejects external, network, backslash and control redirects', () => {
    for (const input of ['https://outside.invalid', '//outside.invalid', '/\\outside.invalid', '/ok\n', null]) expect(oauthReturnPath(input)).toBe('/');
  });
  it('accepts only HTTPS authorization server redirects', () => {
    expect(authorizationRedirect('https://claude.ai/callback?code=a')).toBe('https://claude.ai/callback?code=a');
    expect(authorizationRedirect('javascript:alert(1)')).toBeNull();
    expect(authorizationRedirect('/auth')).toBeNull();
  });
});
