# Remote analytics
- Use @lovable.dev/mcp-js with Supabase caller-scoped OAuth and only security-invoker staff-scoped analytics reports; never use service-role clients or arbitrary SQL — why: preserve existing city/zone RLS and privacy-reviewed read-only access. Super Admin detail views allow names and first-two/last-two masked phones only; non-admin aggregate behavior must stay unchanged.
- The only write in a tool is metadata logging; never log arguments, returned data, tokens or source errors — why: audit analytics without exposing sensitive information or changing business state.
