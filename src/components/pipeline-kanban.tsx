import { useCCVisibility } from "@/lib/use-cc-visibility";
import { ExpertRatingPill } from "@/components/expert-rating";
import { useEffect, useMemo, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import {
  X,
  UserPlus,
  Volume2,
  VolumeX,
  Package,
  ChevronLeft,
  ChevronRight,
  Send,
} from "lucide-react";
import { toast } from "sonner";

import { supabase } from "@/integrations/supabase/client";
import {
  acceptPendingBooking,
  assignExpertToBooking,
  countEligibleExperts,
  getBookingJourneyConfig,
  getDispatchConfig,
  listActiveExperts,
  listPipelineBookings,
  rejectPendingBooking,
  REJECT_REASONS,
  type BookingJourneyConfig,
  type PipelineBooking,
  type PipelineStatus,
  type RejectReason,
} from "@/lib/live-orders.functions";
import { reassignExpert } from "@/lib/bookings.functions";
import { listCourierOrders, type CourierOrderRow } from "@/lib/courier.functions";
import { OrderDetail } from "@/components/courier-page";
import { BookingDetailsModal } from "@/components/booking-details-modal";
import type { StaffRole } from "@/lib/staff.functions";
import { OrderPaymentSummary } from "@/components/order-payment-summary";
import { OrderSheet } from "@/components/commerce-kanban";
import { CompactBookingCard, CompactCommerceCard, CompactCourierCard, useWaitLimit } from "@/components/compact-board-cards";
import { BusinessTripCards } from "@/components/unassigned-trips-page";
import { listUnassignedBusinessTrips } from "@/lib/bulk-courier.functions";
import { listCommercePipeline, type CommerceOrder, type CommerceStatus } from "@/lib/commerce.functions";

export type BoardService = "maid" | "wash" | "solar" | "store" | "food" | "parcel";
export const SERVICE_META: Record<BoardService, { label: string; strip: string; dot: string }> = {
  maid: { label: "Maid", strip: "bg-svc-maid", dot: "bg-svc-maid" },
  wash: { label: "Clean Auto", strip: "bg-svc-wash", dot: "bg-svc-wash" },
  solar: { label: "Clean Solar", strip: "bg-svc-solar", dot: "bg-svc-solar" },
  store: { label: "Store", strip: "bg-svc-store", dot: "bg-svc-store" },
  food: { label: "Food", strip: "bg-svc-food", dot: "bg-svc-food" },
  parcel: { label: "Parcel", strip: "bg-svc-parcel", dot: "bg-svc-parcel" },
};
const UNIFIED_LABELS: Record<PipelineStatus, string> = {
  confirmed: "Scheduled",
  accepted: "New / To assign",
  expert_assigned: "Assigned",
  in_progress: "In progress",
  completed: "Done today",
} as Record<PipelineStatus, string>;
function commerceColumn(s: CommerceStatus): PipelineStatus {
  if (s === "pending") return "accepted";
  if (s === "accepted") return "expert_assigned";
  if (s === "completed") return "completed";
  return "in_progress";
}
// Cards draw their own coloured service strip (with the key time).
function Strip({ children }: { svc: BoardService; children: React.ReactNode }) {
  return <>{children}</>;
}

const COLUMNS: Array<{ key: PipelineStatus; label: string }> = [
  { key: "confirmed", label: "Scheduled Orders" },
  { key: "accepted", label: "Needs Expert" },
  { key: "expert_assigned", label: "Expert Assigned" },
  { key: "in_progress", label: "In Progress" },
  { key: "completed", label: "Completed Today" },
];

// Parcel delivery orders live in their own table but belong on the same board.
function courierColumn(status: string, createdAt: string): PipelineStatus | null {
  switch (status) {
    case "QUOTED":
      return "confirmed";
    case "REQUESTED":
    case "PAID":
    case "SEARCHING":
      return "accepted";
    case "DRIVER_ASSIGNED":
    case "ASSIGNED":
    case "ARRIVED_PICKUP":
      return "expert_assigned";
    case "PICKED_UP":
    case "IN_TRANSIT":
      return "in_progress";
    case "DELIVERED":
    case "COMPLETED": {
      const d = new Date(createdAt);
      const now = new Date();
      const sameDay =
        d.getFullYear() === now.getFullYear() &&
        d.getMonth() === now.getMonth() &&
        d.getDate() === now.getDate();
      return sameDay ? "completed" : null;
    }
    default:
      return null;
  }
}



function formatPlacedAt(iso: string): string {
  try {
    const d = new Date(iso);
    const now = new Date();
    const sameDay =
      d.getFullYear() === now.getFullYear() &&
      d.getMonth() === now.getMonth() &&
      d.getDate() === now.getDate();
    const time = d.toLocaleTimeString([], {
      hour: "numeric",
      minute: "2-digit",
    });
    if (sameDay) return `Placed at ${time}`;
    const date = d.toLocaleDateString("en-GB", { day: "2-digit", month: "2-digit", year: "numeric", timeZone: "Asia/Kolkata" });
    return `Placed ${date}, ${time}`;
  } catch {
    return "";
  }
}

type AudioHandle = {
  ctx: AudioContext;
  osc: OscillatorNode;
  gain: GainNode;
  interval: number;
};

function startBeep(ref: React.MutableRefObject<AudioHandle | null>) {
  if (ref.current) return;
  try {
    const Ctx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext })
        .webkitAudioContext;
    const ctx = new Ctx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "sine";
    osc.frequency.value = 880;
    gain.gain.value = 0;
    osc.connect(gain).connect(ctx.destination);
    osc.start();
    const beep = () => {
      const t = ctx.currentTime;
      gain.gain.cancelScheduledValues(t);
      gain.gain.setValueAtTime(0, t);
      gain.gain.linearRampToValueAtTime(0.15, t + 0.02);
      gain.gain.linearRampToValueAtTime(0, t + 0.25);
    };
    beep();
    const interval = window.setInterval(beep, 1500);
    ref.current = { ctx, osc, gain, interval };
  } catch {
    /* audio unsupported */
  }
}

function stopBeep(ref: React.MutableRefObject<AudioHandle | null>) {
  const h = ref.current;
  if (!h) return;
  window.clearInterval(h.interval);
  try {
    h.osc.stop();
  } catch {
    /* noop */
  }
  h.ctx.close().catch(() => {});
  ref.current = null;
}

