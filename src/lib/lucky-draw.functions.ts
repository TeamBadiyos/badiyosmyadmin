import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function requireRewardsViewer(supabase: any, userId: string) {
  const { data } = await supabase.from("staff_users").select("role, status").eq("auth_user_id", userId).maybeSingle();
  if (!data || data.status !== "active" || !["super_admin", "ops_manager"].includes(data.role)) throw new Error("Forbidden");
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function requireSuperAdmin(supabase: any, userId: string) {
  const { data } = await supabase
    .from("staff_users")
    .select("role, status")
    .eq("auth_user_id", userId)
    .maybeSingle();
  if (!data || data.status !== "active" || data.role !== "super_admin") {
    throw new Error("Super Admin only");
  }
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function rpc(supabase: any, fn: string, args: Record<string, unknown>) {
  const { data, error } = await supabase.rpc(fn, args);
  if (error) throw new Error(error.message);
  return data;
}

export type LuckyCampaign = {
  id: string;
  title: string;
  description: string | null;
  banner_url: string | null;
  start_at: string;
  end_at: string;
  enrolment_target: number;
  is_active: boolean;
  show_enrolled_count: boolean;
  show_leaderboard: boolean;
  referral_bonus_enabled: boolean;
  leaderboard_rewards_enabled: boolean;
  leaderboard_top_ranks: number;
  winners_published: boolean;
  winners_published_at: string | null;
  leaderboard_generated_at: string | null;
  draw_executed_at: string | null;
  draw_seed: string | null;
};

export type LuckyPrize = {
  id: string;
  campaign_id: string;
  prize_type: "lucky_draw" | "leaderboard";
  name: string;
  photo_url: string | null;
  value_inr: number;
  quantity: number;
  sort_no: number;
  rank_from: number | null;
  rank_to: number | null;
};

export type LuckyCouponAward = {
  id: string;
  winner_id: string;
  person_key: string;
  coupon_id: string;
  coupon_status: "Issued" | "Used" | "Expired" | "Cancelled";
  notification_status: "Sent" | "Pending";
  expires_at: string;
};

export type LuckyEnrolmentRow = {
  entry_no: string;
  full_name: string | null;
  phone: string | null;
  referrals: number;
  entries: number;
  rank: number;
  enrolled_at: string;
  tickets?: string[];
  offline_entry_id?: string;
};

export const editLuckyOfflineEntry = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { campaignId: string; entryId: string; fullName: string; phone: string }) => d)
  .handler(async ({ data, context }) => {
    await requireSuperAdmin(context.supabase, context.userId);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    await rpc(supabaseAdmin, "staff_lucky_draw_edit_offline_entry", {
      _campaign_id: data.campaignId, _entry_id: data.entryId,
      _full_name: data.fullName, _phone: data.phone, _staff_uid: context.userId,
    });
    return { ok: true };
  });

export const listLuckyCampaigns = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await requireRewardsViewer(context.supabase, context.userId);
    const { data, error } = await context.supabase
      .from("lucky_draw_campaigns")
      .select("*")
      .order("created_at", { ascending: false });
    if (error) throw new Error(error.message);
    return (data ?? []) as LuckyCampaign[];
  });

export const getLuckyCampaignDetail = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { id: string }) => d)
  .handler(async ({ data, context }) => {
    await requireRewardsViewer(context.supabase, context.userId);
    const { data: prizes, error } = await context.supabase
      .from("lucky_draw_prizes")
      .select("*")
      .eq("campaign_id", data.id)
      .order("sort_no");
    if (error) throw new Error(error.message);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const safe = async (fn: string, client: any) => {
      try {
        return { value: await rpc(client, fn, { _campaign_id: data.id }), error: null as string | null };
      } catch (e) {
        console.error(`[lucky-draw] ${fn} failed`, e);
        return { value: null, error: "Could not load this section. Please refresh." as string | null };
      }
    };
    const { data: viewer } = await context.supabase.from("staff_users").select("role").eq("auth_user_id", context.userId).maybeSingle();
    if (viewer?.role === "super_admin") await safe("lucky_draw_coupon_sync", supabaseAdmin);
    const ov = await safe("staff_lucky_draw_overview", context.supabase);
    const ca = await safe("staff_lucky_draw_coupon_status", context.supabase);
    const overview = ov.value ?? { enrolled: 0, total_entries: 0, enrolments: [], winners: [] };
    return {
      prizes: (prizes ?? []) as LuckyPrize[],
      overviewError: ov.error,
      couponError: ca.error,
      couponAwards: (ca.value ?? []) as LuckyCouponAward[],
      overview: overview as {
        enrolled: number;
        total_entries: number;
        offline_entries?: LuckyEnrolmentRow[];
        enrolments: Array<{
          user_id: string;
          entry_no: string;
          full_name: string | null;
          phone: string | null;
          referrals: number;
          real_referrals: number;
          adjustment: number;
          lb_referrals: number;
          lb_rank: number;
          entries: number;
          tickets?: string[];
          rank: number;
          enrolled_at: string;
        }>;
        winners: Array<{
          id: string;
          prize_type: string;
          prize_id: string | null;
          offline: boolean;
          status: "selected" | "notified" | "delivered";
          photo_url: string | null;
          note: string | null;
          rank: number | null;
          entries: number | null;
          referrals: number | null;
          prize_name: string | null;
          prize_value: number | null;
          full_name: string | null;
          phone: string | null;
          entry_no: string | null;
        }>;
      },
    };
  });

export const saveLuckyCampaign = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { id: string | null; payload: Record<string, unknown> }) => d)
  .handler(async ({ data, context }) => {
    await requireSuperAdmin(context.supabase, context.userId);
    return (await rpc(context.supabase, "staff_lucky_draw_save_campaign", {
      _id: data.id,
      _payload: data.payload,
    })) as string;
  });

