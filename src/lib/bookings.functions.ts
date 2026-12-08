import { ccCategoryService } from "@/lib/cc-visibility";
import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { loadStaffScope } from "@/lib/zone-scope";


export type BookingStatus =
  | "confirmed"
  | "accepted"
  | "expert_assigned"
  | "on_the_way"
  | "arrived"
  | "in_progress"
  | "completed"
  | "cancelled"
  | "rejected";

export const BOOKING_STATUSES: BookingStatus[] = [
  "confirmed",
  "accepted",
  "expert_assigned",
  "on_the_way",
  "arrived",
  "in_progress",
  "completed",
  "cancelled",
  "rejected",
];


export type PaymentStatus = "paid" | "refunded" | "unpaid";

export type BookingExtension = {
  id: string;
  extraMinutes: number;
  price: number;
  approvalStatus: string;
  createdAt: string;
};

export type BookingRow = {
  id: string;
  bookingNumber: string | null;
  customerName: string;
  serviceLabel: string | null;
  scheduledDate: string | null;
  scheduledTimeSlot: string | null;
  zoneId: string | null;
  zoneName: string | null;
  cityId?: string | null;
  assignedExpertId: string | null;
  assignedExpertName: string | null;
  status: BookingStatus;
  paid: boolean;
  paymentStatus: PaymentStatus;
  extensionMinutes: number;
  extensionAmount: number;
  extensionPending: boolean;
  createdAt: string;
  deletedAt: string | null;
  startedAt: string | null;
  serviceEndAt: string | null;
  serviceDurationMinutes: number | null;
  rating: number | null;
  reviewText: string | null;
};


export type ListBookingsInput = {
  status?: string | null;
  statuses?: string[] | null;
  zoneId?: string | null;
  from?: string | null; // ISO date (yyyy-mm-dd)
  to?: string | null;
  page?: number;
  pageSize?: number;
  includeDeleted?: boolean;
  search?: string | null; // customer / expert name or phone
  visibleGroups?: string[];
  cleanKind?: "maid" | "wash" | "solar" | null;
  rating?: string | null; // "low" (1–3★) or "1".."5"
};

export type ListBookingsResult = {
  rows: BookingRow[];
  total: number;
  page: number;
  pageSize: number;
};


const sel = (s: string): string => s;

