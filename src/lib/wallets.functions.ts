import type { PnlTag } from "./adjustment-pnl";
import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { validateAdjustmentDate } from "@/lib/adjustment-date";

async function requireStaff(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  supabase: any,
  userId: string,
  roles: Array<"super_admin" | "ops_manager" | "area_partner">,
) {
  const { data, error } = await supabase
    .from("staff_users")
    .select("role, status")
    .eq("auth_user_id", userId)
    .maybeSingle();
  if (error) throw new Error(error.message);
  if (!data || data.status !== "active" || !roles.includes(data.role)) {
    throw new Error("Forbidden");
  }
  return data.role as "super_admin" | "ops_manager" | "area_partner";
}

// ---------- Types ----------
export type WalletOwner = {
  id: string;
  owner_type: "expert" | "area_partner";
  name: string;
  phone: string;
  balance: number;
  status?: string;
};

export type LedgerEntry = {
  id: string;
  amount: number;
  type: "credit" | "debit";
  reason: string;
  created_at: string;
  adjustment_date: string | null;
  is_manual_adjustment: boolean;
  entry_kind: string | null;
  pnl_tag: PnlTag | null;
  pnl_expense_category: string | null;
};

export type PayoutBatch = {
  id: string;
  week_start: string;
  week_end: string;
  status: "pending" | "paid" | "discarded";
  total_amount: number;
  created_at: string;
  batch_type: "expert" | "merchant";
  notes?: string | null;
  paid_at?: string | null;
};

export type PayoutItem = {
  id: string;
  batch_id: string;
  owner_type: "expert" | "area_partner" | "merchant";
  owner_id: string;
  owner_name: string;
  owner_phone: string | null;
  amount: number;
  paid: boolean;
  paid_at: string | null;
  gross_amount: number;
  tds_rate: number;
  tds_amount: number;
  net_amount: number;
  tds_status: string;
  pan_last4: string | null;
  paid_on: string | null;
  utr: string | null;
  payment_mode: string | null;
  payment_notes: string | null;
  bonus_amount: number;
  /** Expert travel pay included in gross (shown separately). */
  travel_amount?: number;
  removed: boolean;
  removed_reason: string | null;
};

export type TdsReportRow = {
  owner_type: string;
  owner_id: string;
  owner_name: string;
  pan_last4: string | null;
  gross_total: number;
  tds_total: number;
  net_total: number;
  deposited_total: number;
  items: number;
};


// ---------- Balances / ledger ----------

export const listWalletOwners = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<WalletOwner[]> => {
    await requireStaff(context.supabase, context.userId, ["super_admin", "ops_manager"]);
    const db = context.supabase;

    const { data: experts, error: e1 } = await db.from("experts").select("id, name, phone, wallet_balance, status");
    if (e1) throw new Error(e1.message);

    const rows: WalletOwner[] = [];
    for (const e of experts ?? []) {
      rows.push({
        id: e.id,
        owner_type: "expert",
        name: e.name,
        phone: e.phone,
        balance: Number(e.wallet_balance ?? 0),
        status: e.status,
      });
    }
    rows.sort((a, b) => a.name.localeCompare(b.name));
    return rows;
  });

export const listOwnerLedger = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: { owner_type: "expert" | "area_partner"; owner_id: string }) => {
    if (!input?.owner_id) throw new Error("owner_id required");
    return input;
  })
  .handler(async ({ data, context }): Promise<LedgerEntry[]> => {
    const role = await requireStaff(context.supabase, context.userId, ["super_admin", "ops_manager"]);
    const { data: rows, error } = await context.supabase
      .from("wallet_ledger")
      .select("id, amount, type, reason, created_at, adjustment_date, pnl_tag, pnl_expense_category, entry_kind")
      .eq("owner_type", data.owner_type)
      .eq("owner_id", data.owner_id)
      .order("effective_at", { ascending: false }).order("created_at", { ascending: false })
      .limit(200);
    if (error) throw new Error(error.message);
    const manual = role === "super_admin"
      ? await context.supabase.rpc("staff_manual_adjustment_ids", { _owner_id: data.owner_id })
      : { data: [], error: null };
    if (manual.error) throw new Error(manual.error.message);
    const manualIds = new Set(manual.data ?? []);
    return (rows ?? []).map((r) => ({
      id: r.id,
      amount: Number(r.amount),
      type: r.type as "credit" | "debit",
      reason: r.reason,
      created_at: r.created_at,
      adjustment_date: r.adjustment_date,
      is_manual_adjustment: manualIds.has(r.id) && r.entry_kind !== "travel_fee_debit",
      entry_kind: r.entry_kind,
      pnl_tag: (r.pnl_tag ?? null) as PnlTag | null,
      pnl_expense_category: r.pnl_expense_category ?? null,
    }));
  });

