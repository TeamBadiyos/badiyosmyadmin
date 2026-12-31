import { createFileRoute, redirect, Link } from '@tanstack/react-router';
import { useState } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { loadConsent, decideConsent } from '@/lib/oauth-consent';

export const Route = createFileRoute('/oauth/consent')({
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
    return loadConsent(id);
  },
  component: Consent,
  pendingComponent: () => <main className="p-8" role="status">Checking authorization request…</main>,
  errorComponent: ({ error }) => <main className="min-h-screen flex items-center justify-center p-6"><section className="max-w-lg rounded-2xl border border-border bg-card p-8"><h1 className="text-xl font-bold">{error instanceof Error && error.message.startsWith('Access denied') ? 'Access denied' : 'Unable to authorize analytics'}</h1><p role="alert" className="my-4">{error instanceof Error ? error.message : 'Authorization unavailable.'}</p><Link to="/auth" className="text-primary underline">Sign in</Link><p className="mt-4 text-sm text-muted-foreground">Try again from Claude</p></section></main>,
  notFoundComponent: () => <main>Authorization request not found.</main>,
});

function Consent() {
  const { clientName, staffName, scopes } = Route.useLoaderData();
  const { authorization_id } = Route.useSearch();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function decide(approve: boolean) {
    if (busy || !authorization_id) return;
    setBusy(true); setError(null);
    try {
      const target = await decideConsent(authorization_id, approve);
      window.location.assign(target);
    } catch (failure) { setError(failure instanceof Error ? failure.message : 'Authorization failed.'); setBusy(false); }
  }
  return <main className="min-h-screen flex items-center justify-center p-6 bg-background"><section className="max-w-lg w-full rounded-2xl border border-border bg-card p-8">
    <h1 className="text-2xl font-bold text-foreground">Connect {clientName} to Badiyos analytics</h1>
    <p className="mt-4">Signed in as: {staffName}</p>
    <p className="mt-2">Requested scopes: {scopes.length ? scopes.join(', ') : 'No scopes requested'}</p>
    <p className="mt-4">This connection can read predefined analytics reports using your staff account.</p>
    <ul className="my-5 list-disc pl-5 space-y-2 text-sm"><li>Your existing city and zone permissions still apply.</li><li>No customer or expert names, contacts, addresses, payment references, OTPs or tokens are returned.</li><li>No bookings, payments or settings can be changed.</li><li>Calls are logged by tool name, time, outcome and row count only.</li></ul>
    <p className="text-sm text-muted-foreground">Only approve if you recognize the requesting assistant.</p>
    {error && <p role="alert" className="mt-4 text-destructive">{error}</p>}
    <div className="mt-6 flex gap-3"><button className="rounded-lg bg-primary px-5 py-3 font-semibold text-primary-foreground disabled:opacity-50" disabled={busy} onClick={() => decide(true)}>Allow</button><button className="rounded-lg border border-border px-5 py-3 disabled:opacity-50" disabled={busy} onClick={() => decide(false)}>Deny</button></div>
    {busy && <p className="mt-4" role="status">Completing authorization…</p>}
  </section></main>;
}