export const listBookings = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: ListBookingsInput | undefined) => input ?? {})
  .handler(async ({ data, context }): Promise<ListBookingsResult> => {
    const { data: staff, error: staffErr } = await context.supabase
      .from("staff_users")
      .select("role, status, zone_id")
      .eq("auth_user_id", context.userId)
      .maybeSingle();
    if (staffErr) throw new Error(staffErr.message);
    if (!staff || staff.status !== "active") throw new Error("Forbidden");

    const page = Math.max(1, Math.floor(data.page ?? 1));
    const pageSize = Math.max(1, Math.min(100, Math.floor(data.pageSize ?? 25)));
    const fromIdx = (page - 1) * pageSize;
    const toIdx = fromIdx + pageSize - 1;

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    let q: any = context.supabase
      .from("bookings")
      .select(
        sel(
          "id, booking_number, city_id, service_label, scheduled_date, scheduled_time_slot, status, razorpay_payment_id, refund_status, created_at, zone_id, assigned_expert_id, user_id, deleted_at, started_at, service_end_at, service_duration_minutes, rating, review_text",
        ),
        { count: "exact" },
      ).eq("is_training", false)
      .order("created_at", { ascending: false })
      .range(fromIdx, toIdx);

    if (!(data.includeDeleted && staff.role === "super_admin")) {
      q = q.is("deleted_at", null);
    }




    if (staff.role === "area_partner") {
      const scope = await loadStaffScope(context.supabase, context.userId);
      if (!scope.zoneIds.length) {
        return { rows: [], total: 0, page, pageSize };
      }
      q = q.in("zone_id", scope.zoneIds);
    } else if (data.zoneId) {
      q = q.eq("zone_id", data.zoneId);
    }


    if (data.status && BOOKING_STATUSES.includes(data.status as BookingStatus)) {
      q = q.eq("status", data.status);
    }
    if (data.statuses && Array.isArray(data.statuses) && data.statuses.length) {
      const valid = data.statuses.filter((s) =>
        BOOKING_STATUSES.includes(s as BookingStatus),
      );
      if (valid.length) q = q.in("status", valid);
    }
    if (data.from) q = q.gte("created_at", `${data.from}T00:00:00Z`);
    if (data.to) q = q.lte("created_at", `${data.to}T23:59:59Z`);
    if (data.rating === "low") q = q.lt("rating", 4).not("rating", "is", null);
    else if (data.rating && /^[1-5]$/.test(data.rating)) q = q.eq("rating", Number(data.rating));

    // Clean sub-section filter: Car & Bike Wash = the "Auto Care" category.
    if (data.cleanKind) {
      const { data: washCats } = await context.supabase
        .from("service_categories")
        .select("id, slug")
        .or("name.ilike.%auto care%,slug.like.solar-cleaning%");
      const cats = (washCats ?? []) as { id: string; slug: string }[];
      const ids = cats.filter((c) => data.cleanKind === "maid" || (data.cleanKind === "solar" ? c.slug.startsWith("solar-cleaning") : !c.slug.startsWith("solar-cleaning"))).map((c) => c.id);
      if (data.cleanKind === "wash" || data.cleanKind === "solar") {
        if (!ids.length) return { rows: [], total: 0, page, pageSize };
        q = q.in("service_category_id", ids);
      } else if (ids.length) {
        q = q.or(`service_category_id.is.null,service_category_id.not.in.(${ids.join(",")})`);
      }
    }

    // Presentation-only exclusions happen before pagination, never in finance/report readers.
    if (data.visibleGroups) {
      if (!data.visibleGroups.length) return { rows: [], total: 0, page, pageSize };
      const { data: categories, error: categoryError } = await context.supabase.from("service_categories").select("id,slug");
      if (categoryError) throw new Error(categoryError.message);
      const excluded = (categories ?? []).filter(c => !data.visibleGroups!.includes(ccCategoryService(c.slug))).map(c => c.id);
      if (excluded.length) q = data.visibleGroups.includes("clean") ? q.or(`service_category_id.is.null,service_category_id.not.in.(${excluded.join(",")})`) : q.not("service_category_id", "in", `(${excluded.join(",")})`);
      else if (!data.visibleGroups.includes("clean")) q = q.not("service_category_id", "is", null);
    }
    // Search by customer or expert name / phone: resolve matching ids first,
    // then filter bookings on user_id / assigned_expert_id.
    const search = (data.search ?? "").trim();
    const bnum = /^(ch|ca)-?\d+$/i.test(search) ? search.toUpperCase().replace(/^(CH|CA)-?/, "$1-") : null;
    const hex = search.replace(/-/g, "").toLowerCase();
    // All-digit input (e.g. "+91 98765…") is a phone search, not an ID prefix.
    const looksLikePhone = /^\+?[\d\s]+$/.test(search.trim());
    const idPrefix = /^[0-9a-f]{6,32}$/.test(hex) && !bnum && !looksLikePhone ? hex : null;
    if (bnum) {
      q = q.ilike("booking_number", `${bnum}%`);
    } else if (idPrefix) {
      const fmt = (h: string) => `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20, 32)}`;
      q = q.gte("id", fmt(idPrefix.padEnd(32, "0"))).lte("id", fmt(idPrefix.padEnd(32, "f")));
    } else if (search) {
      const like = `%${search.replace(/[%_,()]/g, " ")}%`;
      const [matchUsers, matchExperts] = await Promise.all([
        context.supabase
          .from("users")
          .select("id")
          .or(`full_name.ilike.${like},phone.ilike.${like}`)
          .limit(500),
        context.supabase
          .from("experts")
          .select("id")
          .or(`name.ilike.${like},phone.ilike.${like}`)
          .limit(500),
      ]);
      const uIds = ((matchUsers.data ?? []) as { id: string }[]).map((r) => r.id);
      const eIds = ((matchExperts.data ?? []) as { id: string }[]).map(
        (r) => r.id,
      );
      if (!uIds.length && !eIds.length) {
        return { rows: [], total: 0, page, pageSize };
      }
      const parts: string[] = [];
      if (uIds.length) parts.push(`user_id.in.(${uIds.join(",")})`);
      if (eIds.length) parts.push(`assigned_expert_id.in.(${eIds.join(",")})`);
      q = q.or(parts.join(","));
    }

    const { data: rows, error, count } = await q;
    if (error) throw new Error(error.message);

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const raw = (rows ?? []) as any[];
    const userIds = Array.from(new Set(raw.map((r) => r.user_id).filter(Boolean)));
    const zoneIds = Array.from(new Set(raw.map((r) => r.zone_id).filter(Boolean)));
    const expertIds = Array.from(
      new Set(raw.map((r) => r.assigned_expert_id).filter(Boolean)),
    );

    const [usersRes, zonesRes, expertsRes] = await Promise.all([
      userIds.length
        ? (context.supabase.rpc as any)("staff_customer_brief", { _ids: userIds })
        : Promise.resolve({ data: [] as { id: string; full_name: string | null }[] }),
      zoneIds.length
        ? context.supabase.from("zones").select("id, name").in("id", zoneIds)
        : Promise.resolve({ data: [] as { id: string; name: string }[] }),
      expertIds.length
        ? context.supabase.from("experts").select("id, name").in("id", expertIds)
        : Promise.resolve({ data: [] as { id: string; name: string }[] }),
    ]);

    const userMap = new Map(
      ((usersRes.data ?? []) as { id: string; full_name: string | null }[]).map(
        (u) => [u.id, u.full_name ?? "—"],
      ),
    );
    const zoneMap = new Map(
      ((zonesRes.data ?? []) as { id: string; name: string }[]).map((z) => [
        z.id,
        z.name,
      ]),
    );
    const expertMap = new Map(
      ((expertsRes.data ?? []) as { id: string; name: string }[]).map((e) => [
        e.id,
        e.name,
      ]),
    );

    const bookingIds = raw.map((r) => r.id);
    const extByBooking = new Map<
      string,
      { minutes: number; amount: number; pending: boolean }
    >();
    if (bookingIds.length) {
      const { data: exts } = await context.supabase
        .from("booking_extensions")
        .select("booking_id, extra_minutes, price, approval_status")
        .in("booking_id", bookingIds);
      for (const e of (exts ?? []) as Array<{
        booking_id: string;
        extra_minutes: number | null;
        price: number | null;
        approval_status: string | null;
      }>) {
        const cur = extByBooking.get(e.booking_id) ?? {
          minutes: 0,
          amount: 0,
          pending: false,
        };
        if (e.approval_status === "approved" || e.approval_status === "accepted") {
          cur.minutes += Number(e.extra_minutes ?? 0);
          cur.amount += Number(e.price ?? 0);
        } else if (e.approval_status === "pending") {
          cur.pending = true;
        }
        extByBooking.set(e.booking_id, cur);
      }
    }

    const out: BookingRow[] = raw.map((r) => {
      const ext = extByBooking.get(r.id);
      const paymentStatus: PaymentStatus = r.refund_status
        ? "refunded"
        : r.razorpay_payment_id
          ? "paid"
          : "unpaid";
      return {
        id: r.id,
        bookingNumber: (r as { booking_number?: string | null }).booking_number ?? null,
        customerName: userMap.get(r.user_id) ?? "—",
        serviceLabel: r.service_label ?? null,
        scheduledDate: r.scheduled_date ?? null,
        scheduledTimeSlot: r.scheduled_time_slot ?? null,
        zoneId: r.zone_id ?? null,
        zoneName: r.zone_id ? zoneMap.get(r.zone_id) ?? null : null,
        cityId: r.city_id ?? null,
        assignedExpertId: r.assigned_expert_id ?? null,
        assignedExpertName: r.assigned_expert_id
          ? expertMap.get(r.assigned_expert_id) ?? null
          : null,
        status: r.status as BookingStatus,
        paid: !!r.razorpay_payment_id,
        paymentStatus,
        extensionMinutes: ext?.minutes ?? 0,
        extensionAmount: ext?.amount ?? 0,
        extensionPending: ext?.pending ?? false,
        createdAt: r.created_at,
        deletedAt: r.deleted_at ?? null,
        startedAt: r.started_at ?? null,
        serviceEndAt: r.service_end_at ?? null,
        serviceDurationMinutes: r.service_duration_minutes ?? null,
        rating: r.rating != null ? Number(r.rating) : null,
        reviewText: r.review_text ?? null,
      };
    });


    return { rows: out, total: count ?? out.length, page, pageSize };
  });