export function PipelineKanban({
  role,
  segmentId = null,
  unified = false,
}: {
  role: StaffRole | null;
  segmentId?: string | null;
  /** Dashboard mode: merges Store/Food orders in, adds service chips, Live/Training and coloured strips. */
  unified?: boolean;
}) {
  const ccVisibility = useCCVisibility();
  const [training, setTraining] = useState(false);
  const [svcFilter, setSvcFilter] = useState<BoardService | "all">("all");
  const fetchCommerce = useServerFn(listCommercePipeline);
  const canSeeCommerce = unified && (role === "super_admin" || role === "ops_manager");
  const storeQ = useQuery({
    queryKey: ["commerce", "board", "unified", "store", training],
    queryFn: () => fetchCommerce({ data: { segmentId: null, training, service: "store" } }),
    enabled: canSeeCommerce, refetchInterval: 30_000, refetchOnWindowFocus: false,
  });
  const foodQ = useQuery({
    queryKey: ["commerce", "board", "unified", "food", training],
    queryFn: () => fetchCommerce({ data: { segmentId: null, training, service: "food" } }),
    enabled: canSeeCommerce, refetchInterval: 30_000, refetchOnWindowFocus: false,
  });
  const rawCommerceAll = useMemo(() => [
    ...((storeQ.data?.orders ?? []) as CommerceOrder[]).map((o) => ({ o, svc: "store" as const })),
    ...((foodQ.data?.orders ?? []) as CommerceOrder[]).map((o) => ({ o, svc: "food" as const })),
  ], [storeQ.data, foodQ.data]);
  const commerceAll = useMemo(() => rawCommerceAll.filter(x => ccVisibility.isVisible(x.svc)), [rawCommerceAll, ccVisibility.isVisible]);
  const commerceManage = !!(storeQ.data?.canManage || foodQ.data?.canManage);
  const [openCommerceId, setOpenCommerceId] = useState<string | null>(null);
  const openCommerce = commerceAll.find((x) => x.o.id === openCommerceId)?.o ?? null;
  const queryClient = useQueryClient();
  const fetchPipeline = useServerFn(listPipelineBookings);
  const fetchDispatchConfig = useServerFn(getDispatchConfig);
  const fetchJourneyConfig = useServerFn(getBookingJourneyConfig);
  const fetchCourier = useServerFn(listCourierOrders);

  const [openId, setOpenId] = useState<string | null>(null);
  const [openCourier, setOpenCourier] = useState<CourierOrderRow | null>(null);

  const { data: rawData, isLoading, isError, error } = useQuery({
    queryKey: ["pipeline", "board", segmentId, training],
    queryFn: () => fetchPipeline({ data: { segmentId, training } }),
    refetchInterval: 60_000,
    refetchOnWindowFocus: false,
  });

  const canSeeCourier = role === "super_admin" || role === "ops_manager";
  const { data: rawCourierData } = useQuery({
    queryKey: ["pipeline", "courier"],
    queryFn: () => fetchCourier({ data: { status: null, search: null } }),
    enabled: canSeeCourier,
    refetchInterval: 5_000,
    refetchOnWindowFocus: false,
  });


  const data = useMemo(() => rawData?.filter(b => ccVisibility.isVisible(b.serviceGroup ?? "maid")), [rawData, ccVisibility.isVisible]);
  const courierData = useMemo(() => ccVisibility.isVisible("parcel") ? rawCourierData : [], [rawCourierData, ccVisibility.isVisible]);
  const dispatchConfigQuery = useQuery({
    queryKey: ["dispatch-config"],
    queryFn: () => fetchDispatchConfig(),
    staleTime: 5 * 60_000,
  });
  const broadcastTimeoutSeconds =
    dispatchConfigQuery.data?.broadcastTimeoutSeconds ?? 90;
  const noExpertTimeoutMinutes =
    dispatchConfigQuery.data?.noExpertTimeoutMinutes ?? 120;
  const washAutoCancelMinutes =
    dispatchConfigQuery.data?.washAutoCancelMinutes ?? 120;

  const journeyConfigQuery = useQuery({
    queryKey: ["pipeline", "journey-config"],
    queryFn: () => fetchJourneyConfig(),
    staleTime: 5 * 60_000,
    retry: false,
  });
  const journeyConfig: BookingJourneyConfig = journeyConfigQuery.data ?? {
    journeyStepsEnabled: false,
    asapOnwayDeadlineMinutes: 3,
    scheduledOnwayDeadlineBeforeSlotMinutes: 15,
    noExpertAlertBeforeSlotMinutes: 5,
    noExpertRefundAfterSlotMinutes: 30,
    dispatchLeadMinutes: 60,
  };


  // Realtime subscription: any booking or parcel order change refreshes the board.
  useEffect(() => {
    const channel = supabase
      .channel("pipeline-board")
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "bookings" },
        () => {
          queryClient.invalidateQueries({ queryKey: ["pipeline", "board"] });
        },
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "courier_orders" },
        () => {
          queryClient.invalidateQueries({ queryKey: ["pipeline", "courier"] });
          queryClient.invalidateQueries({ queryKey: ["commerce", "board"] });
        },
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "merchant_orders" },
        () => {
          queryClient.invalidateQueries({ queryKey: ["commerce", "board"] });
        },
      )
      .subscribe();
    return () => {
      supabase.removeChannel(channel);
    };
  }, [queryClient]);

  const grouped = useMemo(() => {
    const map = new Map<PipelineStatus, PipelineBooking[]>();
    COLUMNS.forEach((c) => map.set(c.key, []));
    for (const b of data ?? []) {
      const bucket = map.get(b.status);
      if (bucket) bucket.push(b);
    }
    // Scheduled Orders: soonest slot on top, far-future dates at the bottom.
    const sched = map.get("confirmed");
    if (sched) {
      sched.sort((a, b) => {
        const sa = slotStartMs(a) ?? Number.MAX_SAFE_INTEGER;
        const sb = slotStartMs(b) ?? Number.MAX_SAFE_INTEGER;
        if (sa !== sb) return sa - sb;
        return Date.parse(a.createdAt) - Date.parse(b.createdAt);
      });
    }
    // In Progress: least time remaining (incl. overtime) on top.
    const prog = map.get("in_progress");
    if (prog) {
      const endOf = (b: PipelineBooking) => {
        if (b.serviceEndAt) return Date.parse(b.serviceEndAt);
        if (b.startedAt && b.serviceDurationMinutes)
          return Date.parse(b.startedAt) + b.serviceDurationMinutes * 60_000;
        return Number.MAX_SAFE_INTEGER;
      };
      prog.sort((a, b) => {
        const ea = endOf(a);
        const eb = endOf(b);
        return (Number.isFinite(ea) ? ea : Number.MAX_SAFE_INTEGER) - (Number.isFinite(eb) ? eb : Number.MAX_SAFE_INTEGER);
      });
    }
    return map;
  }, [data]);

  const courierGrouped = useMemo(() => {
    const map = new Map<PipelineStatus, CourierOrderRow[]>();
    COLUMNS.forEach((c) => map.set(c.key, []));
    for (const o of courierData ?? []) {
      const col = courierColumn(o.status, o.created_at);
      if (!col) continue;
      map.get(col)?.push(o);
    }
    return map;
  }, [courierData]);

  const commerceGrouped = useMemo(() => {
    const map = new Map<PipelineStatus, Array<{ o: CommerceOrder; svc: "store" | "food" }>>();
    COLUMNS.forEach((c) => map.set(c.key, []));
    for (const x of commerceAll) map.get(commerceColumn(x.o.status))?.push(x);
    return map;
  }, [commerceAll]);
  const svcOfBooking = (b: PipelineBooking): BoardService => (b.serviceGroup ?? "maid");
  const svcCounts = useMemo(() => {
    const c: Record<BoardService | "all", number> = { all: 0, maid: 0, wash: 0, solar: 0, store: 0, food: 0, parcel: 0 };
    for (const b of data ?? []) c[b.serviceGroup ?? "maid"]++;
    const parcels = (courierData ?? []).filter((o) => courierColumn(o.status, o.created_at)).length;
    c.parcel = training ? 0 : parcels;
    for (const x of commerceAll) c[x.svc]++;
    c.all = c.maid + c.wash + c.solar + c.store + c.food + c.parcel;
    return c;
  }, [data, courierData, commerceAll, training]);
  const commerceAlertIds = commerceAll.filter((x) => x.o.status === "pending" || x.o.alerts.length > 0).map((x) => x.o.id);
  const [toneFilter, setToneFilter] = useState<ToneFilter>("all");
  const [boardNow, setBoardNow] = useState(() => Date.now());
  useEffect(() => {
    const t = window.setInterval(() => setBoardNow(Date.now()), 30_000);
    return () => window.clearInterval(t);
  }, []);
  const toneOf = useMemo(() => {
    const m = new Map<string, CardTone>();
    for (const b of data ?? []) m.set(b.id, cardTimeState(b, boardNow, journeyConfig).tone);
    return m;
  }, [data, boardNow, journeyConfig]);
  const toneCounts = useMemo(() => {
    const c = { all: (data ?? []).length, overtime: 0, ending: 0, fresh: 0 };
    toneOf.forEach((t) => {
      if (t === "overtime" || t === "ending" || t === "fresh") c[t] += 1;
    });
    return c;
  }, [toneOf, data]);

  // Audio alerts for new "Needs Expert" cards (services + parcel orders).
  const needsExpertIds = useMemo(
    () => [
      ...(grouped.get("accepted") ?? []).map((b) => b.id),
      ...(courierGrouped.get("accepted") ?? []).map((o) => o.id),
      ...commerceAlertIds,
    ],
    [grouped, courierGrouped, commerceAlertIds.join(",")],
  );

  const audioRef = useRef<AudioHandle | null>(null);
  const [muted, setMuted] = useState<boolean>(() => {
    if (typeof window === "undefined") return false;
    return localStorage.getItem("pipeline-audio-muted") === "1";
  });
  useEffect(() => {
    try {
      localStorage.setItem("pipeline-audio-muted", muted ? "1" : "0");
    } catch {
      /* noop */
    }
  }, [muted]);

  // Autoplay unlock: on first user interaction after mount, silently start &
  // stop a zero-volume AudioContext so subsequent programmatic beeps play.
  const audioUnlockedRef = useRef(false);
  useEffect(() => {
    if (audioUnlockedRef.current) return;
    const unlock = () => {
      if (audioUnlockedRef.current) return;
      audioUnlockedRef.current = true;
      try {
        const Ctx =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext: typeof AudioContext })
            .webkitAudioContext;
        const ctx = new Ctx();
        const buffer = ctx.createBuffer(1, 1, 22050);
        const src = ctx.createBufferSource();
        src.buffer = buffer;
        const gain = ctx.createGain();
        gain.gain.value = 0;
        src.connect(gain).connect(ctx.destination);
        src.start(0);
        // Resume in case the context started suspended.
        if (ctx.state === "suspended") ctx.resume().catch(() => {});
        setTimeout(() => ctx.close().catch(() => {}), 100);
      } catch {
        /* audio unsupported */
      }
      window.removeEventListener("pointerdown", unlock);
      window.removeEventListener("keydown", unlock);
      window.removeEventListener("touchstart", unlock);
    };
    window.addEventListener("pointerdown", unlock, { once: false });
    window.addEventListener("keydown", unlock, { once: false });
    window.addEventListener("touchstart", unlock, { once: false });
    return () => {
      window.removeEventListener("pointerdown", unlock);
      window.removeEventListener("keydown", unlock);
      window.removeEventListener("touchstart", unlock);
    };
  }, []);

  useEffect(() => {
    if (muted || needsExpertIds.length === 0) {
      stopBeep(audioRef);
      return;
    }
    startBeep(audioRef);
  }, [muted, needsExpertIds.length]);

  useEffect(() => {
    return () => stopBeep(audioRef);
  }, []);

  const bizFn = useServerFn(listUnassignedBusinessTrips);
  const { data: bizTrips } = useQuery({ queryKey: ["bulk", "unassigned-trips"], queryFn: () => bizFn(), refetchInterval: 20_000, enabled: !!unified });
  const parcelLimit = useWaitLimit("parcel");
  const lim = { maid: useWaitLimit("maid"), wash: useWaitLimit("wash"), solar: useWaitLimit("solar"), store: useWaitLimit("store"), food: useWaitLimit("food"), parcel: parcelLimit } as Record<string, number>;

  // Horizontal scroll controls shown at the top of the board.
  const boardRef = useRef<HTMLDivElement | null>(null);
  const topBarRef = useRef<HTMLDivElement | null>(null);
  const topBarInnerRef = useRef<HTMLDivElement | null>(null);
  const syncingRef = useRef(false);

  const syncScroll = (
    from: React.MutableRefObject<HTMLDivElement | null>,
    to: React.MutableRefObject<HTMLDivElement | null>,
  ) => {
    if (syncingRef.current) return;
    if (!from.current || !to.current) return;
    // Only write when actually different — avoids feedback-loop jitter.
    if (to.current.scrollLeft === from.current.scrollLeft) return;
    syncingRef.current = true;
    to.current.scrollLeft = from.current.scrollLeft;
    requestAnimationFrame(() => {
      syncingRef.current = false;
    });
  };

  const scrollBoard = (dir: 1 | -1) => {
    const el = boardRef.current;
    if (!el) return;
    el.scrollBy({ left: dir * Math.max(240, el.clientWidth * 0.8), behavior: "smooth" });
  };

  // Keep the top scrollbar's width in sync with the board's real content width.
  useEffect(() => {
    const board = boardRef.current;
    const inner = topBarInnerRef.current;
    if (!board || !inner) return;
    const update = () => {
      inner.style.width = `${board.scrollWidth}px`;
    };
    update();
    const ro = new ResizeObserver(update);
    ro.observe(board);
    return () => ro.disconnect();
  }, [data, courierData, commerceAll]);

  if (unified) {
    const show = (svc: BoardService) => ccVisibility.isVisible(svc) && (svcFilter === "all" || !ccVisibility.isVisible(svcFilter) || svcFilter === svc);
    const bizIds = new Set((bizTrips ?? []).map((t) => t.courier_order_id));
    const showBiz = !training && show("parcel");
    const bizCount = showBiz ? bizIds.size : 0;
    return (
      <section className="min-w-0">
        <div className="flex flex-wrap items-center gap-2 mb-3">
          {(["all", "maid", "wash", "solar", "store", "food", "parcel"] as const).filter(k => k === "all" || ccVisibility.isVisible(k)).map((k) => (
            <button key={k} type="button" onClick={() => setSvcFilter(k)}
              className={`inline-flex items-center gap-1.5 h-8 px-3 rounded-full border text-[12px] font-bold ${svcFilter === k ? "bg-primary text-primary-foreground border-primary" : "bg-background border-border text-foreground"}`}>
              {k !== "all" && <span className={`h-2 w-2 rounded-full ${SERVICE_META[k].dot}`} />}
              {k === "all" ? "All" : SERVICE_META[k].label}
              <span className="opacity-70">{svcCounts[k]}</span>
            </button>
          ))}
          <div className="ml-auto flex items-center gap-2">
            <div className="inline-flex rounded-full border border-border p-0.5 text-[12px] font-bold">
              <button onClick={() => setTraining(false)} className={`px-3 h-7 rounded-full ${!training ? "bg-primary text-primary-foreground" : "text-muted-foreground"}`}>Live</button>
              <button onClick={() => setTraining(true)} className={`px-3 h-7 rounded-full ${training ? "bg-accent text-accent-foreground" : "text-muted-foreground"}`}>Training</button>
            </div>
            <button type="button" onClick={() => setMuted((v) => !v)} aria-pressed={muted}
              className={`inline-flex items-center gap-1.5 h-8 px-3 rounded-full border text-[12px] font-bold ${muted ? "border-border text-muted-foreground" : "border-primary text-primary"}`}>
              {muted ? <VolumeX size={14} /> : <Volume2 size={14} />} {muted ? "Sound off" : "Sound on"}
            </button>
          </div>
        </div>
        {isError && <p className="text-[12px] text-destructive mb-2">Failed to load board{error instanceof Error && error.message ? `: ${error.message}` : ""}.</p>}
        <div className="grid gap-3 grid-cols-[repeat(5,minmax(240px,1fr))] overflow-x-auto overscroll-x-contain pb-2">
          {COLUMNS.map((col) => {
            const items = (grouped.get(col.key) ?? []).filter((b) => show(svcOfBooking(b)));
            const courierItems = (!training && show("parcel") ? courierGrouped.get(col.key) ?? [] : []).filter((o) => !bizIds.has(o.id));
            const comm = (commerceGrouped.get(col.key) ?? []).filter((x) => show(x.svc));
            const isNew = col.key === "accepted";
            const total = items.length + courierItems.length + comm.length + (isNew ? bizCount : 0);
            return (
              <div key={col.key} className="min-w-0 bg-muted/40 border border-border rounded-[14px] flex flex-col">
                <div className="px-3 py-2.5 border-b border-border flex items-center justify-between">
                  <span className="text-[12px] font-bold uppercase tracking-wide text-foreground truncate">{UNIFIED_LABELS[col.key]}</span>
                  <span className="inline-flex items-center justify-center min-w-[24px] h-6 px-2 rounded-full bg-background text-foreground text-[11px] font-bold">{total}</span>
                </div>
                <div className="p-2.5 space-y-2.5 max-h-[560px] overflow-y-auto">
                  {isLoading && total === 0 && <p className="text-[12px] text-muted-foreground px-1">Loading…</p>}
                  {!isLoading && total === 0 && <p className="text-[12px] text-muted-foreground px-1">No orders.</p>}
                  {isNew && showBiz && <BusinessTripCards role={role} now={boardNow} waitLimit={parcelLimit} />}
                  {(() => {
                    // Most important first: alerts / over wait-limit, then longest waiting
                    // (New), soonest slot (Scheduled), or oldest first (other columns).
                    const m = (iso: string | null | undefined) => (iso ? (boardNow - Date.parse(iso)) / 60000 : 0);
                    type Row = { key: string; urgent: number; t: number; node: React.ReactNode };
                    const rows: Row[] = [];
                    for (const b of items) {
                      const sv = svcOfBooking(b);
                      const w = m(b.broadcastStartedAt ?? b.createdAt);
                      const urgent = isNew && (w >= (lim[sv] ?? 1e9) || !!b.dispatchExhaustedAt) ? 1 : 0;
                      const endMs = b.serviceEndAt ? Date.parse(b.serviceEndAt)
                        : b.startedAt && b.serviceDurationMinutes ? Date.parse(b.startedAt) + b.serviceDurationMinutes * 60_000 : NaN;
                      const t = col.key === "confirmed" ? (slotStartMs(b) ?? Number.MAX_SAFE_INTEGER)
                        : col.key === "in_progress" ? (Number.isFinite(endMs) ? endMs : Number.MAX_SAFE_INTEGER)
                        : Date.parse(b.broadcastStartedAt ?? b.createdAt);
                      rows.push({ key: b.id, urgent, t, node: (
                        <Strip key={b.id} svc={sv}>
                          <CompactBookingCard b={b} svc={sv === "solar" ? "solar" : sv === "wash" ? "wash" : "maid"} col={col.key} now={boardNow} onOpen={() => setOpenId(b.id)} />
                        </Strip>) });
                    }
                    for (const { o, svc } of comm) {
                      const urgent = o.alerts.length > 0 || (isNew && m(o.createdAt) >= (lim[svc] ?? 1e9)) ? 1 : 0;
                      rows.push({ key: o.id, urgent, t: Date.parse(o.createdAt), node: (
                        <Strip key={o.id} svc={svc}>
                          <CompactCommerceCard o={o} svc={svc === "food" ? "food" : "store"} col={col.key} now={boardNow} onOpen={() => setOpenCommerceId(o.id)} />
                        </Strip>) });
                    }
                    for (const o of courierItems) {
                      const urgent = o.needs_ops_attention || (isNew && m(o.created_at) >= parcelLimit) ? 1 : 0;
                      rows.push({ key: o.id, urgent, t: Date.parse(o.created_at), node: (
                        <Strip key={o.id} svc="parcel">
                          <CompactCourierCard o={o} col={col.key} now={boardNow} onOpen={() => setOpenCourier(o)} />
                        </Strip>) });
                    }
                    rows.sort((a, b) => b.urgent - a.urgent || a.t - b.t);
                    return rows.map((r) => r.node);
                  })()}
                </div>
              </div>
            );
          })}
        </div>
        {openId && <BookingDetailsModal bookingId={openId} role={role} onClose={() => setOpenId(null)} />}
        {openCourier && (
          <OrderDetail order={openCourier} canWrite={role === "super_admin"} onClose={() => setOpenCourier(null)}
            onChanged={() => { queryClient.invalidateQueries({ queryKey: ["pipeline", "courier"] }); setOpenCourier(null); }} />
        )}
        {openCommerce && <OrderSheet order={openCommerce} canManage={commerceManage} onClose={() => setOpenCommerceId(null)} />}
      </section>
    );
  }

  return (
    <section className="bg-card border border-border rounded-[18px] p-4 sm:p-6">
      <div className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-4 mb-4">
        <div className="min-w-0">
          <h2 className="text-[16px] font-bold text-foreground">
            Live Orders
          </h2>

          <p className="text-[12px] text-muted-foreground mt-1">
            Services and parcel delivery on one board — cards move as statuses change.
          </p>

          {isError && (
            <p className="text-[12px] text-destructive mt-1">
              Failed to load board
              {error instanceof Error && error.message ? `: ${error.message}` : ""}.
            </p>
          )}
        </div>
        <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={() => scrollBoard(-1)}
          className="shrink-0 inline-flex items-center justify-center h-10 w-10 rounded-full border border-border text-muted-foreground hover:text-foreground bg-background"
          aria-label="Scroll board left"
        >
          <ChevronLeft size={18} />
        </button>
        <button
          type="button"
          onClick={() => scrollBoard(1)}
          className="shrink-0 inline-flex items-center justify-center h-10 w-10 rounded-full border border-border text-muted-foreground hover:text-foreground bg-background"
          aria-label="Scroll board right"
        >
          <ChevronRight size={18} />
        </button>
        <button
          type="button"
          onClick={() => setMuted((v) => !v)}
          className={`shrink-0 inline-flex items-center justify-center h-10 w-10 rounded-full border transition-colors ${
            muted
              ? "border-border text-muted-foreground hover:text-foreground bg-background"
              : "border-primary text-primary bg-primary-tint"
          }`}
          aria-pressed={muted}
          aria-label={muted ? "Unmute order alerts" : "Mute order alerts"}
          title={muted ? "Alerts muted — click to unmute" : "Alerts on — click to mute"}
        >
          {muted ? <VolumeX size={16} /> : <Volume2 size={16} />}
        </button>
        </div>
      </div>


      {/* Scrollbar on top of the board, so nobody has to scroll to the bottom. */}
      {/* Scrollbar on top of the board, so nobody has to scroll to the bottom. */}
      <div
        ref={topBarRef}
        onScroll={() => syncScroll(topBarRef, boardRef)}
        className="hidden sm:block overflow-x-auto overflow-y-hidden mb-2"
      >
        <div ref={topBarInnerRef} className="h-[1px]" />
      </div>

      <div
        ref={boardRef}
        onScroll={() => syncScroll(boardRef, topBarRef)}
        className="grid gap-4 grid-cols-[repeat(5,minmax(78vw,1fr))] sm:grid-cols-[repeat(5,minmax(220px,1fr))] overflow-x-auto overscroll-x-contain board-swipe -mx-4 sm:-mx-6 px-4 sm:px-6 pb-2"
      >
        {COLUMNS.map((col) => {
          const items = (grouped.get(col.key) ?? []).filter(
            (b) => toneFilter === "all" || toneOf.get(b.id) === toneFilter,
          );
          const courierItems = toneFilter === "all" ? courierGrouped.get(col.key) ?? [] : [];
          const totalItems = items.length + courierItems.length;
          return (
            <div
              key={col.key}
              className="min-w-0 bg-background border border-border rounded-[14px] flex flex-col"
            >
              <div className="px-4 py-3 border-b border-border flex items-center justify-between">
                <span className="text-[12px] font-bold uppercase tracking-wide text-foreground truncate">
                  {col.label}
                </span>
                <span className="inline-flex items-center justify-center min-w-[24px] h-6 px-2 rounded-full bg-primary-tint text-primary text-[11px] font-bold shrink-0">
                  {totalItems}
                </span>
              </div>
              <div className="p-3 space-y-3 max-h-[600px] overflow-y-auto">
                {isLoading && totalItems === 0 && (
                  <p className="text-[12px] text-muted-foreground px-1">
                    Loading…
                  </p>
                )}
                {!isLoading && totalItems === 0 && (
                  <p className="text-[12px] text-muted-foreground px-1">
                    No orders.
                  </p>
                )}
                {items.map((b) => (
                  <BoardCard
                    key={b.id}
                    booking={b}
                    role={role}
                    broadcastTimeoutSeconds={broadcastTimeoutSeconds}
                    noExpertTimeoutMinutes={b.serviceGroup === "wash" ? washAutoCancelMinutes : noExpertTimeoutMinutes}
                    journeyConfig={journeyConfig}


                    onOpen={() => setOpenId(b.id)}
                  />
                ))}
                {courierItems.map((o) => (
                  <CourierBoardCard
                    key={o.id}
                    order={o}
                    onOpen={() => setOpenCourier(o)}
                  />
                ))}
              </div>
            </div>
          );
        })}
      </div>

      {openId && (
        <BookingDetailsModal
          bookingId={openId}
          role={role}
          onClose={() => setOpenId(null)}
        />
      )}

      {openCourier && (
        <OrderDetail
          order={openCourier}
          canWrite={role === "super_admin"}
          onClose={() => setOpenCourier(null)}
          onChanged={() => {
            queryClient.invalidateQueries({ queryKey: ["pipeline", "courier"] });
            setOpenCourier(null);
          }}
        />
      )}

    </section>
  );
}


