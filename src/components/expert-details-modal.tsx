import { PartyAgreementCard } from "@/components/agreements";
import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { X, ExternalLink, Check, Ban, RotateCcw, Pencil, UserRound, Plus } from "lucide-react";
import { toast } from "sonner";
import {
  getExpert,
  kycDecision,
  signStorageUrl,
  forceExpertOffline,
  type KycStatus,
  TRAINING_DAYS,
} from "@/lib/experts.functions";
import { MEGExpertCard } from "@/components/meg-page";
import { ExpertTrainingModeCard } from "@/components/expert-training-mode-card";
import { ExpertGrowthPartnerCard } from "@/components/expert-growth-partner-card";
import { ExpertLocationMap } from "@/components/expert-location-map";
import { ExpertWorkReport } from "@/components/expert-work-report";
import {
  listExpertSkills,
  listActiveServiceCategories,
  assignPartnerSkill,
  decidePartnerSkill,
} from "@/lib/partner-skills.functions";


type StaffRole = "super_admin" | "ops_manager" | "area_partner" | "finance";

const KYC_STYLES: Record<KycStatus, string> = {
  pending: "bg-amber-50 text-amber-700",
  approved: "bg-emerald-50 text-emerald-700",
  rejected: "bg-red-50 text-red-700",
};

const inr = new Intl.NumberFormat("en-IN", {
  style: "currency",
  currency: "INR",
  maximumFractionDigits: 0,
});