export type ZoneOption = { id: string; name: string };

export const listZoneOptions = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<ZoneOption[]> => {
    const { data: staff } = await context.supabase
      .from("staff_users")
      .select("role, status, zone_id")
      .eq("auth_user_id", context.userId)
      .maybeSingle();
    if (!staff || staff.status !== "active") throw new Error("Forbidden");

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    let q: any = context.supabase
      .from("zones")
      .select("id, name")
      .eq("status", "active")
      .is("deleted_at", null)
      .order("name");
    if (staff.role === "area_partner") {
      if (!staff.zone_id) return [];
      q = q.eq("id", staff.zone_id);
    }
    const { data, error } = await q;
    if (error) throw new Error(error.message);
    return ((data ?? []) as ZoneOption[]);
  });

export type BookingDetails = {
  id: string;
  bookingNumber: string | null;
  status: BookingStatus;
  serviceLabel: string | null;
  serviceDurationMinutes: number | null;
  startedAt: string | null;
  serviceEndAt: string | null;
  scheduledDate: string | null;
  scheduledTimeSlot: string | null;
  slotType: string | null;
  price: number | null;
  paid: boolean;
  paymentStatus: PaymentStatus;
  refundStatus: string | null;
  refundAmount: number | null;
  refundId: string | null;
  extensions: BookingExtension[];
  extensionMinutes: number;
  extensionAmount: number;
  razorpayPaymentId: string | null;
  razorpayOrderId: string | null;

  createdAt: string;
  updatedAt: string | null;
  rating: number | null;
  staffNote: string | null;
  customerNote: string | null;
  refundDestination: string | null;
  refundWalletAmount: number | null;
  cancellationFee: number | null;
  reviewText: string | null;
  customer: { id: string | null; name: string | null; phone: string | null };
  address: {
    label: string | null;
    fullAddress: string | null;
    area: string | null;
    city: string | null;
    pincode: string | null;
    lat: number | null;
    lng: number | null;
  } | null;
  zone: { id: string | null; name: string | null };
  expert: { id: string | null; name: string | null; phone: string | null };
  cancellationReason: string | null;
  addressId: string | null;
  deletedAt: string | null;
  deletedBy: string | null;
  deleteReason: string | null;
  /** Customer's bookings up to and including this one, and avg rating they gave. */
  gstAmount: number;
  travelFee: number;
  tips: Array<{ amount: number; paymentId: string | null; at: string }>;
  tipAmount: number;
  travelFeeGst: number;
  travelExpertSharePct: number | null;
  gstPercent: number | null;
  totalAmount: number | null;
  couponCode: string | null;
  discountAmount: number;
  customerStats: { bookingCount: number; avgRatingGiven: number | null };
  /** Staff time adjustments that change the job length now (not the "charge customer" ones, which wait for payment). */
  adjustMinutes: number;
  adjustments: Array<{ id: string; deltaMinutes: number; reason: string; note: string | null; moneyMode: string; customerAmount: number; expertPayDelta: number; refundStatus: string | null; createdAt: string }>;
  history: Array<{ at: string; what: string; who: string | null }>;
};

const AUDIT_LABEL: Record<string, string> = {
  booking_time_adjusted: "Time adjusted",
};
function auditWhat(action: string, after: Record<string, unknown> | null, before: Record<string, unknown> | null): string {
  if (action === "booking_time_adjusted" && after) {
    const d = Number(after.delta_minutes ?? 0);
    const mode = String(after.money_mode ?? "").replace("_", " ");
    return `Time ${d > 0 ? "+" : ""}${d} min · ${after.reason ?? ""} · ${mode}`;
  }
  const st = (after?.status ?? after?.new_status) as string | undefined;
  const prev = (before?.status) as string | undefined;
  const base = AUDIT_LABEL[action] ?? action.replace(/^staff_|^booking_/, "").replace(/_/g, " ");
  const label = base.charAt(0).toUpperCase() + base.slice(1);
  return st ? `${label}${prev ? ` · ${prev} → ${st}` : ` · ${st}`}` : label;
}

