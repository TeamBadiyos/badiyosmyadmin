import { createFileRoute, redirect, Link } from '@tanstack/react-router';
import { useState } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { authorizationRedirect } from '@/lib/oauth-return-path';

export const Route = createFileRoute('/.lovable/oauth/consent')({
  ssr: false,
  validateSearch: (s: Record<string, unknown>): { authorization_id?: string } => typeof s['authorization_id'] === 'string' ? { authorization_id: s['authorization_id'] } : {},
  head: () => ({ meta: [
    { title: 'Authorize analytics — Badiyos Command Center' },
    { name: 'description', content: 'Authorize a protected read-only analytics connection using your existing staff access.' },
    { property: 'og:title', content: 'Authorize analytics — Badiyos Command Center' },
    { property: 'og:description', content: 'Staff-only, PII-free analytics authorization.' },
    { property: 'og:type', content: 'website' }, { name: 'twitter:card', content: 'summary' }, { name: 'robots', content: 'noindex' },
  ] }),
  beforeLoad: async ({ search, location }) => {
    if (!search.authorization_id) throw new Error('Missing authorization request. Start the connection again in Claude.');
    const { data } = await supabase.auth.getSession();
    if (!data.session) throw redirect({ to: '/auth', search: { next: location.pathname + location.searchStr } });
  },
  loader: async ({ location }) => {
    const id = new URLSearchParams(location.searchStr).get('authorization_id');
    if (!id) throw new Error('Missing authorization request.');
    const { data: user, error: userError } = await supabase.auth.getUser();
    if (userError || !user.user) throw new Error('Your sign-in expired. Sign in and start the connection again.');
    const { data: staff, error: staffError } = await supabase.from('staff_users').select('role,status').eq('auth_user_id', user.user.id).maybeSingle();
    if (staffError || !staff || staff.status !== 'active' || !['super_admin', 'ops_manager', 'area_partner'].includes(staff.role)) throw new Error('An active Command Center staff account is required.');
    const { data, error } = await supabase.auth.oauth.getAuthorizationDetails(id);
    if (error || !data) throw new Error('This authorization request is unavailable or expired. Start the connection again in Claude.');
    if ('redirect_url' in data) {
      const target = authorizationRedirect(data.redirect_url);
      if (!target) throw new Error('The authorization server returned an invalid redirect.');
      throw redirect({ href: target });
    }
    return { clientName: data.client.name ?? 'the requesting assistant', role: staff.role };
  },
  component: Consent,
  pendingComponent: () => <main className="p-8" role="status">Checking authorization request…</main>,
  errorComponent: ({ error }) => <main className="min-h-screen flex items-center justify-center p-6"><section className="max-w-lg rounded-2xl border border-border bg-card p-8"><h1 className="text-xl font-bold">Unable to authorize analytics</h1><p role="alert" className="my-4">{error instanceof Error ? error.message : 'Authorization unavailable.'}</p><Link to="/auth" className="text-primary underline">Sign in</Link><p className="mt-4 text-sm text-muted-foreground">Restart the connection in Claude for a new authorization request.</p></section></main>,
  notFoundComponent: () => <main>Authorization request not found.</main>,
});

function Consent() {
  const { clientName } = Route.useLoaderData();
  const { authorization_id } = Route.useSearch();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function decide(approve: boolean) {
    if (busy || !authorization_id) return;
    setBusy(true); setError(null);
    try {
      const { data, error: failure } = approve
        ? await supabase.auth.oauth.approveAuthorization(authorization_id, { skipBrowserRedirect: true })
        : await supabase.auth.oauth.denyAuthorization(authorization_id, { skipBrowserRedirect: true });
      if (failure) throw new Error(approve ? 'Approval failed. Try again or restart the connection in Claude.' : 'Denial failed. Try again or close this request.');
      const target = authorizationRedirect(data?.redirect_url);
      if (!target) throw new Error('The authorization server did not return a valid destination.');
      window.location.assign(target);
    } catch (failure) { setError(failure instanceof Error ? failure.message : 'Authorization failed.'); setBusy(false); }
  }
  return <main className="min-h-screen flex items-center justify-center p-6 bg-background"><section className="max-w-lg w-full rounded-2xl border border-border bg-card p-8">
    <h1 className="text-2xl font-bold text-foreground">Connect {clientName} to Badiyos analytics</h1>
    <p className="mt-4">This connection can read predefined analytics reports using your staff account.</p>
    <ul className="my-5 list-disc pl-5 space-y-2 text-sm"><li>Your existing city and zone permissions still apply.</li><li>No customer or expert names, contacts, addresses, payment references, OTPs or tokens are returned.</li><li>No bookings, payments or settings can be changed.</li><li>Calls are logged by tool name, time, outcome and row count only.</li></ul>
    <p className="text-sm text-muted-foreground">Only approve if you recognize the requesting assistant.</p>
    {error && <p role="alert" className="mt-4 text-destructive">{error}</p>}
    <div className="mt-6 flex gap-3"><button className="rounded-lg bg-primary px-5 py-3 font-semibold text-primary-foreground disabled:opacity-50" disabled={busy} onClick={() => decide(true)}>Approve read-only access</button><button className="rounded-lg border border-border px-5 py-3 disabled:opacity-50" disabled={busy} onClick={() => decide(false)}>Deny</button></div>
    {busy && <p className="mt-4" role="status">Completing authorization…</p>}
  </section></main>;
}
