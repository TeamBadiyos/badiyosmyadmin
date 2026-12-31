import { createFileRoute, redirect } from '@tanstack/react-router';

// Preserve previously issued URLs without duplicating consent logic.
export const Route = createFileRoute('/.lovable/oauth/consent')({
  validateSearch: (s: Record<string, unknown>): { authorization_id?: string } =>
    typeof s['authorization_id'] === 'string' ? { authorization_id: s['authorization_id'] } : {},
  beforeLoad: ({ search }) => { throw redirect({ to: '/oauth/consent', search, replace: true }); },
});