async function loadBookingDetails(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  supabase: any,
  bookingId: string,
  role: string,
  staffZoneIds: string[],
): Promise<BookingDetails> {
  const { data: b, error } = await supabase
    .from("bookings")
    .select(
      "id, booking_number, user_id, address_id, service_label, service_duration_minutes, slot_type, scheduled_date, scheduled_time_slot, status, price, razorpay_order_id, razorpay_payment_id, refund_status, refund_amount, refund_id, created_at, updated_at, rating, review_text, staff_note, customer_note, refund_destination, refund_wallet_amount, cancellation_fee, assigned_expert_id, zone_id, cancellation_reason, deleted_at, deleted_by, delete_reason, started_at, service_end_at, gst_amount, gst_percent, total_amount, coupon_code, discount_amount, travel_fee, travel_fee_gst, travel_expert_share_pct",
    )
    .eq("id", bookingId)
    .maybeSingle();
  if (error) throw new Error(error.message);
  if (!b) throw new Error("Booking not found");
  if (role === "area_partner" && (!b.zone_id || !staffZoneIds.includes(b.zone_id))) {
    throw new Error("Forbidden");
  }

  const [userRes, addrRes, zoneRes, expertRes] = await Promise.all([
    b.user_id
      ? supabase.rpc("staff_customer_brief", { _ids: [b.user_id] }).then((r: { data: unknown[] | null; error: unknown }) => ({ data: (r.data ?? [])[0] ?? null, error: r.error }))
      : Promise.resolve({ data: null }),
    b.address_id
      ? supabase
          .from("addresses")
          .select("label, full_address, area, city, pincode, latitude, longitude")
          .eq("id", b.address_id)
          .maybeSingle()
      : Promise.resolve({ data: null }),
    b.zone_id
      ? supabase.from("zones").select("id, name").eq("id", b.zone_id).maybeSingle()
      : Promise.resolve({ data: null }),
    b.assigned_expert_id
      ? supabase
          .from("experts")
          .select("id, name, phone")
          .eq("id", b.assigned_expert_id)
          .maybeSingle()
      : Promise.resolve({ data: null }),
  ]);

  const { data: extRows } = await supabase
    .from("booking_extensions")
    .select("id, extra_minutes, price, approval_status, created_at")
    .eq("booking_id", bookingId)
    .order("created_at", { ascending: true });
  const extensions: BookingExtension[] = (
    (extRows ?? []) as Array<{
      id: string;
      extra_minutes: number | null;
      price: number | null;
      approval_status: string | null;
      created_at: string;
    }>
  ).map((e) => ({
    id: e.id,
    extraMinutes: Number(e.extra_minutes ?? 0),
    price: Number(e.price ?? 0),
    approvalStatus: e.approval_status ?? "pending",
    createdAt: e.created_at,
  }));
  const approved = extensions.filter((e) => e.approvalStatus === "approved" || e.approvalStatus === "accepted");

  const [statsRes, adjRes, auditRes] = await Promise.all([
    b.user_id
      ? supabase.from("bookings").select("id, rating, created_at").eq("user_id", b.user_id).is("deleted_at", null).limit(1000)
      : Promise.resolve({ data: [] }),
    supabase.from("booking_time_adjustments")
      .select("id, delta_minutes, reason, note, money_mode, customer_amount, expert_pay_delta, refund_status, created_at, created_by")
      .eq("booking_id", bookingId).order("created_at"),
    supabase.from("audit_logs").select("action, actor_id, before_state, after_state, created_at")
      .eq("target_table", "bookings").eq("target_id", bookingId).order("created_at").limit(200),
  ]);
  const custRows = ((statsRes.data ?? []) as Array<{ id: string; rating: number | null; created_at: string }>);
  const ratings = custRows.map((r) => r.rating).filter((r): r is number => typeof r === "number");
  const customerStats = {
    bookingCount: custRows.filter((r) => r.created_at <= b.created_at).length,
    avgRatingGiven: ratings.length ? ratings.reduce((x, y) => x + Number(y), 0) / ratings.length : null,
  };
  const adjustments = ((adjRes.data ?? []) as Array<Record<string, unknown>>).map((a) => ({
    id: String(a.id), deltaMinutes: Number(a.delta_minutes ?? 0), reason: String(a.reason ?? ""),
    note: (a.note as string | null) ?? null, moneyMode: String(a.money_mode ?? ""),
    customerAmount: Number(a.customer_amount ?? 0), expertPayDelta: Number(a.expert_pay_delta ?? 0),
    refundStatus: (a.refund_status as string | null) ?? null, createdAt: String(a.created_at),
  }));
  const auditRows = ((auditRes.data ?? []) as Array<{ action: string; actor_id: string | null; before_state: Record<string, unknown> | null; after_state: Record<string, unknown> | null; created_at: string }>);
  const actorIds = Array.from(new Set(auditRows.map((r) => r.actor_id).filter((x): x is string => !!x)));
  const actorMap = new Map<string, string>();
  if (actorIds.length) {
    const { data: st } = await supabase.from("staff_users").select("*").in("auth_user_id", actorIds);
    for (const r of (st ?? []) as Array<Record<string, unknown>>) {
      actorMap.set(String(r.auth_user_id), String(r.name ?? r.full_name ?? r.email ?? r.role ?? "Staff"));
    }
  }
  const history: BookingDetails["history"] = [
    { at: b.created_at, what: "Booking placed", who: userRes.data?.full_name ?? "Customer" },
    ...(b.started_at ? [{ at: b.started_at as string, what: "Job started", who: expertRes.data?.name ?? null }] : []),
    ...(b.service_end_at && b.status === "completed" ? [{ at: b.service_end_at as string, what: "Job completed", who: expertRes.data?.name ?? null }] : []),
    ...extensions.map((e) => ({ at: e.createdAt, what: `Extra time +${e.extraMinutes} min (₹${e.price}) · ${e.approvalStatus}`, who: null })),
    ...auditRows.map((r) => ({ at: r.created_at, what: auditWhat(r.action, r.after_state, r.before_state), who: r.actor_id ? actorMap.get(r.actor_id) ?? "Staff" : null })),
    ...(b.status === "cancelled" ? [{ at: (b.updated_at ?? b.created_at) as string, what: `Cancelled${b.cancellation_reason ? ` · ${String(b.cancellation_reason).replace(/_/g, " ")}` : ""}`, who: null }] : []),
    ...(b.refund_status ? [{ at: (b.updated_at ?? b.created_at) as string, what: `Refund ${b.refund_status}${b.refund_amount != null ? ` · ₹${b.refund_amount}` : ""}`, who: null }] : []),
  ];

  const { data: tipRows } = await supabase
    .from("booking_tips")
    .select("amount, razorpay_payment_id, created_at, status")
    .eq("booking_id", b.id)
    .eq("status", "paid");
  const tips = ((tipRows ?? []) as Array<{ amount: number | null; razorpay_payment_id: string | null; created_at: string }>).map((t) => ({
    amount: Number(t.amount ?? 0), paymentId: t.razorpay_payment_id ?? null, at: t.created_at,
  }));
  for (const t of tips) history.push({ at: t.at, what: `Customer tip ₹${t.amount} · 100% credited to expert wallet`, who: null });
  history.sort((x, y) => String(x.at).localeCompare(String(y.at)));

  const bx = b as Record<string, unknown>;
  return {
    tips,
    tipAmount: tips.reduce((x, t) => x + t.amount, 0),
    gstAmount: Number(bx.gst_amount ?? 0),
    travelFee: Number(bx.travel_fee ?? 0),
    travelFeeGst: Number(bx.travel_fee_gst ?? 0),
    travelExpertSharePct: bx.travel_expert_share_pct != null ? Number(bx.travel_expert_share_pct) : null,
    gstPercent: bx.gst_percent != null ? Number(bx.gst_percent) : null,
    totalAmount: bx.total_amount != null ? Number(bx.total_amount) : null,
    couponCode: (bx.coupon_code as string | null) ?? null,
    discountAmount: Number(bx.discount_amount ?? 0),
    customerStats,
    adjustments,
    adjustMinutes: adjustments.filter((a) => a.moneyMode !== "charge").reduce((x, a) => x + a.deltaMinutes, 0),
    history,
    id: b.id,
    bookingNumber: (b as { booking_number?: string | null }).booking_number ?? null,
    status: b.status as BookingStatus,
    serviceLabel: b.service_label ?? null,
    serviceDurationMinutes: b.service_duration_minutes ?? null,
    startedAt: b.started_at ?? null,
    serviceEndAt: b.service_end_at ?? null,
    scheduledDate: b.scheduled_date ?? null,
    scheduledTimeSlot: b.scheduled_time_slot ?? null,
    slotType: b.slot_type ?? null,
    price: b.price != null ? Number(b.price) : null,
    paid: !!b.razorpay_payment_id,
    paymentStatus:
      b.refund_status && b.refund_status !== "failed"
        ? "refunded"
        : b.razorpay_payment_id
          ? "paid"
          : "unpaid",
    refundStatus: b.refund_status ?? null,
    refundAmount: b.refund_amount != null ? Number(b.refund_amount) : null,
    refundId: b.refund_id ?? null,
    extensions,
    extensionMinutes: approved.reduce((s, e) => s + e.extraMinutes, 0),
    extensionAmount: approved.reduce((s, e) => s + e.price, 0),
    razorpayPaymentId: b.razorpay_payment_id ?? null,
    razorpayOrderId: b.razorpay_order_id ?? null,

    createdAt: b.created_at,
    updatedAt: b.updated_at ?? null,
    rating: b.rating ?? null,
    reviewText: b.review_text ?? null,
    staffNote: (b as { staff_note?: string | null }).staff_note ?? null,
    customerNote: (b as { customer_note?: string | null }).customer_note ?? null,
    refundDestination: (b as { refund_destination?: string | null }).refund_destination ?? null,
    refundWalletAmount: (b as { refund_wallet_amount?: number | null }).refund_wallet_amount ?? null,
    cancellationFee: (b as { cancellation_fee?: number | null }).cancellation_fee ?? null,
    customer: {
      id: userRes.data?.id ?? null,
      name: userRes.data?.full_name ?? null,
      phone: role === "area_partner" ? maskPhone(userRes.data?.phone ?? null) : userRes.data?.phone ?? null,
    },
    address: addrRes.data
      ? {
          label: addrRes.data.label ?? null,
          fullAddress: addrRes.data.full_address ?? null,
          area: addrRes.data.area ?? null,
          city: addrRes.data.city ?? null,
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          pincode: (addrRes.data as any).pincode ?? null,
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          lat: (addrRes.data as any).latitude != null ? Number((addrRes.data as any).latitude) : null,
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          lng: (addrRes.data as any).longitude != null ? Number((addrRes.data as any).longitude) : null,
        }
      : null,
    zone: { id: zoneRes.data?.id ?? null, name: zoneRes.data?.name ?? null },
    expert: {
      id: expertRes.data?.id ?? null,
      name: expertRes.data?.name ?? null,
      phone: expertRes.data?.phone ?? null,
    },
    cancellationReason: b.cancellation_reason ?? null,
    addressId: b.address_id ?? null,
    deletedAt: b.deleted_at ?? null,
    deletedBy: b.deleted_by ?? null,
    deleteReason: b.delete_reason ?? null,
  };
}

