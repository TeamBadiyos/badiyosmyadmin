import { supabase } from '@/integrations/supabase/client';
import { authorizationRedirect } from './oauth-return-path';

export async function requireConsentStaff(client = supabase) {
  const { data, error } = await client.auth.getUser();
  if (error || !data.user) throw new Error('Your sign-in expired. Try again from Claude after signing in.');
  const { data: active, error: staffError } = await client.rpc('is_active_staff', { _uid: data.user.id });
  if (staffError || active !== true) throw new Error('Access denied');
  const { data: staff, error: nameError } = await client.from('staff_users').select('name').eq('auth_user_id', data.user.id).maybeSingle();
  if (nameError || !staff) throw new Error('Access denied');
  return staff.name;
}

export async function loadConsent(id: string, client = supabase) {
  let staffName: string;
  try { staffName = await requireConsentStaff(client); }
  catch (error) {
    if (error instanceof Error && error.message === 'Access denied') {
      const { error: denialError } = await client.auth.oauth.denyAuthorization(id, { skipBrowserRedirect: true });
      throw new Error(denialError ? 'Access denied. The request could not be denied; close it and try again from Claude.' : 'Access denied. This authorization request was denied.');
    }
    throw error;
  }
  const { data, error } = await client.auth.oauth.getAuthorizationDetails(id);
  if (error || !data) throw new Error('This authorization request is unavailable or expired. Try again from Claude.');
  if ('redirect_url' in data) throw new Error('This request has already been approved or completed. Try again from Claude.');
  return { clientName: data.client.name ?? 'the requesting assistant', staffName, scopes: data.scope.split(/\s+/).filter(Boolean) };
}

export async function decideConsent(id: string, approve: boolean, client = supabase) {
  if (approve) {
    try { await requireConsentStaff(client); }
    catch { await client.auth.oauth.denyAuthorization(id, { skipBrowserRedirect: true }); throw new Error('Access denied. Only active staff may approve. Try again from Claude.'); }
  }
  const { data, error } = approve
    ? await client.auth.oauth.approveAuthorization(id, { skipBrowserRedirect: true })
    : await client.auth.oauth.denyAuthorization(id, { skipBrowserRedirect: true });
  if (error) throw new Error(approve ? 'Approval failed. Try again or restart the connection in Claude.' : 'Denial failed. Try again or close this request.');
  const target = authorizationRedirect(data?.redirect_url);
  if (!target) throw new Error('The authorization server did not return a valid destination. Try again from Claude.');
  return target;
}