import { useState } from "react";
import { getRouteApi } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { getMEG, megAction, type MEGAction } from "@/lib/meg.functions";
import { ATTENDANCE_LABELS, megAttendance, travelSplit, type AttendanceStatus } from "@/lib/meg";
import { indiaToday } from "@/lib/adjustment-date";
const inr = (n: number) =>
  new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 2,
  }).format(n);
const input = "h-10 rounded-xl border border-border bg-background px-3 text-sm w-full";
const card = "rounded-2xl border border-border bg-card p-5 space-y-4";
type Role = "super_admin" | "ops_manager" | "area_partner" | "finance" | null;
function useMEGAction() {
  const run = useServerFn(megAction);
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (data: MEGAction) => run({ data }),
    onSuccess: () => {
      toast.success("Saved");
      qc.invalidateQueries({ queryKey: ["meg"] });
      qc.invalidateQueries({ queryKey: ["wallets"] });
      qc.invalidateQueries({ queryKey: ["experts"] });
      qc.invalidateQueries({ queryKey: ["fin-expenses"] });
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Unable to save"),
  });
}
export function MEGPage({ role }: { role: Role }) {
  const route = getRouteApi("/_authenticated/dashboard");
  const search = route.useSearch();
  const navigate = route.useNavigate();
  const month = search.megMonth ?? `${indiaToday().slice(0, 7)}-01`;
  const expert = search.megExpert ?? "";
  const fetch = useServerFn(getMEG);
  const action = useMEGAction();
  const [selected, setSelected] = useState<string[]>([]);
  const [cap, setCap] = useState("");
  const q = useQuery({
    queryKey: ["meg", month, expert],
    queryFn: () => fetch({ data: { month, ...(expert ? { expert } : {}) } }),
  });
  const update = (values: { megMonth?: string; megExpert?: string }) => {
    setSelected([]);
    navigate({ to: ".", search: (prev) => ({ ...prev, ...values }) });
  };
  const past = month < `${indiaToday().slice(0, 7)}-01`;
  const approve = (ids: string[]) => {
    if (
      window.confirm(
        "Approve and lock these statements? Positive top-ups will credit wallets once, dated today.",
      )
    )
      action.mutate({ action: "approve", ids });
  };
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">Minimum Earning Guarantee</h1>
          <p className="text-sm text-muted-foreground">
            Opt-in monthly guarantees · approval-only wallet top-ups
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <label className="text-sm">
            Month
            <input
              aria-label="MEG month"
              type="month"
              value={month.slice(0, 7)}
              onChange={(e) => e.target.value && update({ megMonth: `${e.target.value}-01` })}
              className={input}
            />
          </label>
          <label className="text-sm">
            Expert
            <select
              aria-label="MEG expert"
              className={input}
              value={expert}
              onChange={(e) => update({ megExpert: e.target.value || undefined })}
            >
              <option value="">All experts</option>
              {q.data?.experts.map((e) => (
                <option key={e.id} value={e.id}>
                  {e.name}
                </option>
              ))}
            </select>
          </label>
        </div>
      </div>
      <div className="rounded-xl bg-primary-tint p-4 text-sm">
        Leave: 1 daily rate · Half Day: ½ daily rate · Every 3 Lates: ½ daily rate. Daily rate =
        monthly amount ÷ calendar days. Debits, TDS and payouts do not reduce MEG earnings.
      </div>
      {q.isPending && <p>Loading MEG…</p>}
      {q.error && (
        <p role="alert" className="text-destructive">
          {q.error.message}
        </p>
      )}
      <div className={card}>
        <div className="flex flex-wrap justify-between gap-2">
          <h2 className="font-bold">Monthly statements</h2>
          <div className="flex gap-2">
            <Button
              variant="outline"
              disabled={!past || action.isPending}
              onClick={() =>
                action.mutate({ action: "generate", month, ...(expert ? { expert } : {}) })
              }
            >
              Generate now / Recalculate drafts
            </Button>
            {role === "super_admin" && (
              <Button
                disabled={!selected.length || action.isPending}
                onClick={() => approve(selected)}
              >
                Approve selected ({selected.length})
              </Button>
            )}
          </div>
        </div>
        {!past && (
          <p className="text-sm text-muted-foreground">
            Select a past month to generate statements. Current-month attendance can still be
            recorded.
          </p>
        )}
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-border text-left">
                <th className="p-3">Select</th>
                <th>Expert</th>
                <th>Status</th>
                <th>Eligible guarantee</th>
                <th>Earnings</th>
                <th>Top-up</th>
                <th>Action</th>
              </tr>
            </thead>
            <tbody>
              {q.data?.statements.map((s) => (
                <tr key={s.id} className="border-b border-border">
                  <td className="p-3">
                    <input
                      type="checkbox"
                      aria-label={`Select statement ${q.data.experts.find((e) => e.id === s.expert_id)?.name ?? s.expert_id}`}
                      checked={selected.includes(s.id)}
                      disabled={s.status === "approved" || role !== "super_admin"}
                      onChange={(e) =>
                        setSelected((v) =>
                          e.target.checked ? [...v, s.id] : v.filter((id) => id !== s.id),
                        )
                      }
                    />
                  </td>
                  <td>
                    <button
                      className="text-primary font-semibold"
                      onClick={() => update({ megExpert: s.expert_id })}
                    >
                      {q.data.experts.find((e) => e.id === s.expert_id)?.name ?? "Expert"}
                    </button>
                  </td>
                  <td className="capitalize">{s.status}</td>
                  <td>
                    {inr(
                      Number((s.breakdown as Record<string, unknown>)["eligible_guarantee"] ?? 0),
                    )}
                  </td>
                  <td>{inr(Number((s.breakdown as Record<string, unknown>)["earnings"] ?? 0))}</td>
                  <td className="font-bold">{inr(Number(s.top_up))}</td>
                  <td>
                    {s.status === "draft" && role === "super_admin" ? (
                      <Button size="sm" disabled={action.isPending} onClick={() => approve([s.id])}>
                        Approve
                      </Button>
                    ) : (
                      <span className="text-muted-foreground">Locked</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {q.data && !q.data.statements.length && (
          <p className="text-sm text-muted-foreground">
            No statements for this month. Enable MEG on an expert profile, then generate a past
            month.
          </p>
        )}
        <p className="text-xs text-muted-foreground">
          Up to 200 statements shown. Filter by expert for a complete individual breakdown. Approval
          date controls the existing payout eligibility.
        </p>
      </div>
      {expert && <MEGExpertCard key={expert} expertId={expert} role={role} month={month} />}
      {role === "super_admin" && (
        <div className={card}>
          <h2 className="font-bold">Travel Fee (Debit) settings</h2>
          <p className="text-sm text-muted-foreground">
            Maid share limit per booked hour. Unlinked entries require Maid pays full.
          </p>
          <div className="flex items-end gap-3">
            <label className="text-sm">
              Hourly cap (₹)
              <input
                aria-label="Travel hourly cap"
                type="number"
                min="0"
                step="0.01"
                className={input}
                placeholder={String(q.data?.cap ?? 20)}
                value={cap}
                onChange={(e) => setCap(e.target.value)}
              />
            </label>
            <Button
              disabled={cap === "" || action.isPending}
              onClick={() => action.mutate({ action: "cap", cap: Number(cap) })}
            >
              Save cap
            </Button>
          </div>
          <p className="text-sm">
            193 historical manual debits migrated; balances, amounts, original notes and accounting
            dates preserved.
          </p>
        </div>
      )}
    </div>
  );
}
export function MEGExpertCard({
  expertId,
  role,
  month: providedMonth,
}: {
  expertId: string;
  role: Role;
  month?: string;
}) {
  const [localMonth, setLocalMonth] = useState(`${indiaToday().slice(0, 7)}-01`);
  const month = providedMonth ?? localMonth;
  const fetch = useServerFn(getMEG);
  const action = useMEGAction();
  const [editing, setEditing] = useState(false);
  const [enabled, setEnabled] = useState(false);
  const [amount, setAmount] = useState("");
  const [from, setFrom] = useState("");
  const [day, setDay] = useState("");
  const [status, setStatus] = useState<AttendanceStatus>("present");
  const [note, setNote] = useState("");
  const [travelOpen, setTravelOpen] = useState(false);
  const q = useQuery({
    queryKey: ["meg", month, expertId],
    queryFn: () => fetch({ data: { month, expert: expertId } }),
    enabled: role === "super_admin" || role === "ops_manager",
  });
  if (role !== "super_admin" && role !== "ops_manager") return null;
  const cfg = q.data?.settings[0];
  const statement = q.data?.statements[0];
  const locked = statement?.status === "approved";
  const days = new Date(Number(month.slice(0, 4)), Number(month.slice(5, 7)), 0).getDate();
  const eligibleFrom = statement?.effective_from ?? cfg?.effective_from;
  const eligibleDays = eligibleFrom
    ? Array.from(
        { length: days },
        (_, i) => `${month.slice(0, 7)}-${String(i + 1).padStart(2, "0")}`,
      ).filter((d) => d >= eligibleFrom)
    : [];
  const counts = { leave: 0, half_day: 0, late: 0 };
  q.data?.attendance
    .filter((a) => eligibleDays.includes(a.attendance_date))
    .forEach((a) => {
      if (a.status in counts) counts[a.status as keyof typeof counts]++;
    });
  const live = megAttendance(
    Number(statement?.monthly_amount ?? cfg?.monthly_amount ?? 0),
    days,
    eligibleDays.length,
    counts.leave,
    counts.half_day,
    counts.late,
    0,
  );
  const startEdit = () => {
    setEnabled(cfg?.enabled ?? false);
    setAmount(String(cfg?.monthly_amount ?? 8000));
    setFrom(cfg?.effective_from ?? indiaToday());
    setEditing(true);
  };
  return (
    <section className={card}>
      <div className="flex flex-wrap justify-between gap-2">
        <h2 className="text-lg font-bold">Minimum Earning Guarantee</h2>
        {role === "super_admin" && (
          <Button variant="outline" onClick={startEdit}>
            Edit MEG setup
          </Button>
        )}
      </div>
      {q.error && (
        <p role="alert" className="text-destructive">
          {q.error.message}
        </p>
      )}
      <p className="text-sm">
        {cfg?.enabled ? "ON" : "OFF"} · {inr(Number(cfg?.monthly_amount ?? 0))} monthly · Effective
        from {cfg?.effective_from ?? "Not set"}
      </p>
      {editing && (
        <div className="grid gap-3 sm:grid-cols-3">
          <label className="flex items-center gap-2 text-sm">
            <Switch
              checked={enabled}
              onCheckedChange={setEnabled}
              aria-label="Enable Minimum Earning Guarantee"
            />
            MEG enabled
          </label>
          <label className="text-sm">
            Monthly amount (₹)
            <input
              aria-label="MEG monthly amount"
              className={input}
              type="number"
              min="0"
              step="0.01"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
            />
          </label>
          <label className="text-sm">
            Effective from
            <input
              aria-label="MEG effective from"
              className={input}
              type="date"
              value={from}
              onChange={(e) => setFrom(e.target.value)}
            />
          </label>
          <p className="text-xs text-muted-foreground sm:col-span-3">
            Changes apply to newly generated statements. Existing drafts keep their amount/date
            snapshot; approved statements stay locked.
          </p>
          <Button
            disabled={action.isPending || !from || amount === ""}
            onClick={() =>
              action.mutate(
                { action: "setup", expert: expertId, enabled, amount: Number(amount), from },
                { onSuccess: () => setEditing(false) },
              )
            }
          >
            Save MEG setup
          </Button>
          <Button variant="ghost" onClick={() => setEditing(false)}>
            Cancel setup edit
          </Button>
        </div>
      )}
      {(cfg?.enabled || statement) && (
        <>
          <div className="flex justify-between gap-2">
            <h3 className="font-semibold">Attendance calendar {locked ? "· Locked" : ""}</h3>
            {!providedMonth && (
              <input
                aria-label="Attendance month"
                type="month"
                className={`${input} max-w-44`}
                value={month.slice(0, 7)}
                onChange={(e) => e.target.value && setLocalMonth(`${e.target.value}-01`)}
              />
            )}
          </div>
          <p className="text-sm">
            Present {eligibleDays.length - counts.leave - counts.half_day - counts.late} ·
            Holiday/Leave {counts.leave} · Half Day {counts.half_day} · Late {counts.late} · Late
            half-day deductions {Math.floor(counts.late / 3)}
          </p>
          <div className="grid grid-cols-7 gap-2">
            {["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map((label) => (
              <span key={label} className="text-center text-xs font-semibold text-muted-foreground">
                {label}
              </span>
            ))}
            {Array.from({ length: new Date(`${month}T00:00:00Z`).getUTCDay() }, (_, i) => (
              <span key={`blank-${i}`} aria-hidden="true" />
            ))}
            {Array.from({ length: days }, (_, i) => {
              const d = `${month.slice(0, 7)}-${String(i + 1).padStart(2, "0")}`;
              const a = q.data?.attendance.find((a) => a.attendance_date === d);
              const eligible = eligibleDays.includes(d);
              return (
                <button
                  key={d}
                  aria-label={`Attendance ${d}`}
                  disabled={locked || !cfg?.enabled || !eligible || d > indiaToday()}
                  onClick={() => {
                    setDay(d);
                    setStatus((a?.status as AttendanceStatus) ?? "present");
                    setNote(a?.note ?? "");
                  }}
                  className={`min-h-16 rounded-lg border p-2 text-xs ${!eligible ? "border-border bg-muted text-muted-foreground" : a?.status && a.status !== "present" ? "border-primary bg-primary-tint text-primary" : "border-border bg-background text-foreground"} disabled:opacity-60`}
                >
                  <b className="block text-sm">{i + 1}</b>
                  {eligible
                    ? ATTENDANCE_LABELS[(a?.status as AttendanceStatus) ?? "present"]
                    : "Not eligible"}
                </button>
              );
            })}
          </div>
          {day && !locked && (
            <div className="space-y-3 rounded-xl border border-border p-3">
              <h4 className="font-semibold">Mark {day}</h4>
              <label className="block text-sm">
                Status
                <select
                  aria-label="Attendance status"
                  className={input}
                  value={status}
                  onChange={(e) => setStatus(e.target.value as AttendanceStatus)}
                >
                  {Object.entries(ATTENDANCE_LABELS).map(([key, label]) => (
                    <option value={key} key={key}>
                      {label}
                    </option>
                  ))}
                </select>
              </label>
              <label className="block text-sm">
                Note
                <textarea
                  aria-label="Attendance note"
                  value={note}
                  maxLength={1000}
                  onChange={(e) => setNote(e.target.value)}
                  className="w-full rounded-xl border border-border bg-background p-3 text-sm"
                />
              </label>
              <Button
                disabled={action.isPending}
                onClick={() =>
                  action.mutate(
                    { action: "attendance", expert: expertId, date: day, status, note },
                    { onSuccess: () => setDay("") },
                  )
                }
              >
                Save attendance
              </Button>
            </div>
          )}
          <p className="text-sm">
            Daily guarantee {inr(live.perDay)} · Attendance deductions {inr(live.deductions)} ·
            Eligible guarantee {inr(live.guarantee)}
          </p>
        </>
      )}
      {statement && (
        <div>
          <h3 className="font-semibold mb-3">
            {statement.status === "approved" ? "Approved" : "Draft"} statement breakdown
          </h3>
          <dl className="grid gap-3 sm:grid-cols-3">
            {Object.entries(statement.breakdown as Record<string, unknown>).map(([k, v]) => (
              <div key={k} className="rounded-xl bg-muted p-3">
                <dt className="text-xs text-muted-foreground capitalize">
                  {k.replaceAll("_", " ")}
                </dt>
                <dd className="font-semibold">
                  {typeof v === "number"
                    ? [
                        "days_in_month",
                        "eligible_days",
                        "present",
                        "leave",
                        "half_days",
                        "lates",
                        "late_half_day_equivalents",
                      ].includes(k)
                      ? v
                      : inr(v)
                    : String(v)}
                </dd>
              </div>
            ))}
          </dl>
          <p className="mt-3 text-xs text-muted-foreground">
            {locked
              ? `Approved ${statement.approved_at ? new Date(statement.approved_at).toLocaleString() : ""}. Locked; wallet credit ${statement.ledger_id ? "posted once" : "not needed (zero top-up)"}.`
              : "Attendance edits require Recalculate drafts before reviewing the breakdown. Approval recalculates before posting."}
          </p>
        </div>
      )}
      <div className="flex justify-between gap-3">
        <h3 className="font-semibold">Travel Fee (Debit)</h3>
        {role === "super_admin" && (
          <Button variant="outline" onClick={() => setTravelOpen(true)}>
            Add travel debit
          </Button>
        )}
      </div>
      {q.data?.travel.map((t) => (
        <div key={t.id} className="border-b border-border py-2 text-sm">
          <b>{inr(Number(t.maid_amount))} maid debit</b> · {inr(Number(t.company_extra))} company
          extra · {t.adjustment_date}
          <p className="text-muted-foreground">
            {t.note} · {t.payer_choice === "maid_full" ? "Maid pays full" : "Company pays extra"}
            {t.original_type ? " · Migrated manual debit" : ""}
          </p>
        </div>
      ))}
      {q.data?.history.length ? (
        <details>
          <summary className="cursor-pointer text-sm font-semibold">Change history</summary>
          {q.data.history.map((h) => (
            <div key={h.id} className="mt-2 text-xs text-muted-foreground">
              {new Date(h.created_at).toLocaleString()} · {h.action.replaceAll("_", " ")} · Actor{" "}
              {h.actor_id}
              <pre className="whitespace-pre-wrap break-words">
                {JSON.stringify(h.after_state, null, 2)}
              </pre>
            </div>
          ))}
        </details>
      ) : null}
      {travelOpen && <TravelDebitDialog expertId={expertId} onClose={() => setTravelOpen(false)} />}
    </section>
  );
}
export function TravelDebitDialog({
  expertId,
  onClose,
}: {
  expertId: string;
  onClose: () => void;
}) {
  const fetch = useServerFn(getMEG);
  const action = useMEGAction();
  const [booking, setBooking] = useState("");
  const [amount, setAmount] = useState("");
  const [choice, setChoice] = useState("");
  const [note, setNote] = useState("");
  const [date, setDate] = useState(indiaToday());
  const q = useQuery({
    queryKey: ["meg", `${indiaToday().slice(0, 7)}-01`, expertId],
    queryFn: () => fetch({ data: { month: `${indiaToday().slice(0, 7)}-01`, expert: expertId } }),
  });
  const b = q.data?.bookings.find((b) => b.id === booking);
  const hours = b?.service_duration_minutes ? Number(b.service_duration_minutes) / 60 : null;
  const preview = travelSplit(
    Number(amount) || 0,
    hours,
    q.data?.cap ?? 20,
    choice === "company_extra" && hours !== null ? "company_extra" : "maid_full",
  );
  return (
    <div
      className="fixed inset-0 z-[60] bg-foreground/50 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="travel-debit-title"
    >
      <div className={`${card} w-full max-w-lg max-h-[90dvh] overflow-y-auto`}>
        <h2 id="travel-debit-title" className="text-lg font-bold">
          Travel Fee (Debit)
        </h2>
        <p className="text-sm text-muted-foreground">
          Separate from outer-zone Travel Fee credits. This posts a wallet debit immediately.
        </p>
        {q.error && <p role="alert">{q.error.message}</p>}
        <label className="block text-sm">
          Linked booking (optional)
          <select
            aria-label="Travel linked booking"
            className={input}
            value={booking}
            onChange={(e) => {
              setBooking(e.target.value);
              setChoice("");
            }}
          >
            <option value="">No linked booking</option>
            {q.data?.bookings.map((b) => (
              <option key={b.id} value={b.id}>
                {b.booking_number ?? b.id} · {Number(b.service_duration_minutes ?? 0) / 60} hours ·{" "}
                {b.scheduled_date}
              </option>
            ))}
          </select>
        </label>
        <label className="block text-sm">
          Actual travel amount (₹)
          <input
            aria-label="Actual travel amount"
            className={input}
            type="number"
            min="0.01"
            step="0.01"
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
          />
        </label>
        <p className="text-sm">
          {preview.cap === null
            ? "No cap can be calculated without booked hours."
            : `Cap ${inr(preview.cap)} · Extra ${inr(preview.overCap ?? 0)}`}
        </p>
        <label className="block text-sm">
          Who pays?
          <select
            aria-label="Travel payer choice"
            className={input}
            value={choice}
            onChange={(e) => setChoice(e.target.value)}
          >
            <option value="">Choose for this entry</option>
            <option value="maid_full">Maid pays full</option>
            <option value="company_extra" disabled={hours === null}>
              Company pays extra
            </option>
          </select>
        </label>
        <p className="rounded-xl bg-primary-tint p-3 text-sm">
          Maid debit {inr(preview.maid)} · Company cost {inr(preview.companyExtra)}
        </p>
        <label className="block text-sm">
          Adjustment date
          <input
            aria-label="Travel adjustment date"
            className={input}
            type="date"
            max={indiaToday()}
            value={date}
            onChange={(e) => setDate(e.target.value)}
          />
        </label>
        <label className="block text-sm">
          Note
          <textarea
            aria-label="Travel debit note"
            maxLength={1000}
            className="w-full rounded-xl border border-border bg-background p-3 text-sm"
            value={note}
            onChange={(e) => setNote(e.target.value)}
          />
        </label>
        <p className="text-xs text-muted-foreground">
          Travel entries are immutable after posting. Check amount, booking and payer before saving.
        </p>
        <div className="flex justify-end gap-2">
          <Button variant="outline" disabled={action.isPending} onClick={onClose}>
            Cancel travel debit
          </Button>
          <Button
            disabled={
              q.isPending ||
              q.isError ||
              action.isPending ||
              !choice ||
              !note.trim() ||
              !date ||
              !(Number(amount) > 0)
            }
            onClick={() =>
              action.mutate(
                {
                  action: "travel",
                  expert: expertId,
                  booking: booking || null,
                  amount: Number(amount),
                  choice: choice as "maid_full" | "company_extra",
                  note,
                  date,
                },
                { onSuccess: onClose },
              )
            }
          >
            Post travel debit
          </Button>
        </div>
      </div>
    </div>
  );
}
