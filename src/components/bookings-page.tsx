import { useCCVisibility } from "@/lib/use-cc-visibility";
import { CityName, useShowCity } from "@/lib/city-scope";
import { DateInput } from "@/components/date-input";
import { ExpertRatingPill } from "@/components/expert-rating";
import { useEffect, useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { ChevronLeft, ChevronRight, Package, Search, X } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import {
  BOOKING_STATUSES,
  listBookings,
  listZoneOptions,
  type BookingRow,
  type BookingStatus,
} from "@/lib/bookings.functions";
import { listCourierOrders, type CourierOrderRow } from "@/lib/courier.functions";
import { OrderDetail } from "@/components/courier-page";
import { ServiceTimerPill } from "@/components/service-timer";
import {
  useSortFilter,
  SortFilterHeader,
  SortFilterReset,
} from "@/components/table-sort-filter";


type StaffRole = "super_admin" | "ops_manager" | "area_partner" | "finance";

const PAGE_SIZE = 25;

const STATUS_STYLES: Record<BookingStatus, string> = {
  confirmed: "bg-blue-50 text-blue-700",
  accepted: "bg-primary-tint text-primary",
  expert_assigned: "bg-amber-50 text-amber-700",
  on_the_way: "bg-amber-50 text-amber-700",
  arrived: "bg-amber-50 text-amber-700",
  in_progress: "bg-indigo-50 text-indigo-700",
  completed: "bg-emerald-50 text-emerald-700",
  cancelled: "bg-muted text-muted-foreground",
  rejected: "bg-red-50 text-red-700",
};

const PAYMENT_STYLES: Record<string, string> = {
  paid: "bg-emerald-50 text-emerald-700",
  refunded: "bg-amber-50 text-amber-700",
  unpaid: "bg-muted text-muted-foreground",
};

function fmtDuration(mins: number) {
  if (mins >= 60 && mins % 60 === 0) return `${mins / 60}hr`;
  if (mins > 60) return `${Math.floor(mins / 60)}hr ${mins % 60}m`;
  return `${mins}m`;
}

function fmtDateTime(iso: string) {

  const d = new Date(iso);
  return d.toLocaleString("en-GB", { day: "2-digit", month: "2-digit", year: "numeric", hour: "numeric", minute: "2-digit", hour12: true, timeZone: "Asia/Kolkata" });
}

export type BookingsInitialFilters = {
  status?: string;
  from?: string;
  to?: string;
};

export function BookingsPage({
  role,
  onSelect,
  initialFilters,
  cleanKind = null,
}: {
  cleanKind?: "maid" | "wash" | "solar" | null;
  role: StaffRole | null;
  onSelect?: (bookingId: string) => void;
  initialFilters?: BookingsInitialFilters;
}) {
  const ccVisibility = useCCVisibility();
  const visibleGroups = ["clean", "wash", "solar"].filter(ccVisibility.isVisible);
  const [status, setStatus] = useState<string>(initialFilters?.status ?? "");
  const [rating, setRating] = useState<string>("");
  const [zoneId, setZoneId] = useState<string>("");
  const [from, setFrom] = useState<string>(initialFilters?.from ?? "");
  const [to, setTo] = useState<string>(initialFilters?.to ?? "");
  const [page, setPage] = useState<number>(1);
  const [includeDeleted, setIncludeDeleted] = useState<boolean>(false);
  const [orderType, setOrderType] = useState<"all" | "service" | "courier">(cleanKind ? "service" : "all");
  const [openCourier, setOpenCourier] = useState<CourierOrderRow | null>(null);
  const [searchInput, setSearchInput] = useState<string>("");
  const [search, setSearch] = useState<string>("");

  // Debounce the search box so typing does not fire a query per keystroke.
  useEffect(() => {
    const t = setTimeout(() => {
      setSearch(searchInput.trim());
      setPage(1);
    }, 350);
    return () => clearTimeout(t);
  }, [searchInput]);

  const fetchBookings = useServerFn(listBookings);
  const fetchZones = useServerFn(listZoneOptions);
  const fetchCourier = useServerFn(listCourierOrders);

  const { data: zones = [] } = useQuery({
    queryKey: ["bookings", "zone-options"],
    queryFn: () => fetchZones(),
    staleTime: 60_000,
  });

  const filters = useMemo(() => {
    const activePreset = status === "active";
    return {
      status: activePreset ? null : status || null,
      statuses: activePreset
        ? ["expert_assigned", "on_the_way", "arrived", "in_progress"]
        : null,
      zoneId: zoneId || null,
      from: from || null,
      to: to || null,
      page,
      pageSize: PAGE_SIZE,
      includeDeleted: includeDeleted && role === "super_admin",
      search: search || null,
      cleanKind,
      visibleGroups,
      rating: rating || null,
    };
  }, [status, zoneId, from, to, page, includeDeleted, role, search, cleanKind, rating, ccVisibility.isVisible]);

  const queryClient = useQueryClient();
  const { data, isLoading, isError } = useQuery({
    queryKey: ["bookings", "list", filters],
    queryFn: () => fetchBookings({ data: filters }),
    staleTime: 15_000,
    enabled: orderType !== "courier",
  });

  const canSeeCourier = ccVisibility.isVisible("courier") && (role === "super_admin" || role === "ops_manager");
  useEffect(() => {
    if ((orderType === "courier" && !canSeeCourier) || (orderType === "service" && !ccVisibility.isVisible("clean_parent"))) setOrderType("all");
  }, [orderType, canSeeCourier, ccVisibility.isVisible]);
  const { data: courierAll } = useQuery({
    queryKey: ["bookings", "courier-list"],
    queryFn: () => fetchCourier({ data: { status: null, search: null } }),
    enabled: canSeeCourier && orderType !== "service",
    staleTime: 15_000,
  });

  // Realtime: any change to bookings or parcel orders invalidates the list.
  useEffect(() => {
    const channel = supabase
      .channel("bookings-list")
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "bookings" },
        () => queryClient.invalidateQueries({ queryKey: ["bookings", "list"] }),
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "courier_orders" },
        () =>
          queryClient.invalidateQueries({ queryKey: ["bookings", "courier-list"] }),
      )
      .subscribe();
    return () => {
      supabase.removeChannel(channel);
    };
  }, [queryClient]);

  const pageRows = orderType === "courier" ? [] : (data?.rows ?? []);
  const total = orderType === "courier" ? 0 : (data?.total ?? 0);
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));

  const sf = useSortFilter(pageRows, [
    { key: "customer", label: "Customer", value: (r: BookingRow) => r.customerName },
    {
      key: "service",
      label: "Service / Slot",
      value: (r: BookingRow) => r.serviceLabel ?? "—",
    },
    { key: "zone", label: "Zone", value: (r: BookingRow) => r.zoneName ?? "—" },
    {
      key: "expert",
      label: "Expert",
      value: (r: BookingRow) => r.assignedExpertName ?? "Unassigned",
    },
    { key: "status", label: "Status", value: (r: BookingRow) => r.status },
    { key: "payment", label: "Payment", value: (r: BookingRow) => r.paymentStatus },
    {
      key: "placed",
      label: "Placed",
      value: (r: BookingRow) => r.createdAt ?? "",
      filterable: false,
    },
  ]);
  const rows = sf.rows;

  // Parcel orders are listed alongside services (first page only, date-filtered).
  const courierRows = useMemo(() => {
    if (orderType === "service" || !canSeeCourier) return [];
    if (orderType === "all" && page > 1) return [];
    // Parcel orders are not zone-tagged, so a zone filter excludes them.
    if (zoneId) return [];
    const fromMs = from ? new Date(`${from}T00:00:00`).getTime() : null;
    const toMs = to ? new Date(`${to}T23:59:59`).getTime() : null;
    // Map the booking-status filter onto courier statuses.
    const statusMap: Record<string, string[]> = {
      active: ["SEARCHING", "ASSIGNED", "DRIVER_ASSIGNED", "ARRIVED_PICKUP", "PICKED_UP", "IN_TRANSIT", "FAILED_DELIVERY"],
      completed: ["DELIVERED", "COMPLETED"],
      cancelled: ["CANCELLED"],
    };
    const wanted = status ? (statusMap[status] ?? null) : null;
    const q = search.trim().toLowerCase();
    return (courierAll ?? []).filter((o) => {
      if (status && !wanted) return false; // service-only statuses (confirmed etc.) have no parcel equivalent
      if (wanted && !wanted.includes(o.status)) return false;
      if (
        q &&
        !(o.customerName ?? "").toLowerCase().includes(q) &&
        !(o.riderName ?? "").toLowerCase().includes(q) &&
        !(o.order_code ?? "").toLowerCase().includes(q)
      )
        return false;
      const t = new Date(o.created_at).getTime();
      if (fromMs != null && t < fromMs) return false;
      if (toMs != null && t > toMs) return false;
      return true;
    });
  }, [courierAll, orderType, page, from, to, status, zoneId, canSeeCourier, search]);


  function updateFilter(fn: () => void) {
    fn();
    setPage(1);
  }

  const showZoneFilter = role !== "area_partner";

  return (
    <div className="space-y-6">
      <div className="bg-card border border-border rounded-[18px] p-4 flex flex-wrap items-end gap-3">
        <div className="flex flex-col gap-1">
          <label className="text-[11px] font-bold uppercase tracking-wide text-muted-foreground">
            Search
          </label>
          <div className="relative">
            <Search
              size={14}
              className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground pointer-events-none"
            />
            <input
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Customer or expert (name / phone)…"
              className="h-10 pl-8 pr-8 rounded-[12px] border border-border bg-card text-[13px] min-w-[230px] w-full sm:w-auto"
            />
            {searchInput && (
              <button
                onClick={() => setSearchInput("")}
                className="absolute right-2 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                aria-label="Clear search"
              >
                <X size={14} />
              </button>
            )}
          </div>
        </div>
        {canSeeCourier && !cleanKind && (
          <div className="flex flex-col gap-1">
            <label className="text-[11px] font-bold uppercase tracking-wide text-muted-foreground">
              Type
            </label>
            <select
              value={orderType}
              onChange={(e) =>
                updateFilter(() =>
                  setOrderType(e.target.value as "all" | "service" | "courier"),
                )
              }
              className="h-10 px-3 rounded-[12px] border border-border bg-card text-[13px] min-w-[150px]"
            >
              <option value="all">All orders</option>
              {ccVisibility.isVisible("clean_parent") && <option value="service">Services only</option>}
              <option value="courier">Parcel delivery only</option>
            </select>
          </div>
        )}
        <div className="flex flex-col gap-1">

          <label className="text-[11px] font-bold uppercase tracking-wide text-muted-foreground">
            Status
          </label>
          <select
            value={status}
            onChange={(e) => updateFilter(() => setStatus(e.target.value))}
            className="h-10 px-3 rounded-[12px] border border-border bg-card text-[13px] min-w-[160px]"
          >
            <option value="">All statuses</option>
            <option value="active">Active (assigned + in progress)</option>
            {BOOKING_STATUSES.map((s) => (
              <option key={s} value={s}>
                {s.replace("_", " ")}
              </option>
            ))}
          </select>
        </div>

        <div className="flex flex-col gap-1">
          <label className="text-[11px] font-bold uppercase tracking-wide text-muted-foreground">
            Rating
          </label>
          <select
            value={rating}
            onChange={(e) => updateFilter(() => setRating(e.target.value))}
            className="h-10 px-3 rounded-[12px] border border-border bg-card text-[13px] min-w-[140px]"
          >
            <option value="">All ratings</option>
            <option value="low">Low ratings (1–3★)</option>
            <option value="1">1★</option>
            <option value="2">2★</option>
            <option value="3">3★</option>
            <option value="4">4★</option>
            <option value="5">5★</option>
          </select>
        </div>

        {showZoneFilter && (
          <div className="flex flex-col gap-1">
            <label className="text-[11px] font-bold uppercase tracking-wide text-muted-foreground">
              Zone
            </label>
            <select
              value={zoneId}
              onChange={(e) => updateFilter(() => setZoneId(e.target.value))}
              className="h-10 px-3 rounded-[12px] border border-border bg-card text-[13px] min-w-[180px]"
            >
              <option value="">All zones</option>
              {zones.map((z) => (
                <option key={z.id} value={z.id}>
                  {z.name}
                </option>
              ))}
            </select>
          </div>
        )}

        <div className="flex flex-col gap-1">
          <label className="text-[11px] font-bold uppercase tracking-wide text-muted-foreground">
            From
          </label>
          <DateInput
            
            value={from}
            onChange={(e) => updateFilter(() => setFrom(e.target.value))}
            className="h-10 px-3 rounded-[12px] border border-border bg-card text-[13px]"
          />
        </div>
        <div className="flex flex-col gap-1">
          <label className="text-[11px] font-bold uppercase tracking-wide text-muted-foreground">
            To
          </label>
          <DateInput
            
            value={to}
            onChange={(e) => updateFilter(() => setTo(e.target.value))}
            className="h-10 px-3 rounded-[12px] border border-border bg-card text-[13px]"
          />
        </div>

        {(status || zoneId || from || to || searchInput) && (
          <button
            onClick={() =>
              updateFilter(() => {
                setStatus("");
                setRating("");
                setZoneId("");
                setFrom("");
                setTo("");
                setSearchInput("");
              })
            }
            className="h-10 px-4 rounded-[12px] border border-border text-[13px] font-semibold text-muted-foreground hover:bg-muted"
          >
            Clear
          </button>
        )}

        {role === "super_admin" && (
          <label className="flex items-center gap-2 h-10 px-3 rounded-[12px] border border-border text-[13px] font-semibold text-muted-foreground cursor-pointer select-none">
            <input
              type="checkbox"
              checked={includeDeleted}
              onChange={(e) => updateFilter(() => setIncludeDeleted(e.target.checked))}
              className="accent-primary"
            />
            Show deleted
          </label>
        )}

        <div className="ml-auto text-[12px] text-muted-foreground self-center">
          {isLoading && orderType !== "courier"
            ? "Loading…"
            : `${total + courierRows.length} order${total + courierRows.length === 1 ? "" : "s"}`}
        </div>
      </div>


      <div className="flex justify-end">
        <SortFilterReset api={sf} />
      </div>

      <div className="bg-card border border-border rounded-[18px] overflow-visible">
        <div className="overflow-x-auto overflow-y-visible">
          <table className="w-full text-[13px]">
            <thead className="bg-muted/40 text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
              <tr>
                <th className="text-left px-4 py-3"><SortFilterHeader {...sf.headerProps("customer")} /></th>
                <th className="text-left px-4 py-3"><SortFilterHeader {...sf.headerProps("service")} /></th>
                <th className="text-left px-4 py-3"><SortFilterHeader {...sf.headerProps("zone")} /></th>
                <th className="text-left px-4 py-3"><SortFilterHeader {...sf.headerProps("expert")} /></th>
                <th className="text-left px-4 py-3"><SortFilterHeader {...sf.headerProps("status")} /></th>
                <th className="text-left px-4 py-3"><SortFilterHeader {...sf.headerProps("payment")} /></th>
                <th className="text-left px-4 py-3"><SortFilterHeader {...sf.headerProps("placed")} /></th>
              </tr>
            </thead>
            <tbody>
              {isLoading && orderType !== "courier" && (
                <tr>
                  <td colSpan={7} className="text-center py-10 text-muted-foreground">
                    Loading…
                  </td>
                </tr>
              )}
              {isError && !isLoading && orderType !== "courier" && (
                <tr>
                  <td colSpan={7} className="text-center py-10 text-destructive">
                    Failed to load bookings.
                  </td>
                </tr>
              )}
              {!isLoading &&
                !isError &&
                rows.length === 0 &&
                courierRows.length === 0 && (
                  <tr>
                    <td colSpan={7} className="text-center py-10 text-muted-foreground">
                      No orders match these filters.
                    </td>
                  </tr>
                )}
              {rows.map((r) => (
                <BookingRowItem key={r.id} row={r} onSelect={onSelect} />
              ))}
              {courierRows.map((o) => (
                <CourierRowItem
                  key={o.id}
                  row={o}
                  onSelect={() => setOpenCourier(o)}
                />
              ))}
            </tbody>
          </table>
        </div>

        <div className="flex items-center justify-between px-4 py-3 border-t border-border text-[12px] text-muted-foreground">
          <span>
            Page {page} of {totalPages}
          </span>
          <div className="flex items-center gap-2">
            <button
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              disabled={page <= 1 || isLoading}
              className="h-9 w-9 inline-flex items-center justify-center rounded-[12px] border border-border disabled:opacity-40 hover:bg-muted"
              aria-label="Previous page"
            >
              <ChevronLeft size={16} />
            </button>
            <button
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              disabled={page >= totalPages || isLoading}
              className="h-9 w-9 inline-flex items-center justify-center rounded-[12px] border border-border disabled:opacity-40 hover:bg-muted"
              aria-label="Next page"
            >
              <ChevronRight size={16} />
            </button>
          </div>
        </div>
      </div>

      {openCourier && (
        <OrderDetail
          order={openCourier}
          canWrite={role === "super_admin"}
          onClose={() => setOpenCourier(null)}
          onChanged={() => {
            queryClient.invalidateQueries({ queryKey: ["bookings", "courier-list"] });
            setOpenCourier(null);
          }}
        />
      )}
    </div>
  );
}