/** Slot start as epoch ms, from "2026-10-01" + "10:00 AM - 11:00 AM" / "14:00". */
function slotStartMs(booking: PipelineBooking): number | null {
  if (!booking.scheduledDate || !booking.scheduledTimeSlot) return null;
  const m = booking.scheduledTimeSlot.match(/(\d{1,2})(?::(\d{2}))?\s*(am|pm)?/i);
  if (!m) return null;
  let hour = Number(m[1]);
  const mins = Number(m[2] ?? "0");
  const ampm = m[3]?.toLowerCase();
  if (ampm === "pm" && hour < 12) hour += 12;
  if (ampm === "am" && hour === 12) hour = 0;
  // Slot times are stated in IST (UTC+5:30).
  const base = Date.parse(`${booking.scheduledDate}T00:00:00+05:30`);
  if (Number.isNaN(base)) return null;
  return base + hour * 3_600_000 + mins * 60_000;
}

function clockTime(iso: string): string {
  return new Date(iso).toLocaleTimeString("en-IN", {
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
    timeZone: "Asia/Kolkata",
  });
}

/**
 * Footer line for a scheduled order: when the dispatch broadcast will fire,
 * i.e. the slot start minus the "Dispatch lead" setting.
 */
export function dispatchNote(
  booking: PipelineBooking,
  dispatchLeadMinutes: number,
): string {
  if (!booking.paid) return "Auto-dispatches on payment";
  const slot = slotStartMs(booking);
  if (slot == null) return "Dispatches shortly";
  const at = new Date(slot - dispatchLeadMinutes * 60_000);
  const time = at.toLocaleTimeString("en-IN", {
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
    timeZone: "Asia/Kolkata",
  });
  const dayKey = (d: Date) =>
    d.toLocaleDateString("en-GB", { day: "2-digit", month: "2-digit", year: "numeric", timeZone: "Asia/Kolkata" });
  if (dayKey(at) === dayKey(new Date())) return `Dispatches at ${time}`;
  const date = at.toLocaleDateString("en-GB", { day: "2-digit", month: "2-digit", year: "numeric", timeZone: "Asia/Kolkata" });
  return `Dispatches on ${date}, ${time}`;
}

