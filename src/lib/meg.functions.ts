import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
const month = z.string().regex(/^\d{4}-\d{2}-01$/);
const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const actionSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("setup"),
    expert: z.string().uuid(),
    enabled: z.boolean(),
    amount: z.number().finite().min(0).max(10000000),
    from: date,
  }),
  z.object({
    action: z.literal("attendance"),
    expert: z.string().uuid(),
    date,
    status: z.enum(["present", "leave", "half_day", "late"]),
    note: z.string().max(1000),
  }),
  z.object({ action: z.literal("generate"), month, expert: z.string().uuid().optional() }),
  z.object({ action: z.literal("approve"), ids: z.array(z.string().uuid()).min(1).max(200) }),
  z.object({ action: z.literal("cap"), cap: z.number().finite().min(0).max(100000) }),
  z.object({
    action: z.literal("travel"),
    expert: z.string().uuid(),
    booking: z.string().uuid().nullable(),
    amount: z.number().finite().positive().max(10000000),
    choice: z.enum(["maid_full", "company_extra"]),
    note: z.string().trim().min(1).max(1000),
    date,
  }),
]);
export type MEGAction = z.infer<typeof actionSchema>;
export const megAction = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v: MEGAction) => actionSchema.parse(v))
  .handler(async ({ data, context }) => {
    const roles =
      data.action === "attendance" || data.action === "generate"
        ? ["super_admin", "ops_manager"]
        : ["super_admin"];
    const check = await context.supabase.rpc("is_active_staff", {
      _uid: context.userId,
      _roles: roles,
    });
    if (check.error || !check.data) throw new Error("Staff permission required");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const result = await supabaseAdmin.rpc("staff_meg_action", {
      _staff_uid: context.userId,
      _action: data.action,
      _input: data,
    });
    if (result.error) throw new Error(result.error.message);
    return result.data as { count?: number; id?: string };
  });
export const getMEG = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v: { month: string; expert?: string }) =>
    z.object({ month, expert: z.string().uuid().optional() }).parse(v),
  )
  .handler(async ({ data, context }) => {
    const check = await context.supabase.rpc("is_active_staff", {
      _uid: context.userId,
      _roles: ["super_admin", "ops_manager"],
    });
    if (check.error || !check.data) throw new Error("Staff permission required");
    let settingsQ = context.supabase
      .from("expert_meg_settings")
      .select("*")
      .order("expert_id")
      .limit(200);
    let statementsQ = context.supabase
      .from("expert_meg_statements")
      .select("*")
      .eq("month", data.month)
      .order("expert_id")
      .limit(200);
    if (data.expert) {
      settingsQ = settingsQ.eq("expert_id", data.expert);
      statementsQ = statementsQ.eq("expert_id", data.expert);
    }
    const end = new Date(`${data.month}T00:00:00Z`);
    end.setUTCMonth(end.getUTCMonth() + 1);
    const next = end.toISOString().slice(0, 10);
    const [settings, statements, experts, cap, attendance, travel, bookings] = await Promise.all([
      settingsQ,
      statementsQ,
      context.supabase.from("experts").select("id,name").order("name").limit(1000),
      context.supabase.from("meg_travel_settings").select("hourly_cap").eq("id", true).single(),
      data.expert
        ? context.supabase
            .from("expert_meg_attendance")
            .select("*")
            .eq("expert_id", data.expert)
            .gte("attendance_date", data.month)
            .lt("attendance_date", next)
            .order("attendance_date")
        : Promise.resolve({ data: [], error: null }),
      data.expert
        ? context.supabase
            .from("expert_travel_debits")
            .select("*")
            .eq("expert_id", data.expert)
            .gte("adjustment_date", data.month)
            .lt("adjustment_date", next)
            .order("adjustment_date", { ascending: false })
            .limit(200)
        : Promise.resolve({ data: [], error: null }),
      data.expert
        ? context.supabase
            .from("bookings")
            .select("id,booking_number,service_duration_minutes,scheduled_date")
            .eq("assigned_expert_id", data.expert)
            .order("created_at", { ascending: false })
            .limit(200)
        : Promise.resolve({ data: [], error: null }),
    ]);
    for (const r of [settings, statements, experts, cap, attendance, travel, bookings])
      if (r.error) throw new Error(r.error.message);
    const ids = [
      ...(data.expert ? [data.expert] : []),
      ...(statements.data ?? []).map((s) => s.id),
      ...(attendance.data ?? []).map((a) => a.id),
      ...(travel.data ?? []).map((t) => t.id),
    ];
    const history = ids.length
      ? await context.supabase
          .from("audit_logs")
          .select("id,action,actor_id,created_at,after_state")
          .in("target_id", ids)
          .in("action", ["meg_setup", "meg_attendance", "meg_draft", "meg_approve", "travel_debit"])
          .order("created_at", { ascending: false })
          .limit(100)
      : { data: [], error: null };
    if (history.error) throw new Error(history.error.message);
    return {
      settings: settings.data ?? [],
      statements: statements.data ?? [],
      experts: experts.data ?? [],
      cap: Number(cap.data?.hourly_cap ?? 20),
      attendance: attendance.data ?? [],
      travel: travel.data ?? [],
      bookings: bookings.data ?? [],
      history: history.data ?? [],
    };
  });