export const deleteLuckyCampaign = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { id: string }) => d)
  .handler(async ({ data, context }) => {
    await requireSuperAdmin(context.supabase, context.userId);
    await rpc(context.supabase, "staff_lucky_draw_delete_campaign", { _id: data.id });
    return { ok: true };
  });

export const saveLuckyPrize = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { id: string | null; campaignId: string; payload: Record<string, unknown> }) => d)
  .handler(async ({ data, context }) => {
    await requireSuperAdmin(context.supabase, context.userId);
    return (await rpc(context.supabase, "staff_lucky_draw_save_prize", {
      _id: data.id,
      _campaign_id: data.campaignId,
      _payload: data.payload,
    })) as string;
  });

export const deleteLuckyPrize = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { id: string }) => d)
  .handler(async ({ data, context }) => {
    await requireSuperAdmin(context.supabase, context.userId);
    await rpc(context.supabase, "staff_lucky_draw_delete_prize", { _id: data.id });
    return { ok: true };
  });

export const runLuckyDraw = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { id: string }) => d)
  .handler(async ({ data, context }) => {
    await requireSuperAdmin(context.supabase, context.userId);
    return (await rpc(context.supabase, "staff_lucky_draw_run", { _campaign_id: data.id })) as {
      seed: string;
      lucky_winners: number;
      leaderboard_winners: number;
    };
  });

export const resetLuckyDraw = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { id: string; reason: string }) => d)
  .handler(async ({ data, context }) => {
    await requireSuperAdmin(context.supabase, context.userId);
    await rpc(context.supabase, "staff_lucky_draw_reset", { _campaign_id: data.id, _reason: data.reason });
    return { ok: true };
  });

export const publishLuckyWinners = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { id: string; published: boolean }) => d)
  .handler(async ({ data, context }) => {
    await requireSuperAdmin(context.supabase, context.userId);
    await rpc(context.supabase, "staff_lucky_draw_publish", {
      _campaign_id: data.id,
      _published: data.published,
    });
    // Confirm delivery from the sender's response; a queued request is not "Sent".
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    await rpc(supabaseAdmin, "lucky_draw_coupon_sync", { _campaign_id: data.id });
    return { ok: true };
  });

const LUCKY_MEDIA_TYPES: Record<string, string> = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" };

/** Super Admin only: uploads a banner/prize photo to the public lucky-draw-media bucket and returns its public URL. */
export const uploadLuckyMedia = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { kind: "banner" | "prize" | "winner"; contentType: string; base64: string }) => d)
  .handler(async ({ data, context }) => {
    await requireSuperAdmin(context.supabase, context.userId);
    const ext = LUCKY_MEDIA_TYPES[data.contentType];
    if (!ext) throw new Error("Only JPG, PNG or WebP allowed");
    const buf = Buffer.from(data.base64, "base64");
    if (buf.byteLength > 2 * 1024 * 1024) throw new Error("Max 2 MB allowed");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const path = `${data.kind}/${Date.now()}-${crypto.randomUUID().slice(0, 8)}.${ext}`;
    const bucket = supabaseAdmin.storage.from("lucky-draw-media");
    const { error } = await bucket.upload(path, buf, { contentType: data.contentType, upsert: false, cacheControl: "31536000" });
    if (error) throw new Error(`Upload failed: ${error.message}`);
    return { url: bucket.getPublicUrl(path).data.publicUrl };
  });

const callSA = (fn: string) =>
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  async ({ data, context }: { data: Record<string, unknown>; context: any }) => {
    await requireSuperAdmin(context.supabase, context.userId);
    return rpc(context.supabase, fn, data);
  };

/** Leaderboard: create DRAFT winners from current rank (real + manual referrals). */
export const generateLeaderboardWinners = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { _campaign_id: string }) => d)
  .handler(callSA("staff_lucky_draw_generate_leaderboard"));

export const clearDraftWinners = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { _campaign_id: string; _type: "lucky_draw" | "leaderboard" }) => d)
  .handler(callSA("staff_lucky_draw_clear_draft"));

/** Add (winner id null) or change a winner: member (user id) or offline (name + phone). */
export const setLuckyWinner = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(
    (d: { _campaign_id: string; _winner_id: string | null; _prize_id: string | null; _user_id: string | null; _offline_name: string | null; _offline_phone: string | null }) => d,
  )
  .handler(callSA("staff_lucky_draw_set_winner"));

export const updateLuckyWinner = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { _winner_id: string; _status: string; _photo_url: string; _note: string }) => d)
  .handler(callSA("staff_lucky_draw_update_winner"));

export const removeLuckyWinner = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { _winner_id: string }) => d)
  .handler(callSA("staff_lucky_draw_remove_winner"));

/** Leaderboard-only manual referral adjustment; never touches wallet, tickets or referral records. */
export const adjustLeaderboardReferrals = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { _campaign_id: string; _user_id: string; _delta: number; _reason: string }) => {
    if (!Number.isInteger(d._delta) || d._delta === 0) throw new Error("Adjustment must be a non-zero whole number");
    if (!d._reason?.trim()) throw new Error("Reason is required");
    return d;
  })
  .handler(callSA("staff_lucky_draw_adjust_referrals"));

export type LuckyHistoryRow = { id: string; action: string; at: string; by: string; before: Record<string, string | number | boolean | null> | null; after: Record<string, string | number | boolean | null> | null };
export const getLuckyHistory = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { _campaign_id: string }) => d)
  .handler(async ({ data, context }) => {
    await requireRewardsViewer(context.supabase, context.userId);
    return JSON.parse(JSON.stringify(await rpc(context.supabase, "staff_lucky_draw_history", data))) as LuckyHistoryRow[];
  });