export function ExpertDetailsModal({
  expertId,
  role,
  onClose,
  onEdit,
}: {
  expertId: string;
  role: StaffRole | null;
  onClose: () => void;
  onEdit?: () => void;
}) {
  const queryClient = useQueryClient();
  const fetch = useServerFn(getExpert);
  const decide = useServerFn(kycDecision);
  const sign = useServerFn(signStorageUrl);
  const fetchSkills = useServerFn(listExpertSkills);
  const forceOffline = useServerFn(forceExpertOffline);

  const offlineMut = useMutation({
    mutationFn: () => forceOffline({ data: { expertId } }),
    onSuccess: () => {
      toast.success("Expert forced offline");
      queryClient.invalidateQueries({ queryKey: ["experts"] });
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Failed"),
  });

  const { data: skills = [] } = useQuery({
    queryKey: ["partner-skills", "expert", expertId],
    queryFn: () => fetchSkills({ data: { expertId } }),
    staleTime: 30_000,
  });
  const approvedSkills = skills.filter((s) => s.status === "approved");

  const { data, isLoading, isError, error } = useQuery({
    queryKey: ["experts", "details", expertId],
    queryFn: () => fetch({ data: { id: expertId } }),
  });

  const canManage = role === "super_admin" || role === "ops_manager";
  const canReset = role === "super_admin";

  const fetchCategories = useServerFn(listActiveServiceCategories);
  const assignSkill = useServerFn(assignPartnerSkill);
  const decideSkill = useServerFn(decidePartnerSkill);
  const [pickedCategory, setPickedCategory] = useState("");

  const { data: categories = [] } = useQuery({
    queryKey: ["service-categories", "active"],
    queryFn: () => fetchCategories({ data: undefined }),
    staleTime: 60_000,
    enabled: canManage,
  });
  const assignable = categories.filter(
    (c) => !approvedSkills.some((s) => s.categoryId === c.id),
  );

  const skillMutation = useMutation({
    mutationFn: async (
      p: { type: "add"; categoryId: string } | { type: "remove"; skillId: string },
    ): Promise<void> => {
      if (p.type === "add") {
        await assignSkill({ data: { expertId, serviceCategoryId: p.categoryId } });
      } else {
        await decideSkill({ data: { skillId: p.skillId, decision: "rejected" } });
      }
    },
    onSuccess: () => {
      setPickedCategory("");
      setActionError(null);
      queryClient.invalidateQueries({ queryKey: ["partner-skills"] });
    },
    onError: (e) => setActionError(e instanceof Error ? e.message : "Action failed"),
  });


  const [rejectOpen, setRejectOpen] = useState(false);
  const [reason, setReason] = useState("");
  const [actionError, setActionError] = useState<string | null>(null);
  const [photoUrl, setPhotoUrl] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    if (!data?.photoUrl) { setPhotoUrl(null); return; }
    if (/^https?:\/\//i.test(data.photoUrl)) { setPhotoUrl(data.photoUrl); return; }
    (async () => {
      try {
        const res = await sign({ data: { bucket: "expert-photos", path: data.photoUrl! } });
        if (!cancelled) setPhotoUrl(res.url);
      } catch { /* ignore */ }
    })();
    return () => { cancelled = true; };
  }, [data?.photoUrl, sign]);

  const mutation = useMutation({
    mutationFn: (payload: { decision: KycStatus; reason?: string }) =>
      decide({ data: { expertId, decision: payload.decision, reason: payload.reason } }),
    onSuccess: () => {
      setRejectOpen(false); setReason(""); setActionError(null);
      queryClient.invalidateQueries({ queryKey: ["experts", "details", expertId] });
      queryClient.invalidateQueries({ queryKey: ["experts", "list"] });
    },
    onError: (e) => setActionError(e instanceof Error ? e.message : "Action failed"),
  });

  async function openDoc(path: string) {
    try {
      const res = await sign({ data: { bucket: "expert-kyc-docs", path } });
      window.open(res.url, "_blank", "noopener,noreferrer");
    } catch (e) {
      setActionError(e instanceof Error ? e.message : "Could not open document");
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-start sm:items-center justify-center p-0 sm:p-6 bg-foreground/50"
      role="dialog"
      aria-modal="true"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="bg-card w-full sm:max-w-[760px] h-[100dvh] sm:h-auto max-h-[100dvh] sm:max-h-[92dvh] sm:rounded-[24px] overflow-hidden shadow-xl flex flex-col"
      >
        <header className="flex items-center justify-between px-6 py-4 border-b border-border shrink-0">
          <div>
            <p className="text-[11px] font-bold uppercase tracking-wide text-muted-foreground">Expert</p>
            <h2 className="text-[18px] font-bold text-foreground">
              {data?.name ?? (isLoading ? "Loading…" : "—")}
              {data && (
                <span className="ml-2 align-middle inline-flex items-center px-2 py-0.5 rounded-full bg-warning/20 text-foreground text-[12px] font-bold">
                  {data.avgRating != null
                    ? `★ ${data.avgRating.toFixed(1)} (${data.ratingCount})`
                    : "No rating yet"}
                </span>
              )}
            </h2>
            {data && (
              <p className="text-[12px] text-muted-foreground mt-0.5">
                This week (Mon–today): <b className="text-foreground">{(data.lastWeekMinutes / 60).toFixed(1)} hrs</b>
                {" · "}This month: <b className="text-foreground">{(data.monthMinutes / 60).toFixed(1)} hrs</b>
              </p>
            )}
          </div>
          <div className="flex items-center gap-2">
            {onEdit && (
              <button
                onClick={onEdit}
                className="h-10 px-3 rounded-[12px] border border-border text-foreground font-semibold text-[13px] inline-flex items-center gap-2 hover:bg-muted"
              >
                <Pencil size={14} /> Edit
              </button>
            )}
            <button onClick={onClose} aria-label="Close" className="w-9 h-9 rounded-full flex items-center justify-center text-muted-foreground hover:bg-muted">
              <X size={20} />
            </button>
          </div>
        </header>

        <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain px-4 sm:px-6 pt-6 pb-16 sm:pb-6 space-y-6">
          {isLoading && <p className="text-[14px] text-muted-foreground">Loading…</p>}
          {isError && (
            <p className="text-[14px] text-destructive">
              {(error as Error)?.message ?? "Failed to load expert."}
            </p>
          )}
          {data && (
            <>
              <section className="flex items-start gap-4">
                <div className="w-20 h-20 rounded-full bg-primary-tint text-primary flex items-center justify-center overflow-hidden shrink-0">
                  {photoUrl ? (
                    <img src={photoUrl} alt="" className="w-full h-full object-cover" />
                  ) : (
                    <UserRound size={28} />
                  )}
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <Badge className={KYC_STYLES[data.kycStatus]}>KYC {data.kycStatus}</Badge>
                  <Badge className={data.status === "active" ? "bg-primary-tint text-primary" : "bg-muted text-muted-foreground"}>
                    {data.status}
                  </Badge>
                  <Badge className="bg-slate-100 text-slate-700">Level {data.level}</Badge>
                  <Badge className="bg-blue-50 text-blue-700">Wallet {inr.format(data.walletBalance)}</Badge>
                  <Badge className="bg-slate-100 text-slate-700">
                    Deposit {data.securityDepositStatus}
                  </Badge>
                  <Badge className="bg-emerald-50 text-emerald-700">
                    {approvedSkills.length} approved skill{approvedSkills.length === 1 ? "" : "s"}
                  </Badge>
                  <Badge
                    className={
                      data.isOnline
                        ? data.isBusy
                          ? "bg-amber-50 text-amber-700"
                          : "bg-emerald-50 text-emerald-700"
                        : "bg-muted text-muted-foreground"
                    }
                  >
                    {data.isOnline ? (data.isBusy ? "Online — busy" : "Online") : "Offline"}
                  </Badge>
                </div>
              </section>

              <section className="bg-background border border-border rounded-[18px] p-4 flex items-center justify-between gap-3 flex-wrap">
                <div>
                  <h3 className="text-[11px] font-bold uppercase tracking-wide text-muted-foreground">
                    Last seen
                  </h3>
                  <p className="text-[14px] text-foreground mt-1">
                    {data.lastSeenAt
                      ? new Date(data.lastSeenAt).toLocaleString("en-GB", { day: "2-digit", month: "2-digit", year: "numeric", hour: "numeric", minute: "2-digit", hour12: true, timeZone: "Asia/Kolkata" })
                      : "No location ping yet"}
                  </p>
                </div>
                {canManage && data.isOnline && (
                  <button
                    onClick={() => offlineMut.mutate()}
                    disabled={offlineMut.isPending}
                    className="h-10 px-4 rounded-[12px] border border-destructive text-destructive text-[13px] font-bold hover:bg-red-50 disabled:opacity-50"
                  >
                    {offlineMut.isPending ? "…" : "Force offline"}
                  </button>
                )}
              </section>

              <ExpertLocationMap lat={data.currentLat} lng={data.currentLng} updatedAt={data.lastSeenAt} />

              <ExpertWorkReport expertId={data.id} />

              <section className="bg-background border border-border rounded-[18px] p-4">
                <div className="flex items-center justify-between gap-3 mb-3">
                  <h3 className="text-[11px] font-bold uppercase tracking-wide text-muted-foreground">
                    Skills / Categories
                  </h3>
                  {canManage && (
                    <div className="flex items-center gap-2">
                      <select
                        value={pickedCategory}
                        onChange={(e) => setPickedCategory(e.target.value)}
                        className="h-9 px-2 rounded-[12px] border border-border bg-card text-[13px] min-w-[160px]"
                      >
                        <option value="">Select category…</option>
                        {assignable.map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.name}
                            {c.isActive === false ? " (inactive)" : ""}
                          </option>
                        ))}
                      </select>
                      <button
                        disabled={!pickedCategory || skillMutation.isPending}
                        onClick={() =>
                          skillMutation.mutate({ type: "add", categoryId: pickedCategory })
                        }
                        className="h-9 px-3 rounded-[12px] bg-primary text-white font-bold text-[13px] inline-flex items-center gap-1 disabled:opacity-50"
                      >
                        <Plus size={14} /> Add Skill
                      </button>
                    </div>
                  )}
                </div>
                {approvedSkills.length === 0 ? (
                  <p className="text-[13px] text-muted-foreground">No approved skills yet.</p>
                ) : (
                  <div className="flex flex-wrap gap-2">
                    {approvedSkills.map((s) => (
                      <div
                        key={s.id}
                        className="rounded-[14px] border border-emerald-200 bg-emerald-50 px-3 py-2"
                      >
                        <div className="flex items-center gap-2">
                          <span className="text-[13px] font-semibold text-emerald-800">
                            {s.categoryName}
                          </span>
                          {canManage && (
                            <button
                              aria-label={`Remove ${s.categoryName}`}
                              disabled={skillMutation.isPending}
                              onClick={() =>
                                skillMutation.mutate({ type: "remove", skillId: s.id })
                              }
                              className="text-emerald-700 hover:text-destructive disabled:opacity-50"
                            >
                              <X size={14} />
                            </button>
                          )}
                        </div>
                        <p className="text-[11px] text-emerald-700/80 mt-0.5">
                          {s.approvedByName ? `By ${s.approvedByName}` : "By —"}
                          {s.approvedAt
                            ? ` · ${new Date(s.approvedAt).toLocaleString("en-GB", { day: "2-digit", month: "2-digit", year: "numeric", hour: "numeric", minute: "2-digit", hour12: true, timeZone: "Asia/Kolkata" })}`
                            : ""}
                        </p>
                      </div>
                    ))}
                  </div>
                )}
              </section>


              <section className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <Card title="Contact">
                  <Row label="Phone" value={data.phone} mono />
                  <Row label="Address" value={data.address ?? "—"} />
                  <Row
                    label="Zones"
                    value={
                      data.zoneNames?.length
                        ? data.zoneNames.join(", ")
                        : data.zoneName ?? "Unassigned"
                    }
                  />

                </Card>
                <Card title="Bank">
                  <Row label="Bank" value={data.bankName ?? "—"} />
                  <Row label="Holder" value={data.bankAccountHolderName ?? "—"} />
                  <Row label="Account" value={data.bankAccountNumber ?? "—"} mono />
                  <Row label="IFSC" value={data.bankIfsc ?? "—"} mono />
                </Card>
              </section>

              <PartyAgreementCard partyType="expert" partyId={expertId} />

              <section className="bg-background border border-border rounded-[18px] p-4">
                <div className="flex items-center justify-between mb-3">
                  <h3 className="text-[13px] font-bold uppercase tracking-wide text-muted-foreground">
                    KYC review
                  </h3>
                  <Badge className={KYC_STYLES[data.kycStatus]}>{data.kycStatus}</Badge>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 mb-4">
                  <DocLink label="Aadhaar" path={data.kycAadhaarPath} onOpen={openDoc} />
                  <DocLink label="PAN" path={data.kycPanPath} onOpen={openDoc} />
                  <DocLink label="Address proof" path={data.kycAddressProofPath} onOpen={openDoc} />
                  <DocLink label="Bank proof" path={data.kycBankProofPath} onOpen={openDoc} />
                </div>

                {data.kycStatus === "rejected" && data.kycRejectionReason && (
                  <p className="text-[13px] text-red-700 bg-red-50 border border-red-100 rounded-[12px] p-3 mb-3">
                    <span className="font-bold uppercase text-[11px] tracking-wide mr-2">Reason</span>
                    {data.kycRejectionReason}
                  </p>
                )}

                {canManage && data.kycStatus === "pending" && !rejectOpen && (
                  <div className="flex flex-wrap gap-2">
                    <button
                      disabled={mutation.isPending}
                      onClick={() => mutation.mutate({ decision: "approved" })}
                      className="h-11 px-4 rounded-[14px] bg-primary text-white font-bold text-[14px] disabled:opacity-50 inline-flex items-center gap-2"
                    >
                      <Check size={16} /> Approve KYC
                    </button>
                    <button
                      onClick={() => setRejectOpen(true)}
                      className="h-11 px-4 rounded-[14px] border border-destructive text-destructive font-bold text-[14px] inline-flex items-center gap-2 hover:bg-red-50"
                    >
                      <Ban size={16} /> Reject KYC
                    </button>
                  </div>
                )}

                {canManage && rejectOpen && (
                  <div className="rounded-[14px] border border-border bg-card p-3 space-y-3">
                    <label className="text-[12px] font-bold uppercase tracking-wide text-muted-foreground">
                      Rejection reason
                    </label>
                    <input
                      value={reason}
                      onChange={(e) => setReason(e.target.value)}
                      placeholder="Explain why KYC is being rejected"
                      className="w-full h-11 px-3 rounded-[14px] border border-border bg-card text-[14px]"
                    />
                    <div className="flex flex-wrap gap-2">
                      <button
                        disabled={!reason.trim() || mutation.isPending}
                        onClick={() => mutation.mutate({ decision: "rejected", reason })}
                        className="h-11 px-4 rounded-[14px] bg-destructive text-white font-bold text-[14px] disabled:opacity-50 inline-flex items-center gap-2"
                      >
                        <Ban size={16} />
                        {mutation.isPending ? "Rejecting…" : "Confirm reject"}
                      </button>
                      <button
                        onClick={() => { setRejectOpen(false); setReason(""); }}
                        className="h-11 px-4 rounded-[14px] border border-border text-foreground font-semibold text-[14px]"
                      >
                        Back
                      </button>
                    </div>
                  </div>
                )}

                {canReset && data.kycStatus !== "pending" && (
                  <button
                    disabled={mutation.isPending}
                    onClick={() => mutation.mutate({ decision: "pending" })}
                    className="mt-3 h-10 px-3 rounded-[12px] border border-border text-foreground font-semibold text-[13px] inline-flex items-center gap-2 hover:bg-muted"
                  >
                    <RotateCcw size={14} /> Reset to Pending
                  </button>
                )}

                {actionError && (
                  <p className="mt-3 text-[12px] text-destructive">{actionError}</p>
                )}
              </section>
              <MEGExpertCard expertId={expertId} role={role} />
              <ExpertTrainingModeCard
                expertId={data.id}
                name={data.name}
                mode={data.mode}
                ordersCompleted={data.trainingOrdersCompleted}
                completedAt={data.trainingCompletedAt}
                canChange={role === "super_admin"}
              />
              <ExpertGrowthPartnerCard expertId={data.id} canChange={role === "super_admin"} />
              <section>
                <h3 className="text-[13px] font-bold uppercase tracking-wide text-muted-foreground mb-2">
                  Joining, jacket & training
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 mb-3">
                  <div className="rounded-[14px] border border-border p-3">
                    <p className="text-[11px] font-bold uppercase text-muted-foreground">Joining date</p>
                    <p className="text-[14px] font-semibold">{data.joiningDate ? new Date(data.joiningDate).toLocaleDateString("en-GB", { day: "2-digit", month: "2-digit", year: "numeric", timeZone: "Asia/Kolkata" }) : "—"}</p>
                  </div>
                  <div className={`rounded-[14px] border p-3 ${data.jacketIssued ? "border-primary/40 bg-primary/5" : "border-warning/50 bg-warning/10"}`}>
                    <p className="text-[11px] font-bold uppercase text-muted-foreground">Jacket</p>
                    <p className="text-[14px] font-semibold">
                      {data.jacketIssued ? `Given ✅${data.jacketIssuedAt ? ` · ${new Date(data.jacketIssuedAt).toLocaleDateString("en-GB", { day: "2-digit", month: "2-digit", year: "numeric", timeZone: "Asia/Kolkata" })}` : ""}` : "Not given yet"}
                    </p>
                  </div>
                  <div className={`rounded-[14px] border p-3 ${data.trainingDone === TRAINING_DAYS.length ? "border-primary/40 bg-primary/5" : "border-border"}`}>
                    <p className="text-[11px] font-bold uppercase text-muted-foreground">Training</p>
                    <p className="text-[14px] font-semibold">{data.trainingDone}/{TRAINING_DAYS.length} days {data.trainingDone === TRAINING_DAYS.length ? "✅" : ""}</p>
                  </div>
                </div>
                <div className="space-y-1.5">
                  {TRAINING_DAYS.map((d) => {
                    const e = data.training[d.key];
                    return (
                      <div key={d.key} className="flex items-start gap-3 rounded-[12px] border border-border px-3 py-2 text-[13px]">
                        <span className={`mt-0.5 shrink-0 w-5 h-5 rounded-full flex items-center justify-center text-[11px] font-bold ${e?.done ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground"}`}>
                          {e?.done ? "✓" : d.key.slice(-1)}
                        </span>
                        <div className="min-w-0 flex-1">
                          <p><span className="font-bold">{d.title}</span> — <span className="text-muted-foreground">{d.description}</span></p>
                          {e?.notes && <p className="text-muted-foreground italic">{e.notes}</p>}
                        </div>
                        <span className="shrink-0 text-[12px] text-muted-foreground">
                          {e?.done ? (e.date ? new Date(e.date).toLocaleDateString("en-GB", { day: "2-digit", month: "2-digit", year: "numeric", timeZone: "Asia/Kolkata" }) : "Done") : "Pending"}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </section>
              {data.reviews.length > 0 && (
                <section>
                  <h3 className="text-[13px] font-bold uppercase tracking-wide text-muted-foreground mb-2">
                    Customer ratings ({data.reviews.length})
                  </h3>
                  <div className="space-y-2">
                    {data.reviews.map((r) => (
                      <div key={r.bookingId} className="rounded-[12px] border border-border p-3">
                        <div className="flex items-center justify-between gap-2 text-[12px]">
                          <span className="font-bold text-foreground">★ {r.rating}/5 · {r.serviceLabel ?? "Order"}</span>
                          <span className="text-muted-foreground">
                            {new Date(r.date).toLocaleDateString("en-GB", { day: "2-digit", month: "2-digit", year: "numeric", timeZone: "Asia/Kolkata" })}
                          </span>
                        </div>
                        {r.reviewText && <p className="text-[13px] text-muted-foreground mt-1">“{r.reviewText}”</p>}
                      </div>
                    ))}
                  </div>
                </section>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}

function Card({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="bg-background border border-border rounded-[18px] p-4">
      <h3 className="text-[11px] font-bold uppercase tracking-wide text-muted-foreground mb-2">{title}</h3>
      <div className="space-y-1">{children}</div>
    </div>
  );
}

function Row({ label, value, mono }: { label: string; value: string; mono?: boolean }) {
  return (
    <div className="flex items-start gap-2 py-1">
      <span className="text-[11px] font-bold uppercase tracking-wide text-muted-foreground w-24 shrink-0 pt-0.5">
        {label}
      </span>
      <span className={`text-[13px] text-foreground break-all ${mono ? "font-mono" : ""}`}>{value}</span>
    </div>
  );
}

function Badge({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <span className={`inline-flex items-center px-2.5 py-1 rounded-full text-[11px] font-bold uppercase tracking-wide ${className ?? ""}`}>
      {children}
    </span>
  );
}

function DocLink({ label, path, onOpen }: { label: string; path: string | null; onOpen: (p: string) => void }) {
  return (
    <div className="border border-border rounded-[14px] p-3 flex items-center justify-between gap-2">
      <div className="min-w-0">
        <p className="text-[11px] font-bold uppercase tracking-wide text-muted-foreground">{label}</p>
        <p className="text-[13px] text-foreground truncate">
          {path ? path.split("/").pop() : <span className="italic text-muted-foreground">Not uploaded</span>}
        </p>
      </div>
      {path && (
        <button
          onClick={() => onOpen(path)}
          className="w-9 h-9 rounded-full flex items-center justify-center text-primary hover:bg-primary-tint shrink-0"
          aria-label={`Open ${label}`}
        >
          <ExternalLink size={16} />
        </button>
      )}
    </div>
  );
}
