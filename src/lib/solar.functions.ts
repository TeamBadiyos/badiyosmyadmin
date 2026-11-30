import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import type { Json } from "@/integrations/supabase/types";

export type SolarPriceRow = { id: string; label: string; mrp: number; offer: number; offer_on: boolean; price: number; active: boolean };
export type SolarConfig = { canEdit: boolean; settings: Record<string, string>; flag: { status: string; is_active: boolean }; prices: SolarPriceRow[] };
export type SolarPatch = { settings?: Record<string, string>; prices?: Pick<SolarPriceRow, "id" | "mrp" | "offer" | "offer_on">[]; status?: "live" | "coming_soon"; enabled?: boolean };
export const getSolarConfig = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth])
  .inputValidator((i: { cityId: string }) => i)
  .handler(async ({ data, context }): Promise<SolarConfig> => {
    const { data: r, error } = await context.supabase.rpc("staff_solar_settings", { _city_id: data.cityId });
    if (error) throw new Error(error.message);
    return r as unknown as SolarConfig;
  });
export const saveSolarConfig = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth])
  .inputValidator((i: { cityId: string; patch: SolarPatch }) => i)
  .handler(async ({ data, context }): Promise<SolarConfig> => {
    const { data: r, error } = await context.supabase.rpc("staff_solar_settings", { _city_id: data.cityId, _patch: data.patch as unknown as Json });
    if (error) throw new Error(error.message);
    return r as unknown as SolarConfig;
  });