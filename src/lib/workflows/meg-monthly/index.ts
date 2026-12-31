import { createWorkflow } from "@lovable.dev/workflows-sdk";
export const megMonthly = createWorkflow({
  id: "meg-monthly",
  version: "v1",
  description:
    "Creates previous-month MEG drafts on the first day of each month in India, with no wallet credits or automatic approval.",
}).handler(async (ctx) => {
  return await ctx.step(
    "create-monthly-drafts",
    async () => {
      const now = new Date();
      const day = new Intl.DateTimeFormat("en-GB", {
        timeZone: "Asia/Kolkata",
        day: "numeric",
      }).format(now);
      if (Number(day) !== 1) return { created: 0, skipped: true };
      const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
      const { data, error } = await supabaseAdmin.rpc("system_generate_meg_previous");
      if (error) throw new Error("MEG draft generation failed");
      return { created: Number(data ?? 0), skipped: false };
    },
    {
      retry: { maxAttempts: 3, backoff: "exponential", baseMs: 1000 },
      meta: {
        title: "Create monthly MEG drafts",
        description: `Creates a draft for the previous calendar month on the first day of each month in India.
- Includes only experts with MEG enabled and an effective date in or before that month.
- Counts default Present days, leave, half days and every three Lates as half a day.
- Compares the guarantee with order earnings, outer-zone travel credits and bonuses; never subtracts debits, TDS or payouts.
- Skips existing drafts and approved statements; never credits a wallet or approves a statement.
- Does nothing on other days.`,
      },
    },
  );
});