function CourierRowItem({
  row,
  onSelect,
}: {
  row: CourierOrderRow;
  onSelect: () => void;
}) {
  const payment =
    row.refund_status === "COMPLETED" || row.refund_status === "completed"
      ? "refunded"
      : row.payment_status === "PAID"
        ? "paid"
        : "unpaid";
  return (
    <tr
      onClick={onSelect}
      className="border-t border-border hover:bg-muted/40 cursor-pointer"
    >
      <td className="px-4 py-3 font-semibold text-foreground">
        <div className="flex items-center gap-2">
          <span>{row.customerName ?? "Customer"}</span>
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wide bg-primary-tint text-primary">
            <Package size={10} /> Parcel
          </span>
        </div>
      </td>
      <td className="px-4 py-3 text-muted-foreground">
        <div className="text-foreground">{row.order_code}</div>
        <div className="text-[11px] truncate max-w-[280px]">
          {row.pickup_address ?? "—"} → {row.drop_address ?? "—"}
        </div>
      </td>
      <td className="px-4 py-3 text-muted-foreground">{row.city ?? "—"}</td>
      <td className="px-4 py-3">
        {row.riderName ? (
          <span className="text-foreground">{row.riderName}</span>
        ) : (
          <span className="text-muted-foreground italic">Unassigned</span>
        )}
      </td>
      <td className="px-4 py-3">
        <span className="inline-flex items-center px-2.5 py-1 rounded-full text-[11px] font-bold uppercase tracking-wide bg-muted text-muted-foreground">
          {row.status.replace(/_/g, " ").toLowerCase()}
        </span>
      </td>
      <td className="px-4 py-3">
        <span
          className={`inline-flex items-center px-2.5 py-1 rounded-full text-[11px] font-bold uppercase tracking-wide ${PAYMENT_STYLES[payment]}`}
        >
          {payment}
        </span>
        <div className="mt-1 text-[10px] text-muted-foreground">
          ₹{row.total_amount.toFixed(0)}
        </div>
      </td>
      <td className="px-4 py-3 text-muted-foreground whitespace-nowrap">
        {fmtDateTime(row.created_at)}
      </td>
    </tr>
  );
}