export const getBookingDetails = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: { bookingId: string }) => {
    if (!input?.bookingId) throw new Error("bookingId required");
    return input;
  })
  .handler(async ({ data, context }): Promise<BookingDetails> => {
    const { data: staff } = await context.supabase
      .from("staff_users")
      .select("role, status, zone_id")
      .eq("auth_user_id", context.userId)
      .maybeSingle();
    if (!staff || staff.status !== "active") throw new Error("Forbidden");
    const scope = await loadStaffScope(context.supabase, context.userId);
    return loadBookingDetails(context.supabase, data.bookingId, staff.role, scope.zoneIds);

  });

export const updateBookingStatus = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(
    (input: { bookingId: string; newStatus: BookingStatus; note?: string | null }) => {
      if (!input?.bookingId) throw new Error("bookingId required");
      if (!BOOKING_STATUSES.includes(input.newStatus)) throw new Error("Invalid status");
      return input;
    },
  )
  .handler(async ({ data, context }) => {
    const { error } = await context.supabase.rpc("staff_update_booking_status", {
      _booking_id: data.bookingId,
      _new_status: data.newStatus,
      _note: data.note ?? undefined,
    });
    if (error) throw new Error(error.message);
    return { ok: true };
  });

export const CANCELLATION_REASONS = [
  "SAFETY",
  "FRAUD",
  "DUPLICATE",
  "MANUAL_OVERRIDE",
  "OTHER",
] as const;
export type CancellationReason = (typeof CANCELLATION_REASONS)[number];

