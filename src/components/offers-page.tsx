import { useCCVisibility } from "@/lib/use-cc-visibility";
import { ccCategoryService } from "@/lib/cc-visibility";
import { CityName, useShowCity } from "@/lib/city-scope";
import { formatPhone } from "@/lib/phone";
import { WhatsAppComposeModal, WhatsAppDrawer, useWaBroadcasts } from "@/components/whatsapp-broadcast-tab";
import type { WaBroadcastRow } from "@/lib/wa-broadcast.functions";
import { DateInput } from "@/components/date-input";
import { FilterBar, FilterField, filterInputCls, countLabel, tableCls, StatusPill } from "@/components/section-chrome";
import { useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { Plus, Pencil, Pause, Play, Send, X, Trash2, MoreHorizontal } from "lucide-react";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import {
  getOffersAccess,
  listCoupons,
  listOfferCategories,
  saveCoupon,
  setCouponActive,
  deleteCoupon,
  listCouponRedemptions,

  listMilestones,
  listMilestoneAwards,
  saveMilestone,
  setMilestoneActive,
  listCampaigns,
  listCampaignDeliveries,
  previewCampaignAudience,
  listCampaignCities,
  listCampaignStores,
  searchCampaignCustomers,
  saveCampaign,
  sendCampaign,
  listFreeServiceOptions,
  sendCampaignTest,
  type CouponRow,
  type MilestoneRow,
  type CampaignRow,
  type CampaignCustomer,
  listCouponGrants,
  grantCouponPhones,
  revokeCouponGrant,
} from "@/lib/offers.functions";

type Tab = "coupons" | "milestones" | "campaigns";
type Audience = "all" | "targeted" | "referral_reward" | "new_customers" | "existing_customers";

/** Coupons don't apply to delivery categories yet. */
function isComingSoonCategory(name: string) {
  return /courier|bulk/i.test(name);
}

function parsePhones(raw: string): string[] {
  return raw
    .split(/[\n,;]+/)
    .map((s) => s.trim())
    .filter(Boolean);
}

function EligibleCustomers({ couponId, code }: { couponId: string; code: string }) {
  const qc = useQueryClient();
  const list = useServerFn(listCouponGrants);
  const grant = useServerFn(grantCouponPhones);
  const revoke = useServerFn(revokeCouponGrant);
  const [raw, setRaw] = useState("");
  const key = ["offers", "coupon-grants", couponId];
  const { data: rows = [], isLoading } = useQuery({
    queryKey: key,
    queryFn: () => list({ data: { couponId } }),
  });
  const refresh = () => {
    qc.invalidateQueries({ queryKey: key });
    qc.invalidateQueries({ queryKey: ["offers", "coupons"] });
  };
  const addMut = useMutation({
    mutationFn: () => grant({ data: { couponId, phones: parsePhones(raw) } }),
    onSuccess: (r) => {
      toast.success(
        `${r.granted} added · ${r.pending} signup pending · ${r.invalid} invalid · ${r.duplicate} already added`,
      );
      setRaw("");
      refresh();
    },
    onError: (e: Error) => toast.error(e.message),
  });
  const delMut = useMutation({
    mutationFn: (r: { id: string; kind: "customer" | "phone" }) =>
      revoke({ data: { couponId, kind: r.kind, grantId: r.id } }),
    onSuccess: () => {
      toast.success("Removed");
      refresh();
    },
    onError: (e: Error) => toast.error(e.message),
  });
  const copyMsg = async () => {
    const msg = `Aapke liye badiyos ka special coupon: ${code}. App me booking ke time apply karein.`;
    try {
      await navigator.clipboard.writeText(msg);
      toast.success("WhatsApp message copied");
    } catch {
      toast.error("Copy nahi hua");
    }
  };
  const statusCls: Record<string, string> = {
    available: "bg-primary/10 text-primary",
    used: "bg-muted text-muted-foreground",
    expired: "bg-muted text-muted-foreground",
    pending: "bg-warning/20 text-warning",
  };

  return (
    <div className="mt-2 space-y-3">
      <textarea
        className="w-full min-h-[80px] px-3 py-2 rounded-[12px] border border-border bg-card text-[13px] outline-none focus:border-primary"
        placeholder={"Ek mobile number, ya bahut saare paste karein\n9876543210\n9123456780, 9988776655"}
        value={raw}
        onChange={(e) => setRaw(e.target.value)}
      />
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          className={primaryBtn}
          disabled={addMut.isPending || !parsePhones(raw).length}
          onClick={() => addMut.mutate()}
        >
          {addMut.isPending ? "Adding…" : `Add ${parsePhones(raw).length || ""} number(s)`}
        </button>
        <button type="button" className={ghostBtn} onClick={copyMsg}>
          WhatsApp message copy karo
        </button>
      </div>
      <div className="rounded-[12px] border border-border max-h-[260px] overflow-y-auto">
        {isLoading ? (
          <p className="p-3 text-[12px] text-muted-foreground">Loading…</p>
        ) : rows.length === 0 ? (
          <p className="p-3 text-[12px] text-muted-foreground">Abhi koi customer add nahi hua.</p>
        ) : (
          rows.map((r) => (
            <div
              key={`${r.kind}-${r.id}`}
              className="flex items-center gap-3 px-3 py-2 border-b border-border last:border-b-0 text-[13px]"
            >
              <span className="flex-1 min-w-0 truncate font-semibold">
                {r.name ?? (r.kind === "phone" ? "—" : "Customer")}
              </span>
              <span className="font-mono text-[12px] text-muted-foreground">{(formatPhone(r.phone) || "—")}</span>
              <span
                className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${statusCls[r.status] ?? ""}`}
              >
                {r.status === "pending" ? "Signup pending" : r.status}
              </span>
              {r.status !== "used" && (
                <button
                  type="button"
                  aria-label="Remove"
                  className="text-muted-foreground hover:text-destructive"
                  disabled={delMut.isPending}
                  onClick={() => delMut.mutate({ id: r.id, kind: r.kind })}
                >
                  <X size={14} />
                </button>
              )}
            </div>
          ))
        )}
      </div>
    </div>
  );
}

const DISCOUNT_TYPES = [
  { value: "flat", label: "Flat ₹" },
  { value: "percent", label: "Percent %" },
  { value: "free_minutes", label: "Free minutes" },
  { value: "free_service", label: "Free service" },
] as const;

function discountLabel(type: string, value: number, max: number | null) {
  if (type === "percent") return `${value}%${max ? ` (max ₹${max})` : ""}`;
  if (type === "free_minutes") return `${value} min free`;
  if (type === "free_service") return "Free service";
  return `₹${value}`;
}

function fmtDate(v: string | null) {
  return v ? new Date(v).toLocaleDateString("en-GB", { day: "2-digit", month: "2-digit", year: "numeric", timeZone: "Asia/Kolkata" }) : "—";
}

function audienceLabel(c: { audience: string; target_user_ids?: string[] | null }) {
  if (c.audience === "all") return "All customers";
  if (c.audience === "new_customers") return "New customers (0 orders)";
  if (c.audience === "existing_customers") return "Existing customers (1+ orders)";
  if (c.audience === "specific_users") {
    const n = c.target_user_ids?.length ?? 0;
    return `${n} customer${n === 1 ? "" : "s"} selected`;
  }
  return c.audience;
}

const inputCls =
  "h-10 w-full px-3 rounded-[12px] border border-border bg-card text-[13px] focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/40";
const labelCls =
  "text-[11px] font-bold uppercase tracking-wide text-muted-foreground";
const primaryBtn =
  "h-10 px-4 rounded-[12px] bg-primary text-primary-foreground font-semibold text-[13px] inline-flex items-center gap-2 disabled:opacity-60";
const ghostBtn =
  "h-9 px-3 rounded-[12px] border border-border font-semibold text-[13px] inline-flex items-center gap-1 hover:bg-muted";

export function OffersPage() {
  const [tab, setTab] = useState<Tab>("coupons");
  const fetchAccess = useServerFn(getOffersAccess);
  const { data: access } = useQuery({
    queryKey: ["offers", "access"],
    queryFn: () => fetchAccess(),
    staleTime: 60_000,
  });
  const canWrite = access?.canWrite ?? false;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap gap-2">
        {(
          [
            ["coupons", "Coupons"],
            ["milestones", "Referral Rewards"],
            ["campaigns", "Campaigns"],
          ] as [Tab, string][]
        ).map(([key, label]) => (
          <button
            key={key}
            onClick={() => setTab(key)}
            className={`h-10 px-4 rounded-[12px] text-[13px] font-semibold border transition-colors ${
              tab === key
                ? "bg-primary text-primary-foreground border-primary"
                : "bg-card border-border text-muted-foreground hover:text-foreground"
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {!canWrite && access && (
        <p className="text-[12px] text-muted-foreground">
          You have view-only access to offers and campaigns.
        </p>
      )}

      {tab === "coupons" && <CouponsTab canWrite={canWrite} />}
      {tab === "milestones" && <MilestonesTab canWrite={canWrite} />}
      {tab === "campaigns" && (
        <CampaignsTab
          canWrite={canWrite}
          role={access?.role ?? null}
          city={access?.city ?? null}
        />
      )}
    </div>
  );
}

/* ----------------------------------------------------------------- coupons */

function categoryLabel(ids: string[] | null | undefined, map: Map<string, string>) {
  if (!ids || ids.length === 0) return "All categories";
  const names = ids.map((id) => map.get(id) ?? "Unknown");
  return names.join(", ");
}

function useOfferCategories() {
  const fetchCats = useServerFn(listOfferCategories);
  return useQuery({
    queryKey: ["offers", "categories"],
    queryFn: () => fetchCats(),
    staleTime: 300_000,
  });
}

export function CouponsTab({ canWrite }: { canWrite: boolean }) {
  const showCity = useShowCity();
  const qc = useQueryClient();
  const [editing, setEditing] = useState<CouponRow | "new" | null>(null);
  const [detail, setDetail] = useState<CouponRow | null>(null);
  const [search, setSearch] = useState("");

  const fetchList = useServerFn(listCoupons);
  const toggle = useServerFn(setCouponActive);

  const { data = [], isLoading } = useQuery({
    queryKey: ["offers", "coupons"],
    queryFn: () => fetchList(),
  });

  const { data: categories = [] } = useOfferCategories();
  const catMap = useMemo(
    () => new Map(categories.map((c) => [c.id, c.name])),
    [categories],
  );


  const toggleMut = useMutation({
    mutationFn: (v: { id: string; active: boolean }) => toggle({ data: v }),
    onSuccess: () => {
      toast.success("Coupon updated");
      qc.invalidateQueries({ queryKey: ["offers", "coupons"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const del = useServerFn(deleteCoupon);
  const deleteMut = useMutation({
    mutationFn: (id: string) => del({ data: { id } }),
    onSuccess: () => {
      toast.success("Coupon deleted");
      qc.invalidateQueries({ queryKey: ["offers", "coupons"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const [chip, setChip] = useState<"active" | "paused" | "expired" | "all">("active");
  const isExpired = (c: CouponRow) => !!c.valid_until && new Date(c.valid_until).getTime() < Date.now();
  const stateOf = (c: CouponRow) => (isExpired(c) ? "expired" : c.is_active ? "active" : "paused");
  const counts = useMemo(() => {
    const m = { active: 0, paused: 0, expired: 0, all: data.length };
    data.forEach((c) => { m[stateOf(c)]++; });
    return m;
  }, [data]);
  const rows = useMemo(
    () =>
      data.filter((c) =>
        (chip === "all" || stateOf(c) === chip) &&
        (search.trim()
          ? `${c.code} ${c.title}`.toLowerCase().includes(search.trim().toLowerCase())
          : true),
      ),
    [data, search, chip],
  );

  return (
    <div className="space-y-6">
      <FilterBar
        count={
          <span className="flex items-center gap-3">
            {countLabel(rows.length, "coupon")}
            {canWrite && (
              <button className={primaryBtn} onClick={() => setEditing("new")}>
                <Plus size={16} /> New coupon
              </button>
            )}
          </span>
        }
      >
        <FilterField label="Search">
          <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search code or title" className={`${filterInputCls} min-w-[230px]`} />
        </FilterField>
        <FilterField label="Status">
          <div className="flex flex-wrap items-center gap-2 h-10">
            {(["active", "paused", "expired", "all"] as const).map((k) => (
              <button
                key={k}
                onClick={() => setChip(k)}
                className={`h-9 px-4 rounded-full text-[13px] font-semibold border capitalize ${
                  chip === k ? "bg-primary text-primary-foreground border-primary" : "bg-card border-border text-muted-foreground hover:text-foreground"
                }`}
              >
                {k} ({counts[k]})
              </button>
            ))}
          </div>
        </FilterField>
      </FilterBar>

      <div className="bg-card border border-border rounded-[18px] overflow-x-auto">
        <div className="min-w-[900px]">
          <div className="grid grid-cols-[minmax(0,1.3fr)_140px_120px_180px_110px_150px] gap-4 px-6 py-3 border-b border-border bg-muted/40 text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
            <span>Code</span>
            <span>Discount</span>
            <span>Used / limit</span>
            <span>Validity</span>
            <span>Status</span>
            <span className="text-right">Actions</span>
          </div>
          {isLoading && (
            <p className="text-[13px] text-muted-foreground text-center py-10">Loading…</p>
          )}
          {!isLoading && rows.length === 0 && (
            <p className="text-[13px] text-muted-foreground text-center py-10">No coupons yet.</p>
          )}
          {rows.map((c) => (
            <div
              key={c.id}
              className="grid grid-cols-[minmax(0,1.3fr)_140px_120px_180px_110px_150px] gap-4 items-center px-6 py-3 border-b border-border last:border-b-0 text-[14px]"
            >
              <button
                className="text-left min-w-0"
                onClick={() => setDetail(c)}
                title="View redemptions"
              >
                <p className="font-bold text-foreground truncate">{c.code}</p>
                {showCity && <p className="text-[11px] font-normal text-muted-foreground"><CityName id={(c as { city_id?: string | null }).city_id} /></p>}
                <p className="text-[12px] text-muted-foreground truncate">
                  {c.title}
                  {c.audience === "referral_reward" ? " · referral reward only" : ""}
                  {c.audience === "new_customers" ? " · new customers (0 orders)" : ""}
                  {c.audience === "existing_customers" ? " · existing customers (1+ orders)" : ""}
                </p>
                {(!c.show_in_list || c.audience === "targeted") && (
                  <span className="flex flex-wrap gap-1 mt-1">
                    {!c.show_in_list && (
                      <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-muted text-muted-foreground">
                        Hidden
                      </span>
                    )}
                    {c.audience === "targeted" && (
                      <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-info/10 text-info">
                        Targeted ({c.targeted_count} customers)
                      </span>
                    )}
                  </span>
                )}
                <p className="text-[11px] text-muted-foreground truncate mt-0.5">
                  {categoryLabel(c.applicable_category_ids, catMap)}
                </p>
              </button>

              <span>{discountLabel(c.discount_type, c.discount_value, c.max_discount)}</span>
              <span>
                {c.used_count} / {c.total_usage_limit ?? "∞"}
              </span>
              <span className="text-[12px] text-muted-foreground">
                {fmtDate(c.valid_from)} → {fmtDate(c.valid_until)}
              </span>
              <span>
                <span
                  className={`inline-flex px-2.5 py-1 rounded-full text-[11px] font-bold uppercase ${
                    stateOf(c) === "active"
                      ? "bg-primary/10 text-primary"
                      : stateOf(c) === "expired"
                        ? "bg-destructive/10 text-destructive"
                        : "bg-muted text-muted-foreground"
                  }`}
                >
                  {stateOf(c) === "expired" ? "Expired" : c.is_active ? "Active" : "Paused"}
                </span>
              </span>
              <div className="flex justify-end gap-2">
                {canWrite && (
                  <>
                    <button className={ghostBtn} onClick={() => setEditing(c)}>
                      <Pencil size={14} /> Edit
                    </button>
                    <DropdownMenu>
                      <DropdownMenuTrigger asChild>
                        <button className={ghostBtn} aria-label="More actions">
                          <MoreHorizontal size={14} />
                        </button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end">
                        <DropdownMenuItem
                          disabled={toggleMut.isPending}
                          onClick={() => toggleMut.mutate({ id: c.id, active: !c.is_active })}
                        >
                          {c.is_active ? <Pause size={14} /> : <Play size={14} />}
                          {c.is_active ? "Pause" : "Resume"}
                        </DropdownMenuItem>
                        <DropdownMenuItem
                          className="text-destructive"
                          disabled={deleteMut.isPending}
                          onClick={() => {
                            if (window.confirm(`Delete coupon ${c.code}? This cannot be undone.`))
                              deleteMut.mutate(c.id);
                          }}
                        >
                          <Trash2 size={14} /> Delete
                        </DropdownMenuItem>
                      </DropdownMenuContent>
                    </DropdownMenu>
                  </>
                )}
              </div>
            </div>
          ))}
        </div>
      </div>

      {editing && (
        <CouponModal
          coupon={editing === "new" ? null : editing}
          onClose={() => setEditing(null)}
        />
      )}
      {detail && <RedemptionsModal coupon={detail} onClose={() => setDetail(null)} />}
    </div>
  );
}

function CouponModal({ coupon, onClose }: { coupon: CouponRow | null; onClose: () => void }) {
  const ccVisibility = useCCVisibility();
  const qc = useQueryClient();
  const save = useServerFn(saveCoupon);
  const [form, setForm] = useState({
    code: coupon?.code ?? "",
    title: coupon?.title ?? "",
    description: coupon?.description ?? "",
    discount_type: (coupon?.discount_type ?? "flat") as CouponRow["discount_type"],
    discount_value: String(coupon?.discount_value ?? ""),
    max_discount: coupon?.max_discount != null ? String(coupon.max_discount) : "",
    min_order_amount: String(coupon?.min_order_amount ?? 0),
    valid_from: coupon?.valid_from ? coupon.valid_from.slice(0, 10) : "",
    valid_until: coupon?.valid_until ? coupon.valid_until.slice(0, 10) : "",
    total_usage_limit: coupon?.total_usage_limit != null ? String(coupon.total_usage_limit) : "",
    per_user_limit: String(coupon?.per_user_limit ?? 1),
    audience: (coupon?.audience &&
    ["referral_reward", "targeted", "new_customers", "existing_customers"].includes(coupon.audience)
      ? coupon.audience
      : "all") as Audience,
    show_in_list: coupon?.show_in_list ?? true,
    free_price_option_id: coupon?.free_price_option_id ?? "",
  });
  const fetchFree = useServerFn(listFreeServiceOptions);
  const { data: allFreeOptions = [] } = useQuery({
    queryKey: ["offers", "free-service-options"],
    queryFn: () => fetchFree(),
  });
  const freeOptions = allFreeOptions.filter(o => ccVisibility.isVisible(o.serviceKey ?? "clean"));
  const [savedId, setSavedId] = useState<string | null>(coupon?.id ?? null);
  const [categoryIds, setCategoryIds] = useState<string[]>(
    coupon?.applicable_category_ids ?? [],
  );
  const { data: allCategories = [] } = useOfferCategories();
  const categories = allCategories.filter(c => ccVisibility.isVisible(ccCategoryService(c.slug)));

  const toggleCategory = (id: string) =>
    setCategoryIds((prev) =>
      prev.includes(id) ? prev.filter((c) => c !== id) : [...prev, id],
    );

  const mut = useMutation({
    mutationFn: () =>
      save({
        data: {
          id: savedId,
          code: form.code,
          title: form.title,
          description: form.description || null,
          discount_type: form.discount_type,
          discount_value: form.discount_type === "free_service" ? 100 : Number(form.discount_value),
          free_price_option_id: form.free_price_option_id || null,
          max_discount: form.max_discount ? Number(form.max_discount) : null,
          min_order_amount: Number(form.min_order_amount || 0),
          valid_from: form.valid_from ? new Date(form.valid_from).toISOString() : null,
          valid_until: form.valid_until
            ? new Date(`${form.valid_until}T23:59:59`).toISOString()
            : null,
          total_usage_limit: form.total_usage_limit ? Number(form.total_usage_limit) : null,
          per_user_limit: Number(form.per_user_limit || 1),
          audience: form.audience,
          show_in_list: form.show_in_list,
          applicable_category_ids: categoryIds.filter((id) => {
            const c = categories.find((x) => x.id === id);
            return !c || !isComingSoonCategory(c.name);
          }),
        },
      }),
    onSuccess: (res) => {
      qc.invalidateQueries({ queryKey: ["offers", "coupons"] });
      if (!savedId && form.audience === "targeted") {
        setSavedId(res.id);
        toast.success("Coupon created — ab eligible customers add karein");
        return;
      }
      toast.success(savedId ? "Coupon updated" : "Coupon created");
      onClose();
    },
    onError: (e: Error) => toast.error(e.message),
  });

  return (
    <Modal title={coupon ? `Edit ${coupon.code}` : "New coupon"} onClose={onClose}>
      <div className="grid sm:grid-cols-2 gap-4">
        <Field label="Code">
          <input
            className={inputCls}
            value={form.code}
            onChange={(e) => setForm({ ...form, code: e.target.value.toUpperCase() })}
          />
        </Field>
        <Field label="Title">
          <input
            className={inputCls}
            value={form.title}
            onChange={(e) => setForm({ ...form, title: e.target.value })}
          />
        </Field>
        <Field label="Discount type">
          <select
            className={inputCls}
            value={form.discount_type}
            onChange={(e) =>
              setForm({ ...form, discount_type: e.target.value as CouponRow["discount_type"] })
            }
          >
            {DISCOUNT_TYPES.map((t) => (
              <option key={t.value} value={t.value}>
                {t.label}
              </option>
            ))}
          </select>
        </Field>
        {form.discount_type === "free_service" ? (
          <Field label="Free service">
            <select
              className={inputCls}
              value={form.free_price_option_id}
              onChange={(e) => setForm({ ...form, free_price_option_id: e.target.value })}
            >
              <option value="">Choose service…</option>
              {freeOptions.map((o) => (
                <option key={o.id} value={o.id}>
                  {o.label} · {o.service} (₹{o.price})
                </option>
              ))}
            </select>
          </Field>
        ) : (
        <Field label="Discount value">
          <input
            className={inputCls}
            type="number"
            value={form.discount_value}
            onChange={(e) => setForm({ ...form, discount_value: e.target.value })}
          />
        </Field>
        )}
        <Field label="Max discount (₹)">
          <input
            className={inputCls}
            type="number"
            value={form.max_discount}
            onChange={(e) => setForm({ ...form, max_discount: e.target.value })}
          />
        </Field>
        <Field label="Min order (₹)">
          <input
            className={inputCls}
            type="number"
            value={form.min_order_amount}
            onChange={(e) => setForm({ ...form, min_order_amount: e.target.value })}
          />
        </Field>
        <Field label="Valid from">
          <DateInput
            className={inputCls}
            
            value={form.valid_from}
            onChange={(e) => setForm({ ...form, valid_from: e.target.value })}
          />
        </Field>
        <Field label="Valid until">
          <DateInput
            className={inputCls}
            
            value={form.valid_until}
            onChange={(e) => setForm({ ...form, valid_until: e.target.value })}
          />
        </Field>
        <Field label="Total usage limit">
          <input
            className={inputCls}
            type="number"
            placeholder="Unlimited"
            value={form.total_usage_limit}
            onChange={(e) => setForm({ ...form, total_usage_limit: e.target.value })}
          />
        </Field>
        <Field label="Per-customer limit">
          <input
            className={inputCls}
            type="number"
            value={form.per_user_limit}
            onChange={(e) => setForm({ ...form, per_user_limit: e.target.value })}
          />
        </Field>
        <Field label="Audience">
          <select
            className={inputCls}
            value={form.audience}
            onChange={(e) => setForm({ ...form, audience: e.target.value as Audience })}
          >
            <option value="all">All customers</option>
            <option value="new_customers">New customers (0 orders)</option>
            <option value="existing_customers">Existing customers (1+ orders)</option>
            <option value="targeted">Chosen customers (targeted)</option>
            <option value="referral_reward">Referral reward</option>
          </select>
        </Field>
        <Field label="Description">
          <input
            className={inputCls}
            value={form.description ?? ""}
            onChange={(e) => setForm({ ...form, description: e.target.value })}
          />
        </Field>
      </div>

      <label className="flex items-start gap-3 mt-4 p-3 rounded-[12px] border border-border cursor-pointer">
        <input
          type="checkbox"
          className="mt-1"
          checked={form.show_in_list}
          onChange={(e) => setForm({ ...form, show_in_list: e.target.checked })}
        />
        <span>
          <span className="block text-[13px] font-semibold text-foreground">
            Offers list me dikhayein
          </span>
          <span className="block text-[12px] text-muted-foreground">
            OFF = hidden, works only when the customer types the code
          </span>
        </span>
      </label>

      <div className="pt-4">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <span className={labelCls}>Applicable categories</span>
          <div className="flex gap-2">
            <button
              type="button"
              className="text-[12px] font-semibold text-primary"
              onClick={() => setCategoryIds(categories.map((c) => c.id))}
            >
              Select all
            </button>
            <button
              type="button"
              className="text-[12px] font-semibold text-muted-foreground"
              onClick={() => setCategoryIds([])}
            >
              Clear
            </button>
          </div>
        </div>
        <div className="flex flex-wrap gap-2 mt-2">
          {categories.map((c) => {
            const soon = isComingSoonCategory(c.name);
            const on = !soon && categoryIds.includes(c.id);
            return (
              <button
                key={c.id}
                type="button"
                disabled={soon}
                onClick={() => toggleCategory(c.id)}
                title={soon ? "Coupons abhi is category par apply nahi hote" : undefined}
                className={`h-9 px-3 rounded-[12px] border text-[13px] font-semibold transition-colors inline-flex items-center gap-1.5 ${
                  soon
                    ? "bg-muted border-border text-muted-foreground opacity-60 cursor-not-allowed"
                    : on
                      ? "bg-primary text-primary-foreground border-primary"
                      : "bg-card border-border text-muted-foreground hover:text-foreground"
                }`}
              >
                {c.name}
                {soon && (
                  <span className="text-[10px] uppercase tracking-wide">Coming soon</span>
                )}
              </button>
            );
          })}
          {categories.length === 0 && (
            <span className="text-[12px] text-muted-foreground">No categories found.</span>
          )}
        </div>
        <p className="text-[12px] text-muted-foreground mt-2">
          {categoryIds.length === 0
            ? "Koi category select nahi — coupon sabhi service categories par chalega (Courier/Bulk delivery abhi nahi)."
            : `Coupon sirf ${categoryIds.length} selected categor${categoryIds.length === 1 ? "y" : "ies"} par chalega.`}
        </p>
      </div>

      {form.audience === "targeted" && (
        <div className="pt-5">
          <span className={labelCls}>Eligible customers</span>
          {savedId ? (
            <EligibleCustomers couponId={savedId} code={form.code} />
          ) : (
            <p className="text-[12px] text-muted-foreground mt-2">
              Pehle coupon save karein — phir yahan mobile numbers add kar sakte hain.
            </p>
          )}
        </div>
      )}



      <div className="flex justify-end gap-2 pt-5">
        <button className={ghostBtn} onClick={onClose}>
          Cancel
        </button>
        <button className={primaryBtn} disabled={mut.isPending} onClick={() => mut.mutate()}>
          {mut.isPending ? "Saving…" : "Save"}
        </button>
      </div>
    </Modal>
  );
}

function RedemptionsModal({ coupon, onClose }: { coupon: CouponRow; onClose: () => void }) {
  const fetchRows = useServerFn(listCouponRedemptions);
  const { data = [], isLoading } = useQuery({
    queryKey: ["offers", "redemptions", coupon.id],
    queryFn: () => fetchRows({ data: { couponId: coupon.id } }),
  });

  return (
    <Modal title={`${coupon.code} · redemptions`} onClose={onClose}>
      {isLoading && <p className="text-[13px] text-muted-foreground py-6">Loading…</p>}
      {!isLoading && data.length === 0 && (
        <p className="text-[13px] text-muted-foreground py-6">No redemptions yet.</p>
      )}
      <div className="divide-y divide-border">
        {data.map((r) => (
          <div key={r.id} className="py-3 flex items-center justify-between gap-4 text-[13px]">
            <div className="min-w-0">
              <p className="font-semibold truncate">{r.user_name ?? "—"}</p>
              <p className="text-[12px] text-muted-foreground truncate">
                {(formatPhone(r.user_phone) || "")} · {r.booking_id ? `Booking ${r.booking_id.slice(0, 8)}` : "No booking"}
              </p>
            </div>
            <div className="text-right shrink-0">
              <p className="font-bold">₹{r.discount_amount} saved</p>
              <p className="text-[11px] text-muted-foreground">
                on ₹{r.base_amount} · {r.status} · {fmtDate(r.created_at)}
              </p>
            </div>
          </div>
        ))}
      </div>
    </Modal>
  );
}

/* -------------------------------------------------------------- milestones */

export function MilestonesTab({ canWrite }: { canWrite: boolean }) {
  const qc = useQueryClient();
  const [editing, setEditing] = useState<MilestoneRow | "new" | null>(null);
  const [detail, setDetail] = useState<MilestoneRow | null>(null);

  const fetchList = useServerFn(listMilestones);
  const toggle = useServerFn(setMilestoneActive);

  const { data = [], isLoading } = useQuery({
    queryKey: ["offers", "milestones"],
    queryFn: () => fetchList(),
  });

  const toggleMut = useMutation({
    mutationFn: (v: { id: string; active: boolean }) => toggle({ data: v }),
    onSuccess: () => {
      toast.success("Milestone updated");
      qc.invalidateQueries({ queryKey: ["offers", "milestones"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-3">
        <p className="text-[13px] text-muted-foreground">
          Each customer can earn a milestone only once.
        </p>
        {canWrite && (
          <button className={primaryBtn} onClick={() => setEditing("new")}>
            <Plus size={16} /> New milestone
          </button>
        )}
      </div>

      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {isLoading && <p className="text-[13px] text-muted-foreground">Loading…</p>}
        {!isLoading && data.length === 0 && (
          <p className="text-[13px] text-muted-foreground">No milestones yet.</p>
        )}
        {data.map((m) => (
          <div key={m.id} className="bg-card border border-border rounded-[18px] p-5 space-y-3">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="font-bold text-foreground truncate">{m.name}</p>
                <p className="text-[12px] text-muted-foreground">
                  {m.required_referrals} qualified referrals
                </p>
              </div>
              <span
                className={`inline-flex px-2.5 py-1 rounded-full text-[11px] font-bold uppercase ${
                  m.is_active ? "bg-primary/10 text-primary" : "bg-muted text-muted-foreground"
                }`}
              >
                {m.is_active ? "Active" : "Paused"}
              </span>
            </div>
            <p className="text-[13px]">
              Reward:{" "}
              <span className="font-semibold">
                {discountLabel(
                  m.reward_discount_type,
                  m.reward_discount_value,
                  m.reward_max_discount,
                )}
              </span>{" "}
              · valid {m.reward_validity_days} days
            </p>
            <button
              className="text-[13px] font-semibold text-primary"
              onClick={() => setDetail(m)}
            >
              {m.earned_count} customers earned
            </button>
            {canWrite && (
              <div className="flex gap-2 pt-1">
                <button className={ghostBtn} onClick={() => setEditing(m)}>
                  <Pencil size={14} /> Edit
                </button>
                <button
                  className={ghostBtn}
                  onClick={() => toggleMut.mutate({ id: m.id, active: !m.is_active })}
                >
                  {m.is_active ? <Pause size={14} /> : <Play size={14} />}
                  {m.is_active ? "Pause" : "Resume"}
                </button>
              </div>
            )}
          </div>
        ))}
      </div>

      {editing && (
        <MilestoneModal
          milestone={editing === "new" ? null : editing}
          onClose={() => setEditing(null)}
        />
      )}
      {detail && <MilestoneAwardsModal milestone={detail} onClose={() => setDetail(null)} />}
    </div>
  );
}

function MilestoneModal({
  milestone,
  onClose,
}: {
  milestone: MilestoneRow | null;
  onClose: () => void;
}) {
  const qc = useQueryClient();
  const save = useServerFn(saveMilestone);
  const [form, setForm] = useState({
    name: milestone?.name ?? "",
    description: milestone?.description ?? "",
    required_referrals: String(milestone?.required_referrals ?? 5),
    reward_discount_type: (milestone?.reward_discount_type ?? "flat") as
      MilestoneRow["reward_discount_type"],
    reward_discount_value: String(milestone?.reward_discount_value ?? ""),
    reward_max_discount:
      milestone?.reward_max_discount != null ? String(milestone.reward_max_discount) : "",
    reward_min_order_amount: String(milestone?.reward_min_order_amount ?? 0),
    reward_validity_days: String(milestone?.reward_validity_days ?? 30),
  });

  const mut = useMutation({
    mutationFn: () =>
      save({
        data: {
          id: milestone?.id ?? null,
          name: form.name,
          description: form.description || null,
          required_referrals: Number(form.required_referrals),
          reward_discount_type: form.reward_discount_type,
          reward_discount_value: Number(form.reward_discount_value),
          reward_max_discount: form.reward_max_discount
            ? Number(form.reward_max_discount)
            : null,
          reward_min_order_amount: Number(form.reward_min_order_amount || 0),
          reward_validity_days: Number(form.reward_validity_days || 30),
        },
      }),
    onSuccess: () => {
      toast.success(milestone ? "Milestone updated" : "Milestone created");
      qc.invalidateQueries({ queryKey: ["offers", "milestones"] });
      onClose();
    },
    onError: (e: Error) => toast.error(e.message),
  });

  return (
    <Modal title={milestone ? "Edit milestone" : "New milestone"} onClose={onClose}>
      <div className="grid sm:grid-cols-2 gap-4">
        <Field label="Name">
          <input
            className={inputCls}
            value={form.name}
            onChange={(e) => setForm({ ...form, name: e.target.value })}
          />
        </Field>
        <Field label="Qualified referrals needed">
          <input
            className={inputCls}
            type="number"
            value={form.required_referrals}
            onChange={(e) => setForm({ ...form, required_referrals: e.target.value })}
          />
        </Field>
        <Field label="Reward type">
          <select
            className={inputCls}
            value={form.reward_discount_type}
            onChange={(e) =>
              setForm({
                ...form,
                reward_discount_type: e.target.value as MilestoneRow["reward_discount_type"],
              })
            }
          >
            {DISCOUNT_TYPES.map((t) => (
              <option key={t.value} value={t.value}>
                {t.label}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Reward value">
          <input
            className={inputCls}
            type="number"
            value={form.reward_discount_value}
            onChange={(e) => setForm({ ...form, reward_discount_value: e.target.value })}
          />
        </Field>
        <Field label="Max discount (₹)">
          <input
            className={inputCls}
            type="number"
            value={form.reward_max_discount}
            onChange={(e) => setForm({ ...form, reward_max_discount: e.target.value })}
          />
        </Field>
        <Field label="Min order (₹)">
          <input
            className={inputCls}
            type="number"
            value={form.reward_min_order_amount}
            onChange={(e) => setForm({ ...form, reward_min_order_amount: e.target.value })}
          />
        </Field>
        <Field label="Validity (days)">
          <input
            className={inputCls}
            type="number"
            value={form.reward_validity_days}
            onChange={(e) => setForm({ ...form, reward_validity_days: e.target.value })}
          />
        </Field>
        <Field label="Description">
          <input
            className={inputCls}
            value={form.description ?? ""}
            onChange={(e) => setForm({ ...form, description: e.target.value })}
          />
        </Field>
      </div>
      <div className="flex justify-end gap-2 pt-5">
        <button className={ghostBtn} onClick={onClose}>
          Cancel
        </button>
        <button className={primaryBtn} disabled={mut.isPending} onClick={() => mut.mutate()}>
          {mut.isPending ? "Saving…" : "Save"}
        </button>
      </div>
    </Modal>
  );
}

function MilestoneAwardsModal({
  milestone,
  onClose,
}: {
  milestone: MilestoneRow;
  onClose: () => void;
}) {
  const fetchRows = useServerFn(listMilestoneAwards);
  const { data = [], isLoading } = useQuery({
    queryKey: ["offers", "milestone-awards", milestone.id],
    queryFn: () => fetchRows({ data: { programId: milestone.id } }),
  });

  return (
    <Modal title={`${milestone.name} · earners`} onClose={onClose}>
      {isLoading && <p className="text-[13px] text-muted-foreground py-6">Loading…</p>}
      {!isLoading && data.length === 0 && (
        <p className="text-[13px] text-muted-foreground py-6">Nobody has earned this yet.</p>
      )}
      <div className="divide-y divide-border">
        {data.map((a) => (
          <div key={a.id} className="py-3 flex items-center justify-between gap-4 text-[13px]">
            <div className="min-w-0">
              <p className="font-semibold truncate">{a.user_name ?? "—"}</p>
              <p className="text-[12px] text-muted-foreground truncate">{(formatPhone(a.user_phone) || "")}</p>
            </div>
            <div className="text-right shrink-0">
              <p className="font-bold">{a.coupon_code ?? "—"}</p>
              <p className="text-[11px] text-muted-foreground">
                {a.referrals_at_award} referrals · {fmtDate(a.created_at)}
              </p>
            </div>
          </div>
        ))}
      </div>
    </Modal>
  );
}

/* --------------------------------------------------------------- campaigns */

export function CampaignsTab({
  canWrite,
  role,
  city,
}: {
  canWrite: boolean;
  role: string | null;
  city: string | null;
}) {
  const showCity = useShowCity();
  const qc = useQueryClient();
  const [editing, setEditing] = useState<CampaignRow | "new" | null>(null);
  const [detail, setDetail] = useState<CampaignRow | null>(null);
  const [confirmSend, setConfirmSend] = useState<CampaignRow | null>(null);
  const [channel, setChannel] = useState<"all" | "push" | "whatsapp">("all");
  const [pickChannel, setPickChannel] = useState(false);
  const [waCompose, setWaCompose] = useState(false);
  const [waDetail, setWaDetail] = useState<WaBroadcastRow | null>(null);
  const waAllowed = role === "super_admin" || role === "ops_manager";
  const { rows: waRows, isLoading: waLoading } = useWaBroadcasts(waAllowed, canWrite);

  const fetchList = useServerFn(listCampaigns);
  const send = useServerFn(sendCampaign);

  const { data = [], isLoading } = useQuery({
    queryKey: ["offers", "campaigns"],
    queryFn: () => fetchList(),
  });

  const sendMut = useMutation({
    mutationFn: (id: string) => send({ data: { id } }),
    onSuccess: (r) => {
      toast.success(`Campaign sent to ${r.sent} customers`);
      qc.invalidateQueries({ queryKey: ["offers", "campaigns"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const [failFor, setFailFor] = useState<CampaignRow | null>(null);
  const [testFor, setTestFor] = useState<CampaignRow | null>(null);
  const save = useServerFn(saveCampaign);
  const dupMut = useMutation({
    mutationFn: (c: CampaignRow) =>
      save({
        data: {
          id: null,
          title: `${c.title} (copy)`,
          body: c.body,
          image_url: c.image_url,
          deep_link: c.deep_link,
          audience: c.audience,
          show_in_offers: c.show_in_offers,
          target_user_ids: c.target_user_ids,
        },
      }),
    onSuccess: () => {
      toast.success("Campaign duplicated as a draft");
      qc.invalidateQueries({ queryKey: ["offers", "campaigns"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  type Merged = { kind: "push"; at: string; row: CampaignRow } | { kind: "wa"; at: string; row: WaBroadcastRow };
  const merged: Merged[] = [
    ...(channel === "whatsapp" ? [] : data.map((row) => ({ kind: "push" as const, at: row.sent_at ?? row.created_at ?? "", row }))),
    ...(channel === "push" || !waAllowed ? [] : waRows.map((row) => ({ kind: "wa" as const, at: row.created_at, row }))),
  ].sort((x, y) => (x.at < y.at ? 1 : x.at > y.at ? -1 : 0));

  return (
    <div className="space-y-4">
      <FilterBar
        count={
          <div className="flex items-center gap-3">
            <span className="text-[13px] text-muted-foreground">{countLabel(merged.length, "campaign")}</span>
            <div className="flex gap-1">
              {([["all", "All"], ["push", "Push"], ...(waAllowed ? [["whatsapp", "WhatsApp"]] : [])] as ["all" | "push" | "whatsapp", string][]).map(([k, l]) => (
                <button key={k} onClick={() => setChannel(k)}
                  className={`h-8 px-3 rounded-full text-[12px] font-semibold border ${channel === k ? "bg-primary text-primary-foreground border-primary" : "border-border text-muted-foreground"}`}>
                  {l}
                </button>
              ))}
            </div>
            {canWrite && (
              <button className={primaryBtn} onClick={() => (waAllowed ? setPickChannel(true) : setEditing("new"))}>
                <Plus size={16} /> New campaign
              </button>
            )}
          </div>
        }
      >
        <p className="text-[12px] text-muted-foreground">
          {role === "ops_manager" ? `Only ${city ?? "your city"}.` : "Sent immediately."}
        </p>
      </FilterBar>

      <div className={tableCls.wrap}>
        <div className={tableCls.scroll}>
          <table className={`${tableCls.table} min-w-[920px]`}>
            <thead className={tableCls.thead}>
              <tr>
                <th className={tableCls.th}>Campaign</th>
                <th className={tableCls.th}>Channel</th>
                <th className={tableCls.th}>Audience</th>
                <th className={tableCls.th}>Sent on</th>
                <th className={`${tableCls.th} text-right`}>Sent</th>
                <th className={`${tableCls.th} text-right`}>Failed</th>
                <th className={tableCls.th}></th>
              </tr>
            </thead>
            <tbody>
              {(isLoading || (waAllowed && waLoading)) && merged.length === 0 && (
                <tr><td colSpan={7} className="text-center py-10 text-muted-foreground">Loading…</td></tr>
              )}
              {!isLoading && !waLoading && merged.length === 0 && (
                <tr><td colSpan={7} className="text-center py-10 text-muted-foreground">No campaigns yet.</td></tr>
              )}
              {merged.map((m) => {
                if (m.kind === "wa") {
                  const w = m.row;
                  return (
                    <tr key={`wa-${w.id}`} className={tableCls.tr} onClick={() => setWaDetail(w)}>
                      <td className={`${tableCls.td} max-w-[360px]`}>
                        <p className="font-bold truncate">{w.campaign_name}{w.is_test && <span className="ml-2 text-[11px] font-normal text-muted-foreground">Test</span>}</p>
                        <p className="text-[12px] text-muted-foreground truncate">{w.link_code ? `badiyos.com/go/${w.link_code}` : "AiSensy template"}</p>
                      </td>
                      <td className={tableCls.td}><StatusPill status="completed" label="WHATSAPP" /></td>
                      <td className={tableCls.td}>{w.total} numbers</td>
                      <td className={tableCls.td}>
                        {w.status === "done" ? fmtDate(w.created_at) : <StatusPill status="pending" label="Sending" />}
                      </td>
                      <td className={`${tableCls.td} text-right font-semibold`}>{w.sent}</td>
                      <td className={`${tableCls.td} text-right`}>
                        {w.failed > 0 ? <span className="font-semibold text-destructive">{w.failed}</span> : "0"}
                      </td>
                      <td className={`${tableCls.td} text-right`} onClick={(e) => e.stopPropagation()}>
                        <div className="flex justify-end gap-2 items-center">
                          <DropdownMenu>
                            <DropdownMenuTrigger className="h-8 w-8 inline-flex items-center justify-center rounded-[10px] hover:bg-muted">
                              <MoreHorizontal size={16} />
                            </DropdownMenuTrigger>
                            <DropdownMenuContent align="end">
                              <DropdownMenuItem onClick={() => setWaDetail(w)}>View</DropdownMenuItem>
                            </DropdownMenuContent>
                          </DropdownMenu>
                        </div>
                      </td>
                    </tr>
                  );
                }
                const c = m.row;
                const total = c.delivered + c.failed;
                const pct = total ? Math.round((c.failed / total) * 100) : 0;
                const sent = c.status === "sent";
                return (
                  <tr key={c.id} className={tableCls.tr} onClick={() => setDetail(c)}>
                    <td className={`${tableCls.td} max-w-[360px]`}>
                      <p className="font-bold truncate">{c.title}</p>
                      <p className="text-[12px] text-muted-foreground truncate">{c.body}</p>
                      {showCity && <p className="text-[11px] font-normal text-muted-foreground"><CityName id={(c as { city_id?: string | null }).city_id} /></p>}
                    </td>
                    <td className={tableCls.td}><StatusPill status="confirmed" label="Push" /></td>
                    <td className={tableCls.td}>{audienceLabel(c)}</td>
                    <td className={tableCls.td}>
                      {sent ? fmtDate(c.sent_at) : <StatusPill status="pending" label="Draft" />}
                    </td>
                    <td className={`${tableCls.td} text-right font-semibold`}>{sent ? c.delivered : "—"}</td>
                    <td className={`${tableCls.td} text-right`}>
                      {sent && c.failed > 0 ? (
                        <button
                          className="font-semibold text-destructive hover:underline"
                          onClick={(e) => { e.stopPropagation(); setFailFor(c); }}
                        >
                          {c.failed} ({pct}%)
                        </button>
                      ) : sent ? "0" : "—"}
                    </td>
                    <td className={`${tableCls.td} text-right`} onClick={(e) => e.stopPropagation()}>
                      <div className="flex justify-end gap-2 items-center">
                        {canWrite && !sent && (
                          <button className={primaryBtn} disabled={sendMut.isPending} onClick={() => setTestFor(c)}>
                            <Send size={14} /> Send
                          </button>
                        )}
                        <DropdownMenu>
                          <DropdownMenuTrigger className="h-8 w-8 inline-flex items-center justify-center rounded-[10px] hover:bg-muted">
                            <MoreHorizontal size={16} />
                          </DropdownMenuTrigger>
                          <DropdownMenuContent align="end">
                            <DropdownMenuItem onClick={() => setDetail(c)}>View</DropdownMenuItem>
                            {canWrite && !sent && (
                              <DropdownMenuItem onClick={() => setEditing(c)}>Edit</DropdownMenuItem>
                            )}
                            {canWrite && (
                              <DropdownMenuItem onClick={() => dupMut.mutate(c)}>Duplicate</DropdownMenuItem>
                            )}
                          </DropdownMenuContent>
                        </DropdownMenu>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {pickChannel && (
        <Modal title="New campaign" onClose={() => setPickChannel(false)}>
          <p className="text-[13px] text-muted-foreground">Choose a channel</p>
          <div className="grid grid-cols-2 gap-3 pt-2">
            <button className={`${ghostBtn} h-16 justify-center text-[14px]`} onClick={() => { setPickChannel(false); setEditing("new"); }}>
              Push
            </button>
            <button className={`${ghostBtn} h-16 justify-center text-[14px]`} onClick={() => { setPickChannel(false); setWaCompose(true); }}>
              WhatsApp
            </button>
          </div>
        </Modal>
      )}
      {waCompose && <WhatsAppComposeModal onClose={() => setWaCompose(false)} />}
      {waDetail && (
        <WhatsAppDrawer row={waRows.find((r) => r.id === waDetail.id) ?? waDetail} canWrite={canWrite} onClose={() => setWaDetail(null)} />
      )}
      {editing && (
        <CampaignModal
          campaign={editing === "new" ? null : editing}
          role={role}
          city={city}
          onClose={() => setEditing(null)}
        />
      )}
      {testFor && (
        <TestSendModal
          campaign={testFor}
          onClose={() => setTestFor(null)}
          onContinue={() => { setConfirmSend(testFor); setTestFor(null); }}
        />
      )}
      {confirmSend && (
        <SendConfirmModal
          campaign={confirmSend}
          pending={sendMut.isPending}
          onClose={() => setConfirmSend(null)}
          onConfirm={() => {
            sendMut.mutate(confirmSend.id);
            setConfirmSend(null);
          }}
        />
      )}
      {detail && <DeliveriesModal campaign={detail} onClose={() => setDetail(null)} />}
      {failFor && <FailureBreakdownModal campaign={failFor} onClose={() => setFailFor(null)} />}
    </div>
  );
}

function failureReason(err: string | null): string {
  const e = (err ?? "").toLowerCase();
  if (!e) return "Unknown";
  if (e.includes("not installed") || e.includes("no registered")) return "App not installed / no registered device";
  if (e.includes("stale") || e.includes("unregistered") || e.includes("not_found") || e.includes("invalid_argument"))
    return "Invalid / expired push token";
  if (e.includes("unsubscrib")) return "Unsubscribed";
  if (e.includes("template")) return "WhatsApp template error";
  if (e.includes("not configured") || e.includes("service account") || e.includes("auth failed")) return "Push service setup error";
  return "Other push error";
}

function FailureBreakdownModal({ campaign, onClose }: { campaign: CampaignRow; onClose: () => void }) {
  const fetchRows = useServerFn(listCampaignDeliveries);
  const { data = [], isLoading } = useQuery({
    queryKey: ["offers", "deliveries", campaign.id],
    queryFn: () => fetchRows({ data: { campaignId: campaign.id } }),
  });
  const failed = data.filter((d) => d.status === "failed");
  const groups = Object.entries(
    failed.reduce<Record<string, number>>((acc, d) => {
      const k = failureReason(d.error);
      acc[k] = (acc[k] ?? 0) + 1;
      return acc;
    }, {}),
  ).sort((a, b) => b[1] - a[1]);
  return (
    <Modal title={`${campaign.title} · why it failed`} onClose={onClose}>
      {isLoading ? (
        <p className="text-[13px] text-muted-foreground py-6">Loading…</p>
      ) : (
        <div className="divide-y divide-border">
          {groups.map(([reason, n]) => (
            <div key={reason} className="py-3 flex items-center justify-between text-[14px]">
              <span>{reason}</span>
              <span className="font-bold">
                {n} <span className="text-muted-foreground font-normal">({Math.round((n / failed.length) * 100)}%)</span>
              </span>
            </div>
          ))}
          {groups.length === 0 && <p className="py-6 text-[13px] text-muted-foreground">No failures.</p>}
        </div>
      )}
    </Modal>
  );
}

function TestSendModal({
  campaign,
  onClose,
  onContinue,
}: {
  campaign: CampaignRow;
  onClose: () => void;
  onContinue: () => void;
}) {
  const test = useServerFn(sendCampaignTest);
  const [phone, setPhone] = useState(() => {
    try { return window.localStorage.getItem("cc_test_phone") ?? ""; } catch { return ""; }
  });
  const [sent, setSent] = useState(false);
  const mut = useMutation({
    mutationFn: () => test({ data: { id: campaign.id, phone } }),
    onSuccess: (r) => {
      try { window.localStorage.setItem("cc_test_phone", phone); } catch { /* ignore */ }
      setSent(true);
      toast.success(`Test sent to ${r.devices} device${r.devices === 1 ? "" : "s"}`);
    },
    onError: (e: Error) => toast.error(e.message),
  });
  return (
    <Modal title="Send test to me" onClose={onClose}>
      <div className="space-y-3">
        <Field label="Your phone (customer app login)">
          <input className={inputCls} value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="10-digit number" />
        </Field>
        <p className="text-[12px] text-muted-foreground">Only this phone gets it, marked [TEST]. Check it looks right, then continue.</p>
      </div>
      <div className="flex justify-end gap-2 pt-5">
        <button className={ghostBtn} disabled={mut.isPending || !phone} onClick={() => mut.mutate()}>
          <Send size={14} /> {sent ? "Send test again" : "Send test"}
        </button>
        <button className={primaryBtn} onClick={onContinue}>
          {sent ? "Looks good — continue" : "Skip test"}
        </button>
      </div>
    </Modal>
  );
}

function CampaignModal({
  campaign,
  role,
  city,
  onClose,
}: {
  campaign: CampaignRow | null;
  role: string | null;
  city: string | null;
  onClose: () => void;
}) {
  const qc = useQueryClient();
  const save = useServerFn(saveCampaign);
  const fetchCities = useServerFn(listCampaignCities);
  const { data: cities = [] } = useQuery({
    queryKey: ["offers", "cities"],
    queryFn: () => fetchCities(),
    staleTime: 5 * 60_000,
  });

  const locked = role === "ops_manager";
  const [form, setForm] = useState({
    title: campaign?.title ?? "",
    body: campaign?.body ?? "",
    image_url: campaign?.image_url ?? "",
    deep_link: campaign?.deep_link ?? "",
    audience: campaign?.audience ?? (locked ? city ?? "" : "all"),
    show_in_offers: campaign?.show_in_offers ?? true,
  });
  const [targets, setTargets] = useState<CampaignCustomer[]>([]);

  const fetchCustomers = useServerFn(searchCampaignCustomers);
  const preselectIds = campaign?.target_user_ids ?? [];
  const { data: preselected } = useQuery({
    queryKey: ["offers", "campaign-targets", campaign?.id ?? "new"],
    queryFn: () => fetchCustomers({ data: { ids: preselectIds } }),
    enabled: preselectIds.length > 0,
  });
  useEffect(() => {
    if (preselected?.length) setTargets(preselected);
  }, [preselected]);


  const mut = useMutation({
    mutationFn: () =>
      save({
        data: {
          id: campaign?.id ?? null,
          title: form.title,
          body: form.body,
          image_url: form.image_url || null,
          deep_link: form.deep_link || null,
          audience: form.audience,
          show_in_offers: form.show_in_offers,
          target_user_ids:
            form.audience === "specific_users" ? targets.map((t) => t.id) : null,
        },
      }),
    onSuccess: () => {
      toast.success(campaign ? "Campaign updated" : "Campaign created");
      qc.invalidateQueries({ queryKey: ["offers", "campaigns"] });
      onClose();
    },
    onError: (e: Error) => toast.error(e.message),
  });

  return (
    <Modal title={campaign ? "Edit campaign" : "New campaign"} onClose={onClose}>
      <div className="space-y-4">
        <Field label="Title">
          <input
            className={inputCls}
            value={form.title}
            onChange={(e) => setForm({ ...form, title: e.target.value })}
          />
        </Field>
        <Field label="Message">
          <textarea
            className={`${inputCls} h-24 py-2`}
            value={form.body}
            onChange={(e) => setForm({ ...form, body: e.target.value })}
          />
        </Field>
        <div className="grid sm:grid-cols-2 gap-4">
          <Field label="Image (optional)">
            <CampaignImageInput
              value={form.image_url ?? ""}
              onChange={(v) => setForm({ ...form, image_url: v })}
            />
          </Field>
          <Field label="Opens in app (tap par kya khulega)">
            <DeepLinkPicker
              value={form.deep_link ?? ""}
              onChange={(v) => setForm({ ...form, deep_link: v })}
            />
          </Field>
          <Field label="Audience">
            <select
              className={inputCls}
              value={form.audience}
              onChange={(e) => setForm({ ...form, audience: e.target.value })}
            >
              {!locked && <option value="all">All customers</option>}
              {!locked && <option value="new_customers">New customers (0 orders)</option>}
              {!locked && (
                <option value="existing_customers">Existing customers (1+ orders)</option>
              )}
              {(locked ? cities.filter((c) => c === city) : cities).map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
              <option value="specific_users">Specific customers</option>
            </select>
          </Field>
          <Field label="Show in customer Offers tab">
            <label className="flex items-center gap-2 h-10 text-[13px]">
              <input
                type="checkbox"
                checked={form.show_in_offers}
                onChange={(e) => setForm({ ...form, show_in_offers: e.target.checked })}
              />
              Publish in Offers
            </label>
          </Field>
        </div>

        {form.audience === "specific_users" && (
          <CustomerPicker selected={targets} onChange={setTargets} />
        )}
      </div>

      <div className="flex justify-end gap-2 pt-5">
        <button className={ghostBtn} onClick={onClose}>
          Cancel
        </button>
        <button className={primaryBtn} disabled={mut.isPending} onClick={() => mut.mutate()}>
          {mut.isPending ? "Saving…" : "Save"}
        </button>
      </div>
    </Modal>
  );
}

function CustomerPicker({
  selected,
  onChange,
}: {
  selected: CampaignCustomer[];
  onChange: (rows: CampaignCustomer[]) => void;
}) {
  const fetchCustomers = useServerFn(searchCampaignCustomers);
  const [term, setTerm] = useState("");
  const [debounced, setDebounced] = useState("");

  useEffect(() => {
    const t = setTimeout(() => setDebounced(term.trim()), 300);
    return () => clearTimeout(t);
  }, [term]);

  const { data: results = [], isFetching } = useQuery({
    queryKey: ["offers", "customer-search", debounced],
    queryFn: () => fetchCustomers({ data: { search: debounced } }),
    enabled: debounced.length >= 2,
  });

  const selectedIds = new Set(selected.map((s) => s.id));

  return (
    <div className="space-y-3 border border-border rounded-[14px] p-4">
      <div>
        <p className={labelCls}>Select customers</p>
        <input
          className={`${inputCls} mt-1`}
          placeholder="Search by name or phone number"
          value={term}
          onChange={(e) => setTerm(e.target.value)}
        />
      </div>

      {debounced.length >= 2 && (
        <div className="max-h-48 overflow-y-auto divide-y divide-border border border-border rounded-[12px]">
          {isFetching && <p className="text-[12px] text-muted-foreground p-3">Searching…</p>}
          {!isFetching && results.length === 0 && (
            <p className="text-[12px] text-muted-foreground p-3">No customer found.</p>
          )}
          {results.map((r) => (
            <button
              key={r.id}
              type="button"
              disabled={selectedIds.has(r.id)}
              onClick={() => onChange([...selected, r])}
              className="w-full text-left px-3 py-2 text-[13px] hover:bg-muted disabled:opacity-50 flex items-center justify-between gap-3"
            >
              <span className="min-w-0">
                <span className="font-semibold">{r.full_name ?? "—"}</span>
                <span className="text-[12px] text-muted-foreground"> · {(formatPhone(r.phone) || "—")}</span>
                {r.city && <span className="text-[12px] text-muted-foreground"> · {r.city}</span>}
              </span>
              <span
                className={`text-[11px] font-bold uppercase ${
                  r.has_app ? "text-primary" : "text-muted-foreground"
                }`}
              >
                {r.has_app ? "App" : "No app"}
              </span>
            </button>
          ))}
        </div>
      )}

      <div className="flex flex-wrap gap-2">
        {selected.length === 0 && (
          <p className="text-[12px] text-muted-foreground">Nobody selected yet.</p>
        )}
        {selected.map((s) => (
          <span
            key={s.id}
            className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-full text-[12px] font-semibold ${
              s.has_app ? "bg-primary/10 text-primary" : "bg-muted text-muted-foreground"
            }`}
          >
            {s.full_name ?? s.phone ?? "Customer"}
            <button
              type="button"
              onClick={() => onChange(selected.filter((x) => x.id !== s.id))}
              aria-label="Remove"
            >
              <X size={12} />
            </button>
          </span>
        ))}
      </div>
      {selected.length > 0 && (
        <p className="text-[12px] text-muted-foreground">
          {selected.length} selected · {selected.filter((s) => s.has_app).length} can receive the
          notification.
        </p>
      )}
    </div>
  );
}

function SendConfirmModal({
  campaign,
  pending,
  onClose,
  onConfirm,
}: {
  campaign: CampaignRow;
  pending: boolean;
  onClose: () => void;
  onConfirm: () => void;
}) {
  const preview = useServerFn(previewCampaignAudience);
  const { data, isLoading } = useQuery({
    queryKey: ["offers", "audience", campaign.id, campaign.audience],
    queryFn: () =>
      preview({
        data: {
          audience: campaign.audience,
          targetUserIds: campaign.target_user_ids ?? null,
        },
      }),
  });

  return (
    <Modal title="Send this campaign?" onClose={onClose}>
      <div className="space-y-3 text-[13px]">
        <p className="text-muted-foreground">
          This sends an app notification to{" "}
          <strong className="text-foreground">
            {campaign.audience === "all"
              ? "customers in all cities"
              : campaign.audience === "specific_users"
                ? audienceLabel(campaign)
                : `customers in ${campaign.audience}`}
          </strong>
          . It cannot be undone or edited afterwards.
        </p>
        {isLoading ? (
          <p className="text-muted-foreground">Checking audience…</p>
        ) : (
          data && (
            <div className="grid grid-cols-3 gap-3 text-center">
              {[
                { l: "Customers", v: data.total },
                { l: "Can receive", v: data.reachable },
                { l: "No app", v: data.unreachable },
              ].map((c) => (
                <div key={c.l} className="border border-border rounded-[14px] py-3">
                  <p className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                    {c.l}
                  </p>
                  <p className="text-[20px] font-bold">{c.v}</p>
                </div>
              ))}
            </div>
          )
        )}
        <p className="text-[12px] text-muted-foreground">
          Customers without the app installed are marked failed — they get nothing.
        </p>
      </div>
      <div className="flex justify-end gap-2 pt-5">
        <button className={ghostBtn} onClick={onClose}>
          Cancel
        </button>
        <button className={primaryBtn} disabled={pending} onClick={onConfirm}>
          <Send size={14} /> Send now
        </button>
      </div>
    </Modal>
  );
}

function DeliveriesModal({
  campaign,
  onClose,
}: {
  campaign: CampaignRow;
  onClose: () => void;
}) {
  const fetchRows = useServerFn(listCampaignDeliveries);
  const { data = [], isLoading } = useQuery({
    queryKey: ["offers", "deliveries", campaign.id],
    queryFn: () => fetchRows({ data: { campaignId: campaign.id } }),
    refetchInterval: 5000,
  });

  const counts = data.reduce(
    (acc, d) => {
      const k = d.status === "delivered" ? "delivered" : d.status === "failed" ? "failed" : "queued";
      acc[k] += 1;
      return acc;
    },
    { delivered: 0, failed: 0, queued: 0 },
  );

  const exportCsv = () => {
    const rows = [
      ["Name", "Phone", "Status", "Reason"],
      ...data.map((d) => [d.user_name ?? "", d.user_phone ?? "", d.status, d.error ?? ""]),
    ];
    const csv = rows.map((r) => r.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(",")).join("\n");
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = `campaign-${campaign.id}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <Modal title={`${campaign.title} · delivery`} onClose={onClose}>
      <div className="flex items-center justify-between gap-3 pb-3">
        <p className="text-[13px] text-muted-foreground">
          {campaign.status === "sent"
            ? `Sent ${fmtDate(campaign.sent_at)} · ${counts.delivered} delivered · ${counts.failed} failed${
                counts.queued ? ` · ${counts.queued} still sending` : ""
              }`
            : "Not sent yet."}
        </p>
        {data.length > 0 && (
          <button className={ghostBtn} onClick={exportCsv}>
            Export CSV
          </button>
        )}
      </div>
      <p className="text-[12px] text-muted-foreground pb-3">
        &ldquo;Delivered&rdquo; means Google accepted the notification for that phone.
      </p>
      {isLoading && <p className="text-[13px] text-muted-foreground py-6">Loading…</p>}
      <div className="divide-y divide-border max-h-[50vh] overflow-y-auto">
        {data.map((d) => (
          <div key={d.id} className="py-3 flex items-center justify-between gap-4 text-[13px]">
            <div className="min-w-0">
              <p className="font-semibold truncate">{d.user_name ?? "—"}</p>
              <p className="text-[12px] text-muted-foreground truncate">{(formatPhone(d.user_phone) || "")}</p>
            </div>
            <div className="text-right shrink-0 max-w-[55%]">
              <span
                className={`inline-flex px-2.5 py-1 rounded-full text-[11px] font-bold uppercase ${
                  d.status === "failed"
                    ? "bg-destructive/10 text-destructive"
                    : d.status === "delivered"
                      ? "bg-primary/10 text-primary"
                      : "bg-amber-100 text-amber-800"
                }`}
              >
                {d.status}
              </span>
              {d.error && (
                <p className="text-[11px] text-muted-foreground mt-1 break-words">{d.error}</p>
              )}
            </div>
          </div>
        ))}
      </div>
    </Modal>
  );
}

/* ------------------------------------------------------------------- shared */

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="block space-y-1.5">
      <span className={labelCls}>{label}</span>
      {children}
    </label>
  );
}

function Modal({
  title,
  onClose,
  children,
}: {
  title: string;
  onClose: () => void;
  children: React.ReactNode;
}) {
  return (
    <div className="fixed inset-0 z-50 bg-black/40 flex items-start justify-center p-4 overflow-y-auto">
      <div className="bg-card border border-border rounded-[18px] w-full max-w-[720px] my-8 p-6">
        <div className="flex items-center justify-between gap-4 pb-4">
          <h2 className="text-[17px] font-bold text-foreground">{title}</h2>
          <button onClick={onClose} className="text-muted-foreground hover:text-foreground">
            <X size={18} />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

const DEEP_LINK_TABS: { value: string; label: string }[] = [
  { value: "offers", label: "Offers tab" },
  { value: "home", label: "Home" },
  { value: "store", label: "Store home" },
  { value: "food", label: "Food home" },
  { value: "parcel", label: "Parcel / Courier" },
  { value: "bookings", label: "My bookings" },
  { value: "refer-earn", label: "Refer & Earn" },
  { value: "wallet", label: "Wallet / Coins" },
];

function DeepLinkPicker({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const ccVisibility = useCCVisibility();
  const fetchList = useServerFn(listCoupons);
  const fetchStores = useServerFn(listCampaignStores);
  const { data: coupons = [] } = useQuery({
    queryKey: ["offers", "coupons"],
    queryFn: () => fetchList(),
  });
  const { data: stores = [] } = useQuery({
    queryKey: ["offers", "campaign-stores"],
    queryFn: () => fetchStores(),
  });
  const isOffer = value.startsWith("offer:");
  const isStore = value.startsWith("store:");
  const isTab = !value || (!isStore && DEEP_LINK_TABS.some((t) => t.value === value));
  const mode = isOffer ? "__offer" : isStore ? "__store" : isTab ? value || "offers" : "__custom";
  return (
    <div className="space-y-2">
      <select
        className={inputCls}
        value={mode}
        onChange={(e) => {
          const v = e.target.value;
          if (v === "__offer") onChange("offer:");
          else if (v === "__store") onChange("store:");
          else if (v === "__custom") onChange("custom");
          else onChange(v);
        }}
      >
        {DEEP_LINK_TABS.filter(t => ccVisibility.isVisible(t.value)).map((t) => (
          <option key={t.value} value={t.value}>
            {t.label}
          </option>
        ))}
        <option value="__offer">Specific offer / coupon</option>
        {(ccVisibility.isVisible("store") || ccVisibility.isVisible("food")) && <option value="__store">Specific store</option>}
        <option value="__custom">Custom link</option>
      </select>
      {mode === "__store" && (
        <select
          className={inputCls}
          value={value.slice(6)}
          onChange={(e) => onChange(`store:${e.target.value}`)}
        >
          <option value="">Select store…</option>
          {stores.filter(s => ccVisibility.isVisible(s.service_type === "food" ? "food" : "store")).map((s) => (
            <option key={s.id} value={s.id}>
              {s.store_name}
              {s.service_type ? ` (${s.service_type})` : ""}
            </option>
          ))}
        </select>
      )}
      {mode === "__offer" && (
        <select
          className={inputCls}
          value={value.slice(6)}
          onChange={(e) => onChange(`offer:${e.target.value}`)}
        >
          <option value="">Select coupon…</option>
          {(coupons as { id: string; code: string; title: string; is_active: boolean }[])
            .filter((c) => c.is_active)
            .map((c) => (
              <option key={c.id} value={c.code}>
                {c.code} — {c.title}
              </option>
            ))}
        </select>
      )}
      {mode === "__custom" && (
        <input
          className={inputCls}
          placeholder="route name"
          value={value}
          onChange={(e) => onChange(e.target.value)}
        />
      )}
    </div>
  );
}

export function useOffersAccess() {
  const fetchAccess = useServerFn(getOffersAccess);
  return useQuery({ queryKey: ["offers", "access"], queryFn: () => fetchAccess(), staleTime: 60_000 }).data;
}

/** Growth → Campaigns. */
export function CampaignsPage() {
  const access = useOffersAccess();
  return <CampaignsTab canWrite={access?.canWrite ?? false} role={access?.role ?? null} city={access?.city ?? null} />;
}

function CampaignImageInput({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const [busy, setBusy] = useState(false);
  async function upload(file: File) {
    if (!/^image\/(jpeg|png|webp)$/.test(file.type)) return toast.error("Use a JPG, PNG or WebP image");
    if (file.size > 1024 * 1024) return toast.error("Image must be under 1 MB for notifications");
    setBusy(true);
    try {
      const { supabase } = await import("@/integrations/supabase/client");
      const { CATALOG_BUCKET, catalogImageUrl } = await import("@/lib/catalog-images");
      const ext = file.name.split(".").pop()?.toLowerCase() || "jpg";
      const path = `campaigns/${crypto.randomUUID()}.${ext}`;
      const { error } = await supabase.storage.from(CATALOG_BUCKET).upload(path, file, { upsert: false, contentType: file.type });
      if (error) throw error;
      onChange(catalogImageUrl(path) ?? "");
      toast.success("Image uploaded");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Upload failed");
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="space-y-2">
      <div className="flex items-center gap-2">
        <label className="inline-flex items-center gap-1 h-10 px-3 rounded-md border border-border text-[13px] cursor-pointer hover:bg-muted shrink-0">
          {busy ? "Uploading…" : "Upload image"}
          <input type="file" accept="image/jpeg,image/png,image/webp" className="hidden" disabled={busy}
            onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) upload(f); }} />
        </label>
        {value && (
          <button type="button" className="text-[12px] text-destructive" onClick={() => onChange("")}>Remove</button>
        )}
      </div>
      <p className="text-[11px] text-muted-foreground">Best size: 1024 × 512 px (2:1, wide). JPG, PNG or WebP, under 1 MB. Keep text in the centre.</p>
      <input className={inputCls} placeholder="…or paste image URL" value={value} onChange={(e) => onChange(e.target.value)} />
      {value && <img src={value} alt="" className="h-20 rounded-md border border-border object-cover" />}
    </div>
  );
}