type CardTone = "overtime" | "ending" | "fresh" | "normal" | "urgent" | "scheduled";
const ENDING_SOON_MIN = 15;

/** Time-based colour state used by the board stripes, pills and quick filters. */
function cardTimeState(
  b: PipelineBooking,
  nowMs: number,
  cfg: BookingJourneyConfig,
): { tone: CardTone; label: string | null } {
  if (b.status === "in_progress" && b.startedAt) {
    const start = Date.parse(b.startedAt);
    const end = b.serviceEndAt
      ? Date.parse(b.serviceEndAt)
      : b.serviceDurationMinutes
        ? start + b.serviceDurationMinutes * 60_000
        : NaN;
    if (!Number.isFinite(start)) return { tone: "normal", label: null };
    const elapsedMin = Math.max(0, Math.floor((nowMs - start) / 60_000));
    if (!Number.isFinite(end)) return { tone: "normal", label: `Running ${elapsedMin}m` };
    const leftMin = Math.ceil((end - nowMs) / 60_000);
    if (leftMin <= 0) return { tone: "overtime", label: `Overtime · +${Math.max(1, -leftMin)}m over` };
    if (leftMin <= ENDING_SOON_MIN) return { tone: "ending", label: `Ending soon · ${leftMin}m left` };
    if (elapsedMin < 15) return { tone: "fresh", label: `Just started · ${elapsedMin}m ago` };
    return { tone: "normal", label: `${leftMin}m remaining` };
  }
  if (b.status === "accepted") {
    const slot = slotStartMs(b);
    if (slot != null ? nowMs > slot : !!b.dispatchExhaustedAt)
      return { tone: "overtime", label: "Slot missed · no expert" };
    if (b.dispatchExhaustedAt)
      return { tone: "ending", label: "No expert found yet · assign manually" };
    if (b.noExpertAlertSent || (slot != null && slot - nowMs <= 20 * 60_000))
      return { tone: "ending", label: "Urgent · slot close, no expert" };
    return { tone: "fresh", label: "Searching expert" };
  }
  if (b.status === "confirmed") return { tone: "scheduled", label: null };
  void cfg;
  return { tone: "normal", label: null };
}