export const walletAdjust = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(
    (input: {
      owner_type: "expert" | "area_partner";
      owner_id: string;
      amount: number;
      type: "credit" | "debit";
      reason: string;
      adjustment_date: string;
      pnl_tag?: PnlTag | null;
      pnl_expense_category?: string | null;
    }) => {
      checkPnlTag(input?.pnl_tag, input?.pnl_expense_category);
      if (!input?.owner_id) throw new Error("owner_id required");
      if (!(input.amount > 0)) throw new Error("Amount must be positive");
      if (!input.reason?.trim()) throw new Error("Reason required");
      validateAdjustmentDate(input.adjustment_date);
      return input;
    },
  )
  .handler(async ({ data, context }) => {
    const { error } = await context.supabase.rpc("staff_wallet_adjust", {
      _owner_type: data.owner_type,
      _owner_id: data.owner_id,
      _amount: data.amount,
      _type: data.type,
      _reason: data.reason.trim(),
      _adjustment_date: data.adjustment_date,
    });
    if (error) throw new Error(error.message);
    if (data.pnl_tag) {
      const { data: id, error: e2 } = await context.supabase.rpc("staff_latest_my_adjustment", { _owner_id: data.owner_id });
      if (e2) throw new Error(e2.message);
      if (!id) throw new Error("Adjustment posted, but report category could not be saved. Edit it to set the category.");
      await tagAdjustment(context.supabase, id, data.pnl_tag, data.pnl_expense_category ?? null);
    }
    return { ok: true };
  });

// ---------- Payouts ----------

const PNL_TAGS = ["bonus", "expense_recovery", "payout_adjustment", "advance"];
function checkPnlTag(tag: string | null | undefined, cat: string | null | undefined) {
  if (tag && !PNL_TAGS.includes(tag)) throw new Error("Invalid report category");
  if (tag === "expense_recovery" && !cat?.trim()) throw new Error("Expense category required");
}
// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function tagAdjustment(db: any, id: string, tag: string | null, cat: string | null) {
  const { error } = await db.rpc("staff_tag_wallet_adjustment", { _ledger_id: id, _tag: tag, _expense_category: tag === "expense_recovery" ? cat : null });
  if (error) throw new Error(error.message);
}

type AdjustmentSnapshot = Pick<LedgerEntry, "amount" | "type" | "reason" | "adjustment_date">;

export const editWalletAdjustment = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: { ledger_id: string; amount: number; type: "credit" | "debit"; reason: string; adjustment_date: string; expected: AdjustmentSnapshot; pnl_tag?: PnlTag | null; pnl_expense_category?: string | null }) => {
    if (!input?.ledger_id) throw new Error("Adjustment required");
    checkPnlTag(input.pnl_tag, input.pnl_expense_category);
    if (!Number.isFinite(input.amount) || input.amount <= 0) throw new Error("Amount must be positive");
    if (input.type !== "credit" && input.type !== "debit") throw new Error("Invalid type");
    if (!input.reason?.trim()) throw new Error("Reason required");
    validateAdjustmentDate(input.adjustment_date);
    return input;
  })
  .handler(async ({ data, context }) => {
    const { error } = await context.supabase.rpc("staff_edit_wallet_adjustment", {
      _ledger_id: data.ledger_id, _amount: data.amount, _type: data.type,
      _reason: data.reason.trim(), _adjustment_date: data.adjustment_date, _expected: data.expected,
    });
    if (error) throw new Error(error.message);
    await tagAdjustment(context.supabase, data.ledger_id, data.pnl_tag ?? null, data.pnl_expense_category ?? null);
    return { ok: true };
  });

