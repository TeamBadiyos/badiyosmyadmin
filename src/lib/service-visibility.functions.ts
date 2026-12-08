import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

export type VisibilitySettings = {
  show_contest_in_rewards: boolean;
  services: { service_key: string; city: string; status: string; visible: boolean }[];
  segments: { slug: string; status: string; visible: boolean }[];
};

export const getGlobalVisibility = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<VisibilitySettings> => {
    const { data: staff, error: staffError } = await context.supabase.from("staff_users").select("role,status").eq("auth_user_id", context.userId).maybeSingle();
    if (staffError) throw new Error(staffError.message);
    if (staff?.status !== "active" || !["super_admin", "ops_manager"].includes(staff.role)) throw new Error("Forbidden");
    const { data, error } = await context.supabase.rpc("app_visibility_settings");
    if (error) throw new Error(error.message);
    return data as unknown as VisibilitySettings;
  });

export const setGlobalVisibility = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: { serviceKey?: string; status?: string; showContest?: boolean }) => {
    if (typeof input.showContest === "boolean") {
      if (input.serviceKey || input.status) throw new Error("One control at a time");
    } else if (!input.serviceKey || !["live", "coming_soon", "temporarily_stopped", "hidden"].includes(input.status ?? "")) throw new Error("Invalid status");
    return input;
  })
  .handler(async ({ data, context }) => {
    const { data: allowed, error: accessError } = await context.supabase.rpc("is_active_staff", { _uid: context.userId, _roles: ["super_admin"] });
    if (accessError) throw new Error(accessError.message);
    if (!allowed) throw new Error("Super admin only");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { error } = await supabaseAdmin.rpc("staff_set_global_visibility", {
      _staff_uid: context.userId,
      ...(data.serviceKey ? { _service_key: data.serviceKey } : {}),
      ...(data.status ? { _status: data.status } : {}),
      ...(typeof data.showContest === "boolean" ? { _show_contest: data.showContest } : {}),
    });
    if (error) throw new Error(error.message);
    return { ok: true };
  });