const TONE_STRIPE: Record<CardTone, string> = {
  overtime: "border-l-destructive",
  ending: "border-l-warning",
  fresh: "border-l-primary",
  urgent: "border-l-warning",
  normal: "border-l-border",
  scheduled: "border-l-muted-foreground/40",
};
const TONE_PILL: Record<CardTone, string> = {
  overtime: "border-destructive/40 bg-destructive/10 text-destructive",
  ending: "border-warning/50 bg-warning-tint text-warning",
  fresh: "border-primary/30 bg-primary-tint text-primary",
  urgent: "border-warning/50 bg-warning-tint text-warning",
  normal: "border-border bg-muted text-muted-foreground",
  scheduled: "border-border bg-muted text-muted-foreground",
};
type ToneFilter = "all" | "overtime" | "ending" | "fresh";

function BoardCard({
  booking,
  role,
  broadcastTimeoutSeconds,
  noExpertTimeoutMinutes,
  journeyConfig,
  onOpen,
}: {
  booking: PipelineBooking;
  role: StaffRole | null;
  broadcastTimeoutSeconds: number;
  noExpertTimeoutMinutes: number;
  journeyConfig: BookingJourneyConfig;
  onOpen: () => void;
}) {

  const canAct = role === "super_admin" || role === "ops_manager";
  const isBroadcasting = booking.status === "accepted";
  const isAssigned = booking.status === "expert_assigned";

  // Live-ticking clock for broadcast elapsed time and journey deadlines.
  const [nowMs, setNowMs] = useState(() => Date.now());
  const ticking = isBroadcasting || isAssigned || booking.status === "in_progress";
  useEffect(() => {
    if (!ticking) return;
    const t = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(t);
  }, [ticking]);
  const acceptedAtMs = isBroadcasting
    ? new Date(booking.updatedAt).getTime()
    : 0;
  const elapsedSec = isBroadcasting
    ? Math.max(0, Math.floor((nowMs - acceptedAtMs) / 1000))
    : 0;
  const timedOut = isBroadcasting && elapsedSec > broadcastTimeoutSeconds;

  // Countdown to the automatic no-expert refund: scheduled → slot + refund
  // window (ops setting); ASAP → dispatch start + no-expert timeout.
  const refundSlot = slotStartMs(booking);
  const dispatchStartMs = booking.broadcastStartedAt
    ? new Date(booking.broadcastStartedAt).getTime()
    : new Date(booking.createdAt).getTime();
  // One rule for ASAP and scheduled: search start + the city's auto-cancel minutes.
  void refundSlot;
  const refundAtMs = dispatchStartMs + noExpertTimeoutMinutes * 60_000;
  const autoCancelMinsLeft = isBroadcasting
    ? Math.max(0, Math.ceil((refundAtMs - nowMs) / 60_000))
    : null;

  // ---- Journey steps: on the way / arrived, and the "running late" alert ----
  const slotStart = slotStartMs(booking);
  const isAsap =
    (booking.slotType ?? "").toLowerCase() === "asap" || slotStart == null;
  const onwayDeadlineMs = isAssigned
    ? isAsap
      ? (booking.expertAssignedAt
          ? new Date(booking.expertAssignedAt).getTime()
          : new Date(booking.updatedAt).getTime()) +
        journeyConfig.asapOnwayDeadlineMinutes * 60_000
      : (slotStart ?? 0) -
        journeyConfig.scheduledOnwayDeadlineBeforeSlotMinutes * 60_000
    : null;
  const onwayLate =
    journeyConfig.journeyStepsEnabled &&
    isAssigned &&
    !booking.onTheWayAt &&
    (booking.onwayAlertSent ||
      (onwayDeadlineMs != null && nowMs > onwayDeadlineMs));

  // ---- No expert found ----
  const noExpertFound =
    isBroadcasting &&
    (booking.noExpertAlertSent ||
      (slotStart != null &&
        nowMs > slotStart - journeyConfig.noExpertAlertBeforeSlotMinutes * 60_000));

  const alerting = onwayLate || noExpertFound;
  const timeState = cardTimeState(booking, nowMs, journeyConfig);

  // Eligible experts count for accepted (broadcasting) cards.
  const fetchCount = useServerFn(countEligibleExperts);
  const eligibleQuery = useQuery({
    queryKey: ["pipeline", "eligible-count", booking.id],
    queryFn: () => fetchCount({ data: { bookingId: booking.id } }),
    enabled: isBroadcasting,
    refetchInterval: isBroadcasting ? 5_000 : false,
    refetchOnWindowFocus: false,
    staleTime: 3_000,
  });
  const eligibleCount = eligibleQuery.data?.count ?? null;

  return (
    <div
      onClick={onOpen}
      className={`border border-l-4 ${TONE_STRIPE[timeState.tone]} rounded-[12px] p-3 shadow-sm cursor-pointer transition-colors ${
        alerting || timeState.tone === "overtime"
          ? "border-destructive/50 bg-destructive/15"
          : timeState.tone === "ending" || timedOut
            ? "border-warning/60 bg-warning/20"
          : timeState.tone === "fresh"
            ? "border-info/40 bg-info/10"
          : booking.status === "in_progress"
            ? "border-primary/40 bg-primary/10"
            : "bg-card border-border hover:border-primary/60"
      }`}
    >
      {timeState.label && (
        <span
          className={`inline-block mb-1.5 rounded-full border px-2 py-0.5 text-[10px] font-bold ${TONE_PILL[timeState.tone]}`}
        >
          {timeState.label}
        </span>
      )}
      <div className="flex items-start justify-between gap-2 mb-1.5">
        <p className="text-[13px] font-bold text-foreground truncate">
          {booking.customerName}
        </p>
        <span className="text-[10px] font-mono text-muted-foreground shrink-0">
          {booking.bookingNumber ?? `#${booking.id.slice(0, 6)}`}
        </span>
      </div>

      <div className="text-[12px] text-muted-foreground space-y-0.5">
        <p className="truncate">
          {(booking.serviceLabel || booking.serviceDurationMinutes) && (
            <>
              {booking.serviceLabel ?? `${booking.serviceDurationMinutes} min service`}
              {booking.pricingType === "flat" ? " · Flat" : ""}
              {" · "}
            </>
          )}
          {formatPlacedAt(booking.createdAt)}
        </p>
        <OrderPaymentSummary
          className="pt-1"
          paid={booking.paid ? booking.totalAmount : 0}
          base={booking.price}
          coupon={booking.discountAmount}
          gst={booking.gstAmount}
        />
        {booking.assignedExpertName && (
          <p className="truncate text-foreground">
            <span className="text-muted-foreground">Expert: </span>
            {booking.assignedExpertName}{" "}
            <ExpertRatingPill expertId={booking.assignedExpertId} />
          </p>
        )}
      </div>

      {booking.extMinutes > 0 && (
        <p className="mt-2 inline-flex rounded-full border border-info/40 bg-info/10 px-2 py-0.5 text-[10px] font-bold text-info">
          ⏱ Extended +{booking.extMinutes >= 60
            ? `${Math.floor(booking.extMinutes / 60)} hr${booking.extMinutes % 60 ? ` ${booking.extMinutes % 60} min` : ""}`
            : `${booking.extMinutes} min`}
        </p>
      )}

      {(booking.tipAmount ?? 0) > 0 && (
        <p className="ml-1 mt-2 inline-flex rounded-full border border-success/40 bg-success/10 px-2 py-0.5 text-[10px] font-bold text-success">
          🎁 Tip received ₹{booking.tipAmount} · 100% to expert
        </p>
      )}

      {booking.staffNote && (
        <p
          title={booking.staffNote}
          className="mt-2 line-clamp-2 rounded-[8px] border border-warning/50 bg-warning/15 px-2 py-1 text-[11px] font-medium text-foreground"
        >
          📝 {booking.staffNote}
        </p>
      )}

      {(booking.onTheWayAt || booking.arrivedAt) && (
        <div className="mt-2 flex flex-wrap gap-1.5">
          {booking.onTheWayAt && (
            <span className="rounded-full border border-primary/30 bg-primary-tint px-2 py-0.5 text-[10px] font-bold text-primary">
              On the way · {clockTime(booking.onTheWayAt)}
            </span>
          )}
          {booking.arrivedAt && (
            <span className="rounded-full border border-success/40 bg-success/10 px-2 py-0.5 text-[10px] font-bold text-success">
              Arrived · {clockTime(booking.arrivedAt)}
            </span>
          )}
        </div>
      )}

      {onwayLate && (
        <div className="mt-2 rounded-[10px] border border-destructive bg-destructive/10 px-2 py-1.5 text-[11px] font-semibold text-destructive">
          <span className="block">Not on the way in time</span>
          <span className="block font-normal">
            {isAsap
              ? `Expert has not started out within ${journeyConfig.asapOnwayDeadlineMinutes} min of being assigned.`
              : `Expert should have been on the way ${journeyConfig.scheduledOnwayDeadlineBeforeSlotMinutes} min before the slot.`}
          </span>
        </div>
      )}

      {noExpertFound && (
        <div className="mt-2 rounded-[10px] border border-destructive bg-destructive/10 px-2 py-1.5 text-[11px] font-semibold text-destructive">
          <span className="block">No Expert found</span>
          <span className="block font-normal">
            Slot is close and nobody has accepted — assign someone manually.
          </span>
        </div>
      )}


      {isBroadcasting && (
        <div
          className={`mt-2 rounded-[10px] px-2 py-1.5 text-[11px] font-semibold flex items-center justify-between gap-2 border ${
            timedOut
              ? "border-warning text-warning bg-warning-tint/60"
              : "border-primary/30 text-primary bg-primary-tint"
          }`}
        >
          <span className="truncate">
            {timedOut
              ? "No response — assign manually"
              : `Broadcasting — ${formatElapsed(elapsedSec)}`}
          </span>
          <span className="shrink-0 font-bold">
            {eligibleQuery.isLoading && eligibleCount == null
              ? "…"
              : eligibleCount === 0
                ? "0 experts nearby"
                : `${eligibleCount ?? "—"} experts notified`}
          </span>
        </div>
      )}

      {isBroadcasting && booking.dispatchExhaustedAt && (
        <div className="mt-1.5 rounded-[10px] px-2 py-1.5 text-[11px] font-semibold border border-destructive text-destructive bg-destructive/10">
          <span className="block">
            Search radius maxed out — no qualified expert found
          </span>
          <span className="block font-normal">
            {autoCancelMinsLeft == null
              ? "Auto-refund pending"
              : autoCancelMinsLeft > 0
                ? `Auto-refund in ${autoCancelMinsLeft} min — assign manually to prevent it`
                : "Auto-refund processing…"}
          </span>
        </div>
      )}


      {canAct && booking.status === "confirmed" && (
        <ConfirmedActions
          bookingId={booking.id}
          dispatchNote={dispatchNote(booking, journeyConfig.dispatchLeadMinutes)}
        />
      )}
      {canAct && booking.status === "accepted" && (
        <AssignExpertInline bookingId={booking.id} />
      )}
      {canAct && isAssigned && (
        <ReassignExpertInline
          bookingId={booking.id}
          currentExpertId={booking.assignedExpertId}
          highlight={onwayLate}
        />
      )}
    </div>
  );
}