export const deleteWalletAdjustment = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: { ledger_id: string; reason: string; expected: AdjustmentSnapshot }) => {
    if (!input?.ledger_id) throw new Error("Adjustment required");
    if (!input.reason?.trim()) throw new Error("Deletion reason required");
    return input;
  })
  .handler(async ({ data, context }) => {
    const { error } = await context.supabase.rpc("staff_delete_wallet_adjustment", {
      _ledger_id: data.ledger_id, _reason: data.reason.trim(), _expected: data.expected,
    });
    if (error) throw new Error(error.message);
    return { ok: true };
  });

export const listPayoutBatches = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator(
    (input: { batch_type?: "expert" | "merchant"; include_discarded?: boolean } | undefined) =>
      input ?? {},
  )
  .handler(async ({ data: input, context }): Promise<PayoutBatch[]> => {
    await requireStaff(context.supabase, context.userId, ["super_admin", "ops_manager"]);
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    let q = (context.supabase as any)
      .from("payout_batches")
      .select("id, week_start, week_end, status, total_amount, created_at, batch_type, notes, paid_at")
      .order("week_start", { ascending: false });
    if (input.batch_type) q = q.eq("batch_type", input.batch_type);
    if (!input.include_discarded) q = q.neq("status", "discarded");
    const { data, error } = await q;
    if (error) throw new Error(error.message);
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    return ((data ?? []) as any[]).map((r) => ({
      id: r.id,
      week_start: r.week_start,
      week_end: r.week_end,
      status: r.status as PayoutBatch["status"],
      total_amount: Number(r.total_amount ?? 0),
      created_at: r.created_at,
      batch_type: (r.batch_type ?? "expert") as "expert" | "merchant",
      notes: r.notes ?? null,
      paid_at: r.paid_at ?? null,
    }));
  });


export const listPayoutItems = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: { batch_id: string }) => {
    if (!input?.batch_id) throw new Error("batch_id required");
    return input;
  })
  .handler(async ({ data, context }): Promise<PayoutItem[]> => {
    await requireStaff(context.supabase, context.userId, ["super_admin", "ops_manager"]);
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const db = context.supabase as any;
    const { data: items, error } = await db
      .from("payout_batch_items")
      .select(
        "id, batch_id, owner_type, owner_id, amount, paid, paid_at, gross_amount, tds_rate, tds_amount, net_amount, tds_status, pan_last4, paid_on, utr, payment_mode, payment_notes, bonus_amount, removed, removed_reason",
      )
      .eq("batch_id", data.batch_id)
      .order("owner_type", { ascending: true });
    if (error) throw new Error(error.message);
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const list = (items ?? []) as any[];

    const ids = (t: string) => list.filter((i) => i.owner_type === t).map((i) => i.owner_id);
    const expertIds = ids("expert");
    const merchantIds = ids("merchant");
    const none = Promise.resolve({ data: [], error: null });

    const [expertsRes, merchantsRes, travelRes] = await Promise.all([
      expertIds.length ? db.from("experts").select("id, name, phone").in("id", expertIds) : none,
      merchantIds.length
        ? db.from("merchants").select("id, store_name, owner_name, phone").in("id", merchantIds)
        : none,
      expertIds.length ? db.rpc("staff_payout_batch_travel", { _batch_id: data.batch_id }) : none,
    ]);
    if (travelRes.error) throw new Error(travelRes.error.message);
    const travelMap = new Map<string, number>();
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    for (const t of (travelRes.data ?? []) as any[]) travelMap.set(t.owner_id, Number(t.travel ?? 0));
    if (expertsRes.error) throw new Error(expertsRes.error.message);
    if (merchantsRes.error) throw new Error(merchantsRes.error.message);

    const nameMap = new Map<string, { name: string; phone: string | null }>();
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    for (const e of expertsRes.data as any[]) nameMap.set(`expert:${e.id}`, { name: e.name, phone: e.phone ?? null });
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    for (const m of merchantsRes.data as any[])
      nameMap.set(`merchant:${m.id}`, { name: m.store_name || m.owner_name || m.phone, phone: m.phone ?? null });

    return list.map((r) => {
      const who = nameMap.get(`${r.owner_type}:${r.owner_id}`);
      return {
        id: r.id,
        batch_id: r.batch_id,
        owner_type: r.owner_type as "expert" | "area_partner" | "merchant",
        owner_id: r.owner_id,
        owner_name: who?.name ?? "Unknown",
        owner_phone: who?.phone ?? null,
        amount: Number(r.amount ?? 0),
        paid: r.paid,
        paid_at: r.paid_at,
        gross_amount: Number(r.gross_amount ?? r.amount ?? 0),
        tds_rate: Number(r.tds_rate ?? 0),
        tds_amount: Number(r.tds_amount ?? 0),
        net_amount: Number(r.net_amount ?? r.amount ?? 0),
        tds_status: (r.tds_status ?? "none") as string,
        pan_last4: r.pan_last4 ?? null,
        paid_on: r.paid_on ?? null,
        utr: r.utr ?? null,
        payment_mode: r.payment_mode ?? null,
        payment_notes: r.payment_notes ?? null,
        bonus_amount: Number(r.bonus_amount ?? 0),
        travel_amount: r.owner_type === "expert" ? travelMap.get(r.owner_id) ?? 0 : 0,
        removed: !!r.removed,
        removed_reason: r.removed_reason ?? null,
      };
    });
  });