function BookingRowItem({
  row,
  onSelect,
}: {
  row: BookingRow;
  onSelect?: (bookingId: string) => void;
}) {
  const showCity = useShowCity();
  return (
    <tr
      onClick={() => onSelect?.(row.id)}
      className={`border-t border-border hover:bg-muted/40 cursor-pointer ${row.deletedAt ? "opacity-60" : ""}`}
    >
      <td className="px-4 py-3 font-semibold text-foreground">
        <div className="flex items-center gap-2">
          <span>{row.customerName}</span>
          {row.deletedAt && (
            <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wide bg-red-50 text-red-700">
              Deleted
            </span>
          )}
        </div>
      </td>
      <td className="px-4 py-3 text-muted-foreground">
        <div className="text-foreground flex items-center gap-2 flex-wrap">
          {row.bookingNumber && <span className="font-mono text-[11px] font-semibold text-foreground">{row.bookingNumber}</span>}
          <span>{row.serviceLabel ?? "—"}</span>
          {row.rating != null && (
            <span
              className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold bg-warning/20 text-foreground"
              title={row.reviewText ?? "Customer rating"}
            >
              ★ {row.rating}
            </span>
          )}
          {row.extensionMinutes > 0 && (
            <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wide bg-indigo-50 text-indigo-700">
              Extended +{fmtDuration(row.extensionMinutes)}
            </span>
          )}
          {row.extensionPending && (
            <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wide bg-amber-50 text-amber-700">
              Extension pending
            </span>
          )}
        </div>
        <div className="text-[11px]">
          {row.scheduledDate ?? ""}
          {row.scheduledTimeSlot ? ` · ${row.scheduledTimeSlot}` : ""}
        </div>
      </td>
      <td className="px-4 py-3 text-muted-foreground">
        {row.zoneName ?? <span className="italic">—</span>}
        {showCity && <p className="text-[11px] font-semibold text-foreground"><CityName id={row.cityId} /></p>}
      </td>
      <td className="px-4 py-3">
        {row.assignedExpertName ? (
          <span className="text-foreground inline-flex items-center gap-1.5">{row.assignedExpertName}<ExpertRatingPill expertId={row.assignedExpertId} /></span>
        ) : (
          <span className="text-muted-foreground italic">Unassigned</span>
        )}
      </td>
      <td className="px-4 py-3">
        <div className="flex flex-col items-start gap-1">
          <span
            className={`inline-flex items-center px-2.5 py-1 rounded-full text-[11px] font-bold uppercase tracking-wide ${STATUS_STYLES[row.status] ?? "bg-muted text-muted-foreground"}`}
          >
            {row.status.replace("_", " ")}
          </span>
          <ServiceTimerPill
            booking={{
              status: row.status,
              startedAt: row.startedAt,
              serviceEndAt: row.serviceEndAt,
              serviceDurationMinutes: row.serviceDurationMinutes,
            }}
          />
        </div>
      </td>
      <td className="px-4 py-3">
        <span
          className={`inline-flex items-center px-2.5 py-1 rounded-full text-[11px] font-bold uppercase tracking-wide ${PAYMENT_STYLES[row.paymentStatus]}`}
        >
          {row.paymentStatus}
        </span>
        {row.extensionAmount > 0 && (
          <div className="mt-1 text-[10px] text-muted-foreground">
            +₹{row.extensionAmount.toFixed(0)} extension
          </div>
        )}
      </td>

      <td className="px-4 py-3 text-muted-foreground whitespace-nowrap">
        {fmtDateTime(row.createdAt)}
      </td>
    </tr>
  );
}
