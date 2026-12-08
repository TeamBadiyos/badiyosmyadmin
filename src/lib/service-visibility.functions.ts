import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

export type VisibilitySettings = {
  show_contest_in_rewards: boolean;
  services: { service_key: string; city: string; status: string; visible: boolean; show_in_command_center?: boolean }[];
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
    const settings = data as unknown as VisibilitySettings;
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: flags, error: flagsError } = await supabaseAdmin.from("service_flags").select("service_key,city,show_in_command_center");
    if (flagsError) throw new Error(flagsError.message);
    return { ...settings, services: settings.services.map(s => ({ ...s, show_in_command_center: flags?.find(f => f.service_key === s.service_key && f.city === s.city)?.show_in_command_center ?? true })) };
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
export const getCCVisibility = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { data: staff, error } = await context.supabase.from("staff_users").select("status").eq("auth_user_id", context.userId).maybeSingle();
    if (error || staff?.status !== "active") throw new Error("Active staff only");
    const { data: cities, error: cityError } = await context.supabase.rpc("staff_allowed_city_ids");
    if (cityError) throw new Error(cityError.message);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data, error: readError } = await supabaseAdmin.from("service_flags").select("service_key,city_id,show_in_command_center").in("city_id", cities ?? []);
    if (readError) throw new Error(readError.message);
    return data ?? [];
  });
export const setCCVisibility = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: { serviceKey: string; show: boolean }) => {
    if (!["clean_parent", "clean", "wash", "solar", "store", "food", "courier"].includes(input.serviceKey) || typeof input.show !== "boolean") throw new Error("Invalid control");
    return input;
  })
  .handler(async ({ context, data }) => {
    const { data: allowed, error } = await context.supabase.rpc("is_active_staff", { _uid: context.userId, _roles: ["super_admin"] });
    if (error || !allowed) throw new Error("Super admin only");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { error: saveError } = await supabaseAdmin.rpc("staff_set_cc_service_visibility", { _staff_uid: context.userId, _service_key: data.serviceKey, _show: data.show });
    if (saveError) throw new Error(saveError.message);
    return { ok: true };
  });