export const generatePayoutBatch = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(
    (input: { batch_type: "expert" | "merchant"; from: string; to: string; notes?: string }) => {
      const re = /^\d{4}-\d{2}-\d{2}$/;
      if (!input || !re.test(input.from) || !re.test(input.to)) throw new Error("Choose valid dates");
      if (input.batch_type !== "expert" && input.batch_type !== "merchant") throw new Error("Invalid type");
      return input;
    },
  )
  .handler(async ({ data, context }) => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const { data: id, error } = await (context.supabase as any).rpc("staff_generate_payout_batch_range", {
      _batch_type: data.batch_type,
      _from: data.from,
      _to: data.to,
      _notes: data.notes ?? null,
    });
    if (error) throw new Error(error.message);
    return { batchId: id as string };
  });

/** @deprecated kept for compatibility; use generatePayoutBatch with batch_type. */
export const generateMerchantPayoutBatch = generatePayoutBatch;

export const markPayoutItemPaid = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(
    (input: {
      item_id: string;
      paid: boolean;
      paid_on?: string | null;
      utr?: string | null;
      mode?: string | null;
      notes?: string | null;
    }) => {
      if (!input?.item_id) throw new Error("item_id required");
      if (input.paid && !input.paid_on) throw new Error("Payment date is required");
      return input;
    },
  )
  .handler(async ({ data, context }) => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const { error } = await (context.supabase as any).rpc("staff_record_payout_payment", {
      _item_id: data.item_id,
      _paid: data.paid,
      _paid_on: data.paid_on ?? null,
      _utr: data.utr ?? null,
      _mode: data.mode ?? null,
      _notes: data.notes ?? null,
    });
    if (error) throw new Error(error.message);
    return { ok: true };
  });

export const setPayoutItemRemoved = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: { item_id: string; removed: boolean; reason?: string }) => {
    if (!input?.item_id) throw new Error("item_id required");
    if (input.removed && !input.reason?.trim()) throw new Error("Reason required");
    return input;
  })
  .handler(async ({ data, context }) => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const { error } = await (context.supabase as any).rpc("staff_set_payout_item_removed", {
      _item_id: data.item_id,
      _removed: data.removed,
      _reason: data.reason?.trim() ?? null,
    });
    if (error) throw new Error(error.message);
    return { ok: true };
  });

export const editPayoutItem = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: { item_id: string; gross: number; bonus: number; reason: string }) => {
    if (!input?.item_id) throw new Error("item_id required");
    if (!(input.gross > 0)) throw new Error("Amount must be more than 0");
    if (!(input.bonus >= 0) || input.bonus > input.gross) throw new Error("Bonus must be between 0 and the amount");
    if (!input.reason?.trim()) throw new Error("Reason required");
    return input;
  })
  .handler(async ({ data, context }) => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const { error } = await (context.supabase as any).rpc("staff_edit_payout_item", {
      _item_id: data.item_id,
      _gross: data.gross,
      _bonus: data.bonus,
      _reason: data.reason.trim(),
    });
    if (error) throw new Error(error.message);
    return { ok: true };
  });