export type RefundOutcome = {
  attempted: boolean;
  ok: boolean;
  amount: number;
  refundId: string | null;
  status: string | null;
  message: string | null;
};

const NO_REFUND: RefundOutcome = {
  attempted: false,
  ok: false,
  amount: 0,
  refundId: null,
  status: null,
  message: null,
};

function razorpayAuthHeader(): string | null {
  const id = (process.env["RAZORPAY_KEY_ID"] ?? "").trim();
  const secret = (process.env["RAZORPAY_KEY_SECRET"] ?? "").trim();
  if (!id || !secret) return null;
  return "Basic " + btoa(`${id}:${secret}`);
}

/**
 * Refunds a booking's captured Razorpay payment (full remaining amount, capped
 * at what is still refundable) and records the outcome on the booking through
 * staff_set_booking_refund. Never throws — a failed refund is still recorded so
 * ops can see it.
 */
async function processBookingRefund(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  supabase: any,
  bookingId: string,
): Promise<RefundOutcome> {
  const { data: b, error } = await supabase
    .from("bookings")
    .select("id, price, total_amount, razorpay_payment_id, refund_status, refund_id")
    .eq("id", bookingId)
    .maybeSingle();
  if (error) throw new Error(error.message);
  if (!b) throw new Error("Booking not found");

  if (b.refund_id && b.refund_status && b.refund_status !== "failed") {
    return {
      attempted: false,
      ok: true,
      amount: 0,
      refundId: b.refund_id,
      status: b.refund_status,
      message: "This booking has already been refunded.",
    };
  }

  const paymentId: string | null = b.razorpay_payment_id ?? null;
  // Always refund what the customer paid (price + GST + fees), never price only.
  const price = Number(b.total_amount ?? b.price ?? 0);

  if (!paymentId || !paymentId.startsWith("pay_")) {
    return {
      attempted: true,
      ok: false,
      amount: 0,
      refundId: null,
      status: "no_payment_recorded",
      message: "No online payment is recorded on this booking, so nothing can be refunded.",
    };
  }

  const auth = razorpayAuthHeader();
  if (!auth) {
    return {
      attempted: true,
      ok: false,
      amount: 0,
      refundId: null,
      status: null,
      message: "Payment gateway keys are not configured, so the refund could not be sent.",
    };
  }

  let refundId: string | null = null;
  let refundStatus = "failed";
  let refundAmount = 0;
  let message: string | null = null;

  const lookup = await fetch(`https://api.razorpay.com/v1/payments/${paymentId}`, {
    headers: { Authorization: auth },
  });
  const lookupBody = await lookup.text();

  if (!lookup.ok) {
    message =
      lookup.status === 401
        ? "The payment gateway rejected our keys, so the refund could not be sent. Please check the Razorpay keys."
        : lookup.status === 400 && lookupBody.includes("does not exist")
          ? "Razorpay could not find this payment with the current keys (it was likely made in test mode or on a different Razorpay account). Please refund it manually from the right Razorpay dashboard."
          : `Could not look up the payment (${lookup.status}).`;
    console.error("[refundBooking] payment lookup failed", {
      bookingId,
      status: lookup.status,
      body: lookupBody,
    });
  } else {
    const pay = JSON.parse(lookupBody) as {
      status: string;
      amount: number;
      amount_refunded?: number;
    };
    if (pay.status !== "captured") {
      message = `The payment is not refundable (it is "${pay.status}").`;
    } else {
      const availablePaise = Math.max(0, pay.amount - (pay.amount_refunded ?? 0));
      const requestedPaise = Math.round(price * 100) || availablePaise;
      const refundPaise = Math.min(requestedPaise, availablePaise);
      if (refundPaise <= 0) {
        message = "There is no refundable amount left on this payment.";
      } else {
        const res = await fetch(
          `https://api.razorpay.com/v1/payments/${paymentId}/refund`,
          {
            method: "POST",
            headers: { Authorization: auth, "Content-Type": "application/json" },
            body: JSON.stringify({
              amount: refundPaise,
              speed: "normal",
              notes: { booking_id: bookingId, source: "command_center" },
            }),
          },
        );
        const body = await res.text();
        if (res.ok) {
          const parsed = JSON.parse(body) as { id: string; status: string };
          refundId = parsed.id;
          refundStatus = parsed.status || "processed";
          refundAmount = refundPaise / 100;
        } else {
          message = `The payment gateway refused the refund (${res.status}).`;
          console.error("[refundBooking] refund failed", {
            bookingId,
            status: res.status,
            body,
          });
        }
      }
    }
  }

  const { error: applyErr } = await supabase.rpc("staff_set_booking_refund", {
    _booking_id: bookingId,
    _refund_amount: refundAmount,
    _refund_id: refundId,
    _refund_status: refundStatus,
  });
  if (applyErr) throw new Error(applyErr.message);

  return {
    attempted: true,
    ok: !!refundId,
    amount: refundAmount,
    refundId,
    status: refundStatus,
    message,
  };
}

