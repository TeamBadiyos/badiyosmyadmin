export function oauthReturnPath(value: unknown): string {
  if (typeof value !== 'string' || !value.startsWith('/') || value.startsWith('//') || /[\\\u0000-\u001f\u007f]/.test(value)) return '/';
  const origin = 'https://app.invalid';
  try {
    const target = new URL(value, origin);
    if (target.origin !== origin || target.pathname.startsWith('//')) return '/';
    return target.pathname + target.search + target.hash;
  } catch { return '/'; }
}
export function authorizationRedirect(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  try { const target = new URL(value); return target.protocol === 'https:' ? target.href : null; } catch { return null; }
}