function formatElapsed(sec: number): string {
  if (sec < 60) return `${sec}s`;
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${m}m ${s.toString().padStart(2, "0")}s`;
}


function ConfirmedActions({
  bookingId,
  dispatchNote: note,
}: {
  bookingId: string;
  dispatchNote: string;
}) {
  const queryClient = useQueryClient();
  const rejectFn = useServerFn(rejectPendingBooking);
  const [rejectOpen, setRejectOpen] = useState(false);
  const [reason, setReason] = useState<RejectReason | "">("");

  const invalidate = () => {
    queryClient.invalidateQueries({ queryKey: ["pipeline", "board"] });
    queryClient.invalidateQueries({ queryKey: ["dashboard", "stats"] });
    queryClient.invalidateQueries({ queryKey: ["live-orders"] });
  };

  const rejectMut = useMutation({
    mutationFn: (r: RejectReason) =>
      rejectFn({ data: { bookingId, reason: r } }),
    onSuccess: () => {
      toast.success("Booking rejected");
      invalidate();
      setRejectOpen(false);
      setReason("");
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Failed"),
  });


  return (
    <div
      className="mt-3 pt-3 border-t border-border"
      onClick={(e) => e.stopPropagation()}
    >
      {!rejectOpen ? (
        <div className="flex items-center gap-2">
          <span className="flex-1 text-[11px] font-semibold text-muted-foreground">
            {note}
          </span>
          <button
            onClick={() => setRejectOpen(true)}
            className="h-8 px-3 rounded-[10px] border border-destructive text-destructive text-[12px] font-bold inline-flex items-center justify-center gap-1 hover:bg-red-50"
          >
            <X size={13} />
            Reject
          </button>
        </div>
      ) : (

        <div className="space-y-2">
          <select
            value={reason}
            onChange={(e) => setReason(e.target.value as RejectReason | "")}
            className="w-full h-8 px-2 rounded-[10px] border border-border bg-card text-[12px]"
          >
            <option value="">Reason…</option>
            {REJECT_REASONS.map((r) => (
              <option key={r} value={r}>
                {r.replace(/_/g, " ")}
              </option>
            ))}
          </select>
          <div className="flex items-center gap-2">
            <button
              disabled={!reason || rejectMut.isPending}
              onClick={() => reason && rejectMut.mutate(reason)}
              className="flex-1 h-8 rounded-[10px] bg-destructive text-white text-[12px] font-bold disabled:opacity-50"
            >
              {rejectMut.isPending ? "…" : "Confirm"}
            </button>
            <button
              onClick={() => {
                setRejectOpen(false);
                setReason("");
              }}
              className="flex-1 h-8 rounded-[10px] border border-border text-[12px] font-semibold"
            >
              Back
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

/** Manual hand-over of an already-assigned booking to another expert. */
function ReassignExpertInline({
  bookingId,
  currentExpertId,
  highlight,
}: {
  bookingId: string;
  currentExpertId: string | null;
  highlight: boolean;
}) {
  const queryClient = useQueryClient();
  const fetchExperts = useServerFn(listActiveExperts);
  const reassignFn = useServerFn(reassignExpert);
  const [open, setOpen] = useState(false);
  const [expertId, setExpertId] = useState("");

  const expertsQuery = useQuery({
    queryKey: ["pipeline", "reassignable-experts", bookingId],
    queryFn: () => fetchExperts({ data: { bookingId } }),
    enabled: open,
    retry: 1,
  });

  const mut = useMutation({
    mutationFn: () => reassignFn({ data: { bookingId, newExpertId: expertId } }),
    onSuccess: () => {
      toast.success("Booking reassigned");
      setOpen(false);
      setExpertId("");
      queryClient.invalidateQueries({ queryKey: ["pipeline", "board"] });
      queryClient.invalidateQueries({ queryKey: ["live-orders"] });
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Could not reassign"),
  });

  const experts = (expertsQuery.data ?? []).filter((x) => x.id !== currentExpertId);

  return (
    <div
      className="mt-3 border-t border-border pt-3"
      onClick={(e) => e.stopPropagation()}
    >
      {!open ? (
        <button
          type="button"
          onClick={() => setOpen(true)}
          className={`h-8 w-full rounded-[10px] border text-[12px] font-bold ${
            highlight
              ? "border-destructive bg-destructive text-white"
              : "border-border text-foreground hover:bg-muted"
          }`}
        >
          Reassign expert
        </button>
      ) : (
        <div className="space-y-2">
          <select
            value={expertId}
            onChange={(e) => setExpertId(e.target.value)}
            className="h-8 w-full rounded-[10px] border border-border bg-card px-2 text-[12px] text-foreground"
          >
            <option value="">
              {expertsQuery.isLoading ? "Loading experts…" : "Choose an expert"}
            </option>
            {experts.map((x) => (
              <option key={x.id} value={x.id}>
                {x.name}
              </option>
            ))}
          </select>
          <div className="flex gap-2">
            <button
              type="button"
              disabled={!expertId || mut.isPending}
              onClick={() => mut.mutate()}
              className="h-8 flex-1 rounded-[10px] bg-primary text-[12px] font-bold text-primary-foreground disabled:opacity-50"
            >
              {mut.isPending ? "Reassigning…" : "Confirm"}
            </button>
            <button
              type="button"
              onClick={() => {
                setOpen(false);
                setExpertId("");
              }}
              className="h-8 flex-1 rounded-[10px] border border-border text-[12px] font-semibold"
            >
              Cancel
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

function AssignExpertInline({ bookingId }: { bookingId: string }) {
  const queryClient = useQueryClient();
  const fetchExperts = useServerFn(listActiveExperts);
  const assignFn = useServerFn(assignExpertToBooking);
  const [expertId, setExpertId] = useState<string>("");

  const expertsQuery = useQuery({
    queryKey: ["pipeline", "assignable-experts", bookingId],
    queryFn: async () => {
      return await Promise.race([
        fetchExperts({ data: { bookingId } }),
        new Promise<never>((_, reject) =>
          window.setTimeout(
            () => reject(new Error("Request timed out after 10s")),
            10_000,
          ),
        ),
      ]);
    },
    retry: 1,
    retryDelay: 500,
  });

  const assignMut = useMutation({
    mutationFn: () => assignFn({ data: { bookingId, expertId } }),
    onSuccess: () => {
      toast.success("Expert assigned");
      queryClient.invalidateQueries({ queryKey: ["pipeline", "board"] });
      queryClient.invalidateQueries({ queryKey: ["dashboard", "stats"] });
      setExpertId("");
    },
    onError: (e) => {
      const msg = e instanceof Error ? e.message : "Failed to assign";
      toast.error(msg);
      queryClient.invalidateQueries({ queryKey: ["pipeline", "board"] });
    },
  });

  const experts = expertsQuery.data ?? [];
  const errMsg =
    expertsQuery.error instanceof Error
      ? expertsQuery.error.message
      : expertsQuery.isError
        ? "Couldn't load experts"
        : null;

  return (
    <div
      className="mt-3 pt-3 border-t border-border space-y-2"
      onClick={(e) => e.stopPropagation()}
    >
      {expertsQuery.isError ? (
        <div className="space-y-1">
          <p className="text-[11px] text-destructive px-1">{errMsg}</p>
          <button
            onClick={() => expertsQuery.refetch()}
            className="w-full h-8 rounded-[10px] border border-destructive text-destructive text-[12px] font-bold"
          >
            Retry
          </button>
        </div>
      ) : (
        <>
          <select
            value={expertId}
            onChange={(e) => setExpertId(e.target.value)}
            disabled={expertsQuery.isLoading}
            className="w-full h-8 px-2 rounded-[10px] border border-border bg-card text-[12px] disabled:opacity-60"
          >
            <option value="">
              {expertsQuery.isLoading
                ? "Loading experts…"
                : experts.length === 0
                  ? "No experts nearby"
                  : "Assign expert…"}
            </option>
            {experts.map((ex) => (
              <option key={ex.id} value={ex.id}>
                {ex.name}
                {ex.distanceKm != null ? ` · ${ex.distanceKm.toFixed(1)} km` : ""}
                  {(ex as { busy?: boolean }).busy ? " · Busy (assign as next order)" : ""}
              </option>
            ))}
          </select>
          <button
            disabled={!expertId || assignMut.isPending}
            onClick={() => assignMut.mutate()}
            className="w-full h-8 rounded-[10px] bg-primary text-primary-foreground text-[12px] font-bold inline-flex items-center justify-center gap-1 disabled:opacity-50"
          >
            <UserPlus size={13} />
            {assignMut.isPending ? "Assigning…" : "Confirm"}
          </button>
        </>
      )}
    </div>
  );
}

function CourierBoardCard({
  order,
  onOpen,
}: {
  order: CourierOrderRow;
  onOpen: () => void;
}) {
  return (
    <div
      onClick={onOpen}
      className={`bg-card border rounded-[12px] p-3 shadow-sm cursor-pointer transition-colors ${
        order.needs_ops_attention
          ? "border-warning bg-warning-tint/30"
          : "border-border hover:border-primary/60"
      }`}
    >
      <div className="flex items-start justify-between gap-2 mb-1.5">
        <p className="text-[13px] font-bold text-foreground truncate">
          {order.customerName ?? "Customer"}
        </p>
        <span className="text-[10px] font-mono text-muted-foreground shrink-0">
          {order.order_code}
        </span>
      </div>

      <span className="inline-flex items-center gap-1 rounded-full bg-primary-tint px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-primary">
        <Package size={11} /> Parcel
      </span>

      <div className="mt-1.5 text-[12px] text-muted-foreground space-y-0.5">
        {order.pickup_address && (
          <p className="truncate">Pick-up: {order.pickup_address}</p>
        )}
        {order.drop_address && (
          <p className="truncate">Drop: {order.drop_address}</p>
        )}
        <p>{formatPlacedAt(order.created_at)}</p>
        <OrderPaymentSummary
          className="pt-1"
          paid={String(order.payment_status ?? "").toLowerCase() === "paid" ? order.total_amount : 0}
          base={order.base_amount}
          coupon={order.discount_amount}
          gst={order.gst_amount}
        />
        <p className="truncate text-foreground">
          <span className="text-muted-foreground">Rider: </span>
          {order.riderName ?? "Searching…"}
        </p>
      </div>
    </div>
  );
}