export const markPayoutBatchPaid = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: { batch_id: string }) => {
    if (!input?.batch_id) throw new Error("batch_id required");
    return input;
  })
  .handler(async ({ data, context }) => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const { error } = await (context.supabase as any).rpc("staff_confirm_payout_batch", {
      _batch_id: data.batch_id,
    });
    if (error) throw new Error(error.message);
    return { ok: true };
  });

export const discardPayoutBatch = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: { batch_id: string; reason: string }) => {
    if (!input?.batch_id) throw new Error("batch_id required");
    if (!input.reason?.trim()) throw new Error("Reason required");
    return input;
  })
  .handler(async ({ data, context }) => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const { error } = await (context.supabase as any).rpc("staff_discard_payout_batch", {
      _batch_id: data.batch_id,
      _reason: data.reason.trim(),
    });
    if (error) throw new Error(error.message);
    return { ok: true };
  });

export const getTdsReport = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: { fy_start_year: number }) => {
    if (!input?.fy_start_year) throw new Error("fy_start_year required");
    return input;
  })
  .handler(async ({ data, context }): Promise<TdsReportRow[]> => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const { data: rows, error } = await (context.supabase as any).rpc("staff_tds_report", {
      _fy_start_year: data.fy_start_year,
    });
    if (error) throw new Error(error.message);
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    return ((rows ?? []) as any[]).map((r) => ({
      owner_type: r.owner_type,
      owner_id: r.owner_id,
      owner_name: r.owner_name,
      pan_last4: r.pan_last4 ?? null,
      gross_total: Number(r.gross_total ?? 0),
      tds_total: Number(r.tds_total ?? 0),
      net_total: Number(r.net_total ?? 0),
      deposited_total: Number(r.deposited_total ?? 0),
      items: Number(r.items ?? 0),
    }));
  });

export const markTdsDeposited = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: { owner_type: string; owner_id: string; fy_start_year: number }) => {
    if (!input?.owner_id) throw new Error("owner_id required");
    return input;
  })
  .handler(async ({ data, context }): Promise<{ items: number }> => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const { data: n, error } = await (context.supabase as any).rpc("staff_mark_tds_deposited", {
      _owner_type: data.owner_type,
      _owner_id: data.owner_id,
      _fy_start_year: data.fy_start_year,
    });
    if (error) throw new Error(error.message);
    return { items: Number(n ?? 0) };
  });

// ---------- TDS settings (single toggle + single rate) ----------

export type TdsSettings = { enabled: boolean; rate: number };

export const getTdsSettings = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<TdsSettings> => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const { data, error } = await (context.supabase as any)
      .from("ops_settings")
      .select("key, value")
      .in("key", ["tds_master_enabled", "tds_default_rate"]);
    if (error) throw new Error(error.message);
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const map = new Map(((data ?? []) as any[]).map((r) => [r.key, String(r.value ?? "")]));
    return {
      enabled: map.get("tds_master_enabled") === "1",
      rate: Number(map.get("tds_default_rate") ?? 2) || 0,
    };
  });

export const saveTdsSettings = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: { enabled?: boolean; rate?: number }) => {
    if (input?.rate !== undefined) {
      if (!Number.isFinite(input.rate) || input.rate < 0 || input.rate > 100)
        throw new Error("TDS rate must be between 0 and 100");
    }
    return input;
  })
  .handler(async ({ data, context }) => {
    if (data.enabled !== undefined) {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const { error } = await (context.supabase as any).rpc("staff_set_ops_setting", {
        _key: "tds_master_enabled",
        _value: data.enabled ? "1" : "0",
      });
      if (error) throw new Error(error.message);
    }
    if (data.rate !== undefined) {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const { error } = await (context.supabase as any).rpc("staff_set_ops_setting", {
        _key: "tds_default_rate",
        _value: String(data.rate),
      });
      if (error) throw new Error(error.message);
    }
    return { ok: true };
  });
