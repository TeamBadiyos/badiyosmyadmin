import { describe, expect, it, vi } from 'vitest';
import { loadConsent, decideConsent } from './oauth-consent';
import { supabase } from '@/integrations/supabase/client';

function mockClient(active = true) {
  const client = {
    auth: { getUser: vi.fn().mockResolvedValue({ data: { user: { id: 'staff-id' } } }), oauth: {
      getAuthorizationDetails: vi.fn().mockResolvedValue({ data: { client: { name: 'Claude' }, scope: 'openid profile' } }),
      approveAuthorization: vi.fn().mockResolvedValue({ data: { redirect_url: 'https://claude.ai/callback?code=test' } }),
      denyAuthorization: vi.fn().mockResolvedValue({ data: { redirect_url: 'https://claude.ai/callback?error=access_denied' } }),
    } },
    rpc: vi.fn().mockResolvedValue({ data: active }),
    from: vi.fn().mockReturnValue({ select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: { name: 'Test Staff' } }) }) }) }),
  };
  return { client, sdk: client as unknown as typeof supabase };
}

describe('staff OAuth consent', () => {
  it('loads client, requested scopes and verified staff name', async () => {
    const { client, sdk } = mockClient();
    expect(await loadConsent('request', sdk)).toEqual({ clientName: 'Claude', staffName: 'Test Staff', scopes: ['openid', 'profile'] });
    expect(client.rpc).toHaveBeenCalledWith('is_active_staff', { _uid: 'staff-id' });
  });
  it('denies non-staff without loading details or approving', async () => {
    const { client, sdk } = mockClient(false);
    await expect(loadConsent('request', sdk)).rejects.toThrow('Access denied');
    expect(client.auth.oauth.denyAuthorization).toHaveBeenCalledWith('request', { skipBrowserRedirect: true });
    expect(client.auth.oauth.getAuthorizationDetails).not.toHaveBeenCalled();
    expect(client.auth.oauth.approveAuthorization).not.toHaveBeenCalled();
  });
  it('checks active staff again immediately before approval', async () => {
    const { client, sdk } = mockClient(false);
    await expect(decideConsent('request', true, sdk)).rejects.toThrow('Access denied');
    expect(client.auth.oauth.approveAuthorization).not.toHaveBeenCalled();
    expect(client.auth.oauth.denyAuthorization).toHaveBeenCalled();
  });
  it('returns provider destinations for Allow and Deny', async () => {
    const { sdk } = mockClient();
    expect(await decideConsent('request', true, sdk)).toBe('https://claude.ai/callback?code=test');
    expect(await decideConsent('request', false, sdk)).toBe('https://claude.ai/callback?error=access_denied');
  });
  it('gives recovery guidance for completed and expired requests', async () => {
    const { client, sdk } = mockClient();
    client.auth.oauth.getAuthorizationDetails.mockResolvedValueOnce({ data: { redirect_url: 'https://claude.ai/callback' } });
    await expect(loadConsent('request', sdk)).rejects.toThrow('already been approved');
    client.auth.oauth.getAuthorizationDetails.mockResolvedValueOnce({ data: null });
    await expect(loadConsent('request', sdk)).rejects.toThrow('unavailable or expired');
  });
});