export const cancelBooking = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(
    (input: { bookingId: string; reason: CancellationReason; refund?: boolean; destination?: "wallet" | "original" }) => {
      if (!input?.bookingId) throw new Error("bookingId required");
      if (!CANCELLATION_REASONS.includes(input.reason)) throw new Error("Invalid reason");
      return input;
    },
  )
  .handler(async ({ data, context }): Promise<{ ok: true; refund: RefundOutcome }> => {
    if (!data.refund) {
      const { error } = await context.supabase.rpc("staff_cancel_booking", { _booking_id: data.bookingId, _reason: data.reason });
      if (error) throw new Error(error.message);
      return { ok: true, refund: NO_REFUND };
    }
    // Full refund; destination chosen by staff (wallet = instant, original = normal Razorpay refund queue).
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const { data: r, error } = await (context.supabase.rpc as any)("staff_cancel_booking_v2", {
      _booking_id: data.bookingId, _reason: data.reason, _destination: data.destination === "wallet" ? "wallet" : "original", _apply_fee: false,
    });
    if (error) throw new Error(error.message);
    const res = (r ?? {}) as { refund_to_wallet?: number; refund_to_original?: number };
    const w = Number(res.refund_to_wallet ?? 0), o = Number(res.refund_to_original ?? 0);
    return { ok: true, refund: { attempted: true, ok: true, amount: w + o, refundId: null, status: o > 0 ? "pending" : "done",
      message: [w > 0 ? `₹${w} added to badiyos Wallet` : "", o > 0 ? `₹${o} queued to original payment method (5–7 working days)` : ""].filter(Boolean).join(" · ") || "No refund due" } };
  });

export const refundBooking = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: { bookingId: string }) => {
    if (!input?.bookingId) throw new Error("bookingId required");
    return input;
  })
  .handler(async ({ data, context }): Promise<RefundOutcome> => {
    return processBookingRefund(context.supabase, data.bookingId);
  });


export const reassignExpert = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: { bookingId: string; newExpertId: string }) => {
    if (!input?.bookingId) throw new Error("bookingId required");
    if (!input?.newExpertId) throw new Error("newExpertId required");
    return input;
  })
  .handler(async ({ data, context }) => {
    const { error } = await context.supabase.rpc("staff_reassign_expert", {
      _booking_id: data.bookingId,
      _new_expert_id: data.newExpertId,
    });
    if (error) throw new Error(error.message);
    return { ok: true };
  });

export const verifyStartOtp = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: { bookingId: string; otp: string }) => {
    if (!input?.bookingId) throw new Error("bookingId required");
    if (!input?.otp || !input.otp.trim()) throw new Error("OTP required");
    return input;
  })
  .handler(async ({ data, context }) => {
    const { error } = await context.supabase.rpc("staff_verify_start_otp", {
      _booking_id: data.bookingId,
      _otp: data.otp.trim(),
    });
    if (error) throw new Error(error.message);
    return { ok: true };
  });

export const verifyEndOtp = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: { bookingId: string; otp: string }) => {
    if (!input?.bookingId) throw new Error("bookingId required");
    if (!input?.otp || !input.otp.trim()) throw new Error("OTP required");
    return input;
  })
  .handler(async ({ data, context }) => {
    const { error } = await context.supabase.rpc("staff_verify_end_otp", {
      _booking_id: data.bookingId,
      _otp: data.otp.trim(),
    });
    if (error) throw new Error(error.message);
    return { ok: true };
  });


// NOTE: `expert_assigned` is intentionally omitted from the `accepted`
// transitions — assigning an expert happens through the dedicated
// staff_assign_expert RPC (which sets status atomically), never as a raw
// status change.
export const STAFF_STATUS_TRANSITIONS: Record<BookingStatus, BookingStatus[]> = {
  confirmed: ["accepted", "rejected", "cancelled"],
  accepted: ["cancelled", "rejected"],
  expert_assigned: ["in_progress", "cancelled"],
  on_the_way: ["in_progress", "cancelled"],
  arrived: ["in_progress", "cancelled"],
  in_progress: ["completed", "cancelled"],
  completed: [],
  cancelled: [],
  rejected: [],
};

// ================= Edit / Soft-Delete =================

export type ServiceDurationOption = {
  durationMinutes: number;
  durationLabel: string;
  price: number;
};

export const listServiceDurations = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<ServiceDurationOption[]> => {
    const { data, error } = await context.supabase
      .from("service_catalogue_config")
      .select("duration_minutes, duration_label, price, is_active")
      .eq("is_active", true)
      .order("duration_minutes");
    if (error) throw new Error(error.message);
    return ((data ?? []) as Array<{
      duration_minutes: number;
      duration_label: string;
      price: number | string;
    }>).map((r) => ({
      durationMinutes: r.duration_minutes,
      durationLabel: r.duration_label,
      price: Number(r.price),
    }));
  });

export type BookingAddressOption = {
  id: string;
  label: string | null;
  fullAddress: string;
  area: string | null;
  city: string | null;
};

export const listBookingCustomerAddresses = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: { bookingId: string }) => {
    if (!input?.bookingId) throw new Error("bookingId required");
    return input;
  })
  .handler(async ({ data, context }): Promise<BookingAddressOption[]> => {
    const { data: staff } = await context.supabase
      .from("staff_users")
      .select("role, status")
      .eq("auth_user_id", context.userId)
      .maybeSingle();
    if (!staff || staff.status !== "active") throw new Error("Forbidden");
    if (!["super_admin", "ops_manager"].includes(staff.role)) {
      throw new Error("Forbidden");
    }
    const { data: b, error: bErr } = await context.supabase
      .from("bookings")
      .select("user_id")
      .eq("id", data.bookingId)
      .maybeSingle();
    if (bErr) throw new Error(bErr.message);
    if (!b?.user_id) return [];
    const { data: rows, error } = await context.supabase
      .from("addresses")
      .select("id, label, full_address, area, city")
      .eq("user_id", b.user_id)
      .order("is_default", { ascending: false });
    if (error) throw new Error(error.message);
    return ((rows ?? []) as Array<{
      id: string;
      label: string | null;
      full_address: string;
      area: string | null;
      city: string | null;
    }>).map((r) => ({
      id: r.id,
      label: r.label,
      fullAddress: r.full_address,
      area: r.area,
      city: r.city,
    }));
  });

export type EditBookingInput = {
  bookingId: string;
  serviceDurationMinutes?: number | null;
  price?: number | null;
  addressId?: string | null;
  scheduledDate?: string | null;
  scheduledTimeSlot?: string | null;
};

