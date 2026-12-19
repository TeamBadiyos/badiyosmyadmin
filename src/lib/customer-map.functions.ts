import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import type { CustomerMapPin } from "@/lib/customer-map-pins";

export const getCustomerMapPins = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) => z.object({ cityId: z.string().uuid().nullable(), south: z.number().min(-90).max(90), north: z.number().min(-90).max(90), west: z.number().min(-180).max(180), east: z.number().min(-180).max(180), cursor: z.string().max(200).default("") }).refine(d => d.south <= d.north, "Invalid map bounds").parse(input))
  .handler(async ({ data, context }): Promise<{ pins: CustomerMapPin[]; nextCursor: string | null }> => {
    const { data: staff, error: accessError } = await context.supabase.from("staff_users").select("status,role").eq("auth_user_id", context.userId).maybeSingle();
    if (accessError || staff?.status !== "active" || !["super_admin", "ops_manager", "area_partner"].includes(staff.role)) throw new Error("Active staff only");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: result, error } = await supabaseAdmin.rpc("staff_customer_map_pins", { _staff_uid: context.userId, _city_id: data.cityId ?? undefined, _south: data.south, _north: data.north, _west: data.west, _east: data.east, _cursor: data.cursor });
    if (error) throw new Error("Customer locations could not load");
    return result as unknown as { pins: CustomerMapPin[]; nextCursor: string | null };
  });