export const editBooking = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: EditBookingInput) => {
    if (!input?.bookingId) throw new Error("bookingId required");
    return input;
  })
  .handler(async ({ data, context }) => {
    const payload: Record<string, unknown> = {};
    if (data.serviceDurationMinutes !== undefined) {
      payload.service_duration_minutes = data.serviceDurationMinutes;
    }
    if (data.price !== undefined && data.price !== null) {
      payload.price = data.price;
    }
    if (data.addressId !== undefined) {
      payload.address_id = data.addressId;
    }
    if (data.scheduledDate !== undefined) {
      payload.scheduled_date = data.scheduledDate;
    }
    if (data.scheduledTimeSlot !== undefined) {
      payload.scheduled_time_slot = data.scheduledTimeSlot;
    }
    const { error } = await context.supabase.rpc("staff_edit_booking", {
      _booking_id: data.bookingId,
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      _payload: payload as any,
    });
    if (error) throw new Error(error.message);
    return { ok: true as const };
  });

export const rescheduleBooking = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: { bookingId: string; date: string; slot: string; reason?: string }) => {
    if (!input?.bookingId) throw new Error("bookingId required");
    if (!/^\d{4}-\d{2}-\d{2}$/.test(input.date ?? "")) throw new Error("Pick a date");
    if (!input.slot?.trim()) throw new Error("Pick a time slot");
    return input;
  })
  .handler(async ({ data, context }) => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const { error } = await (context.supabase.rpc as any)("staff_reschedule_booking", {
      _booking_id: data.bookingId,
      _date: data.date,
      _slot: data.slot.trim(),
      _reason: data.reason?.trim() || null,
    });
    if (error) throw new Error(error.message);
    return { ok: true as const };
  });

/** Move an assigned/started booking back to scheduled (no expert, no payout, no customer charge). */
export const reopenStartedBooking = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: { bookingId: string; reason: string }) => {
    if (!input?.bookingId) throw new Error("bookingId required");
    if (!input.reason?.trim()) throw new Error("Please enter a reason");
    return input;
  })
  .handler(async ({ data, context }) => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const { error } = await (context.supabase.rpc as any)("staff_reopen_started_booking", {
      _booking_id: data.bookingId,
      _reason: data.reason.trim(),
    });
    if (error) throw new Error(error.message);
    return { ok: true as const };
  });

export const softDeleteBooking = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: { bookingId: string; reason: string }) => {
    if (!input?.bookingId) throw new Error("bookingId required");
    if (!input?.reason || !input.reason.trim()) throw new Error("Reason required");
    return input;
  })
  .handler(async ({ data, context }) => {
    const { error } = await context.supabase.rpc("staff_soft_delete_booking", {
      _booking_id: data.bookingId,
      _reason: data.reason.trim(),
    });
    if (error) throw new Error(error.message);
    return { ok: true as const };
  });





export type BookingLocationInput = {
  bookingId: string;
  fullAddress: string;
  area?: string | null;
  city?: string | null;
  pincode?: string | null;
  lat: number;
  lng: number;
};

/** Staff corrects the job location (pin + address); updates booking + saved address, audited. */
export const setBookingLocation = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: BookingLocationInput) => {
    if (!input?.bookingId) throw new Error("bookingId required");
    if (!input.fullAddress?.trim()) throw new Error("Full address is required");
    if (!Number.isFinite(input.lat) || !Number.isFinite(input.lng)) {
      throw new Error("Please place the pin on the map");
    }
    return input;
  })
  .handler(async ({ data, context }) => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const { error } = await (context.supabase.rpc as any)("staff_set_booking_location", {
      _booking_id: data.bookingId,
      _full_address: data.fullAddress.trim(),
      _area: data.area ?? null,
      _city: data.city ?? null,
      _pincode: data.pincode ?? null,
      _lat: data.lat,
      _lng: data.lng,
    });
    if (error) throw new Error(error.message);
    return { ok: true as const };
  });

export const setBookingStaffNote = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: { bookingId: string; note: string | null }) => {
    if (!input?.bookingId) throw new Error("bookingId required");
    const note = (input.note ?? "").trim();
    if (note.length > 500) throw new Error("Note must be 500 characters or less");
    return { bookingId: input.bookingId, note };
  })
  .handler(async ({ data, context }) => {
    const { error } = await context.supabase.rpc("staff_set_booking_note", {
      _booking_id: data.bookingId,
      _note: data.note,
    });
    if (error) throw new Error(error.message);
    return { ok: true as const };
  });


export const ADJUST_REASONS = [
  "Customer asked for more",
  "Customer asked for less",
  "Work finished early",
  "Other",
] as const;

/** Staff adds or removes job time (Clean Home / Clean Auto). Audited; expert pay follows. */
export const adjustBookingTime = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: { bookingId: string; deltaMinutes: number; reason: string; note?: string | null; moneyMode: "charge" | "no_charge" | "refund" | "no_refund" }) => {
    if (!input?.bookingId) throw new Error("bookingId required");
    if (!Number.isInteger(input.deltaMinutes) || input.deltaMinutes === 0) throw new Error("Enter minutes");
    if (!input.reason?.trim()) throw new Error("Reason required");
    if (input.reason === "Other" && !input.note?.trim()) throw new Error("Add a note for Other");
    return input;
  })
  .handler(async ({ data, context }) => {
    const { data: res, error } = await context.supabase.rpc("staff_adjust_booking_time" as never, {
      _booking_id: data.bookingId,
      _delta_minutes: data.deltaMinutes,
      _reason: data.reason,
      _note: data.note ?? null,
      _money_mode: data.moneyMode,
    } as never);
    if (error) throw new Error((error as { message: string }).message);
    return res as unknown as { customer_amount: number; expert_pay_delta: number; extension_id: string | null };
  });

function maskPhone(p: string | null): string | null {
  if (!p) return null;
  const d = p.replace(/\D/g, "").slice(-10);
  return d.length < 5 ? "xxxxx" : `${d.slice(0, 2)}xxxxx${d.slice(-3)}`;
}
