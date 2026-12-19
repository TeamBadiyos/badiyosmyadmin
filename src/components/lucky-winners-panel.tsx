import { useLuckyWrite } from "@/lib/lucky-access";
import { useMemo, useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { Pencil, Plus, Trash2, Trophy, UserPlus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { formatPhone } from "@/lib/phone";
import { winnerPhoneKeys, type PrizeList } from "@/lib/lucky-winner-eligibility";
import {
  adjustLeaderboardReferrals,
  getLuckyHistory,
  removeLuckyWinner,
  setLuckyWinner,
  updateLuckyWinner,
  type getLuckyCampaignDetail,
  type LuckyPrize,
  type LuckyCouponAward,
} from "@/lib/lucky-draw.functions";
import { LuckyMediaUpload } from "@/components/lucky-media-upload";

type Detail = Awaited<ReturnType<typeof getLuckyCampaignDetail>>;
type Winner = Detail["overview"]["winners"][number];
type Member = Detail["overview"]["enrolments"][number];
const errMsg = (e: unknown) => (e instanceof Error ? e.message : String(e));
const STATUS: Record<Winner["status"], string> = { selected: "Selected", notified: "Notified", delivered: "Delivered" };

/** Draft winners grouped by prize with change / add / remove / status / photo. */
export function WinnersEditor({
  campaignId,
  type,
  prizes,
  winners,
  members,
  couponAwards,
  onChanged,
}: {
  campaignId: string;
  type: "lucky_draw" | "leaderboard";
  prizes: LuckyPrize[];
  winners: Winner[];
  members: Member[];
  couponAwards: LuckyCouponAward[];
  onChanged: () => void;
}) {
  const canWrite = useLuckyWrite();
  const [pick, setPick] = useState<{ prizeId: string; winnerId: string | null } | null>(null);
  const [edit, setEdit] = useState<Winner | null>(null);
  const removeFn = useServerFn(removeLuckyWinner);
  const remove = useMutation({
    mutationFn: (id: string) => removeFn({ data: { _winner_id: id } }),
    onSuccess: () => { toast.success("Winner removed"); onChanged(); },
    onError: (e) => toast.error(errMsg(e)),
  });
  const list = prizes.filter((p) => p.prize_type === type).sort((a, b) => (a.rank_from ?? a.sort_no) - (b.rank_from ?? b.sort_no));
  if (list.length === 0) return <p className="text-sm text-muted-foreground">No prizes.</p>;
  return (
    <div className="space-y-3">
      {list.map((p) => {
        const ws = winners.filter((w) => w.prize_id === p.id);
        return (
          <Card key={p.id}>
            <CardHeader className="flex flex-row items-center justify-between py-3">
              <CardTitle className="flex items-center gap-2 text-sm">
                <Trophy className="h-4 w-4 text-primary" /> {p.name}
                <span className="text-xs font-normal text-muted-foreground">
                  {ws.length}/{p.quantity}{type === "leaderboard" ? ` · Rank ${p.rank_from}–${p.rank_to}` : ""}
                </span>
              </CardTitle>
              {canWrite && ws.length < p.quantity && (
                <Button size="sm" variant="outline" onClick={() => setPick({ prizeId: p.id, winnerId: null })}>
                  <Plus className="mr-1 h-4 w-4" /> Add winner
                </Button>
              )}
            </CardHeader>
            <CardContent className="overflow-x-auto pt-0">
              {ws.length === 0 ? (
                <p className="text-xs text-muted-foreground">No winner yet.</p>
              ) : (
                <table className="w-full text-sm">
                  <tbody>
                    {ws.map((w) => (
                      <tr key={w.id} className="border-t">
                        <td className="py-1.5">{w.rank ? `#${w.rank}` : ""}</td>
                        <td>
                          {w.full_name ?? "—"} {w.offline && <Badge variant="outline">Offline</Badge>}
                        </td>
                        <td>{formatPhone(w.phone) || "—"}</td>
                        <td className="font-mono text-xs">{w.entry_no ?? "—"}</td>
                        <td><Badge variant={w.status === "delivered" ? "default" : "secondary"}>{STATUS[w.status]}</Badge></td>
                        {/^[\s]*free 1 hour booking[\s*]*$/i.test(p.name) && (
                          <td className="whitespace-nowrap px-2 py-1.5 text-xs">
                            {(() => {
                              const phoneKey = (w.phone ?? "").replace(/\D/g, "").slice(-10);
                              const award = couponAwards.find((a) => a.winner_id === w.id && (canWrite ? a.person_key === phoneKey : a.coupon_status !== "Cancelled"));
                              return <div className="space-y-1">
                                <div>Coupon: <Badge variant="outline">{award?.coupon_status ?? "Not issued"}</Badge></div>
                                <div className="text-muted-foreground">Notification: {award?.notification_status ?? "Pending"}</div>
                                {award && <div className="text-muted-foreground">Until {new Date(award.expires_at).toLocaleDateString("en-IN")}</div>}
                              </div>;
                            })()}
                          </td>
                        )}
                        <td>{w.photo_url && <img src={w.photo_url} alt="" className="h-8 w-8 rounded object-cover" />}</td>
                        <td className="whitespace-nowrap text-right">
                          <Button disabled={!canWrite} size="sm" variant="ghost" onClick={() => setPick({ prizeId: p.id, winnerId: w.id })}>Change winner</Button>
                          <Button disabled={!canWrite} size="icon" variant="ghost" className="h-8 w-8" aria-label="Edit details" onClick={() => setEdit(w)}><Pencil className="h-3.5 w-3.5" /></Button>
                          <Button disabled={!canWrite} size="icon" variant="ghost" className="h-8 w-8" aria-label="Remove" onClick={() => confirm("Remove this winner?") && remove.mutate(w.id)}><Trash2 className="h-3.5 w-3.5" /></Button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </CardContent>
          </Card>
        );
      })}
      {pick && (
        <PickWinnerDialog campaignId={campaignId} type={type} {...pick} members={members} winners={winners} onClose={() => setPick(null)} onDone={() => { setPick(null); onChanged(); }} />
      )}
      {edit && <WinnerDetailsDialog winner={edit} onClose={() => setEdit(null)} onDone={() => { setEdit(null); onChanged(); }} />}
    </div>
  );
}

function PickWinnerDialog({
  campaignId, type, prizeId, winnerId, members, winners, onClose, onDone,
}: { campaignId: string; type: PrizeList; prizeId: string; winnerId: string | null; members: Member[]; winners: Winner[]; onClose: () => void; onDone: () => void }) {
  const [tab, setTab] = useState<"list" | "manual">("list");
  const [q, setQ] = useState("");
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const fn = useServerFn(setLuckyWinner);
  const winnerPhones = useMemo(() => winnerPhoneKeys(winners, type, winnerId), [winners, type, winnerId]);
  const found = useMemo(() => {
    const s = q.trim().toLowerCase();
    if (!s) return members.slice(0, 30);
    return members.filter((m) => [m.full_name, m.phone, m.entry_no, ...(m.tickets ?? [])].some((v) => (v ?? "").toLowerCase().includes(s))).slice(0, 30);
  }, [members, q]);
  const save = useMutation({
    mutationFn: (v: { userId: string | null }) =>
      fn({ data: { _campaign_id: campaignId, _winner_id: winnerId, _prize_id: prizeId, _user_id: v.userId, _offline_name: v.userId ? null : name, _offline_phone: v.userId ? null : phone } }),
    onSuccess: () => { toast.success("Winner saved"); onDone(); },
    onError: (e) => toast.error(errMsg(e)),
  });
  const choose = (m: Member) => {
    if (winnerPhones.has((m.phone ?? "").replace(/\D/g, "").slice(-10))) return toast.error("This person already has a prize in this list");
    save.mutate({ userId: m.user_id });
  };
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-lg">
        <DialogHeader><DialogTitle>{winnerId ? "Change winner" : "Add winner"}</DialogTitle></DialogHeader>
        <div className="flex gap-2">
          <Button size="sm" variant={tab === "list" ? "default" : "outline"} onClick={() => setTab("list")}>Choose from list</Button>
          <Button size="sm" variant={tab === "manual" ? "default" : "outline"} onClick={() => setTab("manual")}><UserPlus className="mr-1 h-4 w-4" /> Add manually</Button>
        </div>
        {tab === "list" ? (
          <div className="space-y-2">
            <Input placeholder="Search name, phone, ticket no." value={q} onChange={(e) => setQ(e.target.value)} />
            <div className="divide-y rounded-md border">
              {found.map((m) => {
                const taken = winnerPhones.has((m.phone ?? "").replace(/\D/g, "").slice(-10));
                return (
                  <Button key={m.user_id} variant="ghost" disabled={save.isPending || taken} onClick={() => choose(m)}
                    className="flex h-auto w-full items-center justify-between gap-2 rounded-none px-3 py-2 text-left text-sm">
                    <span className="min-w-0 truncate">{m.full_name ?? "—"} · {formatPhone(m.phone)}</span>
                    <span className="shrink-0 font-mono text-xs text-muted-foreground">{taken ? "Already won" : m.entry_no}</span>
                  </Button>
                );
              })}
              {found.length === 0 && <p className="p-3 text-sm text-muted-foreground">No members found.</p>}
            </div>
          </div>
        ) : (
          <div className="space-y-2">
            <div><Label>Name</Label><Input value={name} onChange={(e) => setName(e.target.value)} /></div>
            <div><Label>Phone</Label><Input value={phone} placeholder="+91XXXXXXXXXX" onChange={(e) => setPhone(e.target.value)} /></div>
            <p className="text-xs text-muted-foreground">If this phone belongs to an existing customer it is linked automatically; otherwise saved as Offline.</p>
            <DialogFooter><Button disabled={save.isPending} onClick={() => save.mutate({ userId: null })}>Save winner</Button></DialogFooter>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}

function WinnerDetailsDialog({ winner, onClose, onDone }: { winner: Winner; onClose: () => void; onDone: () => void }) {
  const [status, setStatus] = useState(winner.status);
  const [photo, setPhoto] = useState(winner.photo_url ?? "");
  const [note, setNote] = useState(winner.note ?? "");
  const fn = useServerFn(updateLuckyWinner);
  const save = useMutation({
    mutationFn: () => fn({ data: { _winner_id: winner.id, _status: status, _photo_url: photo, _note: note } }),
    onSuccess: () => { toast.success("Saved"); onDone(); },
    onError: (e) => toast.error(errMsg(e)),
  });
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <DialogHeader><DialogTitle>{winner.full_name ?? "Winner"}</DialogTitle></DialogHeader>
        <div className="space-y-3">
          <div>
            <Label>Status</Label>
            <select value={status} onChange={(e) => setStatus(e.target.value as Winner["status"])} className="h-10 w-full rounded-md border bg-card px-3 text-sm">
              {Object.entries(STATUS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select>
          </div>
          <LuckyMediaUpload label="Photo (optional)" kind="winner" value={photo} onChange={setPhoto} />
          <div><Label>Note (optional)</Label><Textarea value={note} onChange={(e) => setNote(e.target.value)} /></div>
        </div>
        <DialogFooter><Button disabled={save.isPending} onClick={() => save.mutate()}>Save</Button></DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** Leaderboard list with "Edit referrals" (manual +/- adjustment, leaderboard only). */
export function LeaderboardTable({ campaignId, members, onChanged }: { campaignId: string; members: Member[]; onChanged: () => void }) {
  const canWrite = useLuckyWrite();
  const [edit, setEdit] = useState<Member | null>(null);
  const [delta, setDelta] = useState("");
  const [reason, setReason] = useState("");
  const fn = useServerFn(adjustLeaderboardReferrals);
  const save = useMutation({
    mutationFn: () => {
      if (!edit) throw new Error("Select a member first");
      return fn({ data: { _campaign_id: campaignId, _user_id: edit.user_id, _delta: Number(delta), _reason: reason } });
    },
    onSuccess: () => { toast.success("Leaderboard updated"); setEdit(null); onChanged(); },
    onError: (e) => toast.error(errMsg(e)),
  });
  const rows = [...members].sort((a, b) => a.lb_rank - b.lb_rank);
  return (
    <Card>
      <CardContent className="overflow-x-auto pt-6">
        <table className="w-full text-sm">
          <thead className="text-left text-muted-foreground">
            <tr><th className="py-1">Rank</th><th>Name</th><th>Phone</th><th>Referrals</th><th /></tr>
          </thead>
          <tbody>
            {rows.slice(0, 500).map((m) => (
              <tr key={m.user_id} className="border-t">
                <td className="py-1.5">{m.lb_rank}</td>
                <td>{m.full_name ?? "—"}</td>
                <td>{formatPhone(m.phone) || "—"}</td>
                <td>
                  {m.lb_referrals}
                  {m.adjustment !== 0 && (
                    <span className="text-xs text-muted-foreground"> ({m.real_referrals} {m.adjustment > 0 ? "+" : "−"} {Math.abs(m.adjustment)} manual)</span>
                  )}
                </td>
                <td className="text-right">
                  <Button disabled={!canWrite} size="sm" variant="ghost" onClick={() => { setEdit(m); setDelta(""); setReason(""); }}>Edit referrals</Button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </CardContent>
      <Dialog open={!!edit} onOpenChange={(o) => !o && setEdit(null)}>
        <DialogContent>
          <DialogHeader><DialogTitle>Edit referrals · {edit?.full_name ?? ""}</DialogTitle></DialogHeader>
          <p className="text-xs text-muted-foreground">
            Real referrals: {edit?.real_referrals} · Current manual: {edit?.adjustment}. Affects only leaderboard count and rank.
          </p>
          <div><Label>Adjustment (+ or −)</Label><Input type="number" step={1} value={delta} onChange={(e) => setDelta(e.target.value)} placeholder="e.g. 3 or -2" /></div>
          <div><Label>Reason (required)</Label><Textarea value={reason} onChange={(e) => setReason(e.target.value)} /></div>
          <DialogFooter>
            <Button disabled={save.isPending || !delta || Number(delta) === 0 || !reason.trim()} onClick={() => save.mutate()}>Save</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Card>
  );
}

const ACTION_LABEL: Record<string, string> = {
  lucky_draw_run: "Draw run", leaderboard_winners_generated: "Leaderboard winners generated", winners_draft_cleared: "Draft cleared",
  winner_added: "Winner added", winner_changed: "Winner changed", winner_updated: "Winner details updated", winner_removed: "Winner removed",
  winners_published: "Published", winners_unpublished: "Unpublished", leaderboard_referral_adjusted: "Referral adjustment",
  winners_edits_published: "Latest edits published", winner_coupon_issued: "Coupon issued",
  winner_coupon_cancelled: "Unused coupon cancelled", winner_coupon_claimed: "Coupon linked to account",
  winner_coupon_restored: "Original coupon restored",
  winner_coupon_used: "Coupon used", winner_coupon_notification_pending: "Notification pending",
  winner_coupon_notification_sent: "Notification sent",
  offline_entry_edited: "Entry edited",
};

export function LuckyHistory({ campaignId }: { campaignId: string }) {
  const fn = useServerFn(getLuckyHistory);
  const { data = [] } = useQuery({ queryKey: ["lucky-history", campaignId], queryFn: () => fn({ data: { _campaign_id: campaignId } }) });
  const describe = (r: (typeof data)[number]) => {
    const a = (r.after ?? {}) as Record<string, unknown>;
    if (r.action === "offline_entry_edited") return `${String(a.ticket_no ?? "")} · ${String(a.full_name ?? "")} · ${String(a.phone ?? "")}`;
    if (r.action === "leaderboard_referral_adjusted") return `${Number(a.delta) > 0 ? "+" : ""}${a.delta} → ${a.count} · ${a.reason}`;
    if (r.action === "winners_draft_cleared") return String(((r.before ?? {}) as Record<string, unknown>).type ?? "");
    if (r.action.startsWith("winner_coupon_")) return `${String(a.award_id ?? "").slice(0, 8)}${a.expires_at ? ` · Until ${new Date(String(a.expires_at)).toLocaleDateString("en-IN")}` : ""}`;
    return "";
  };
  return (
    <Card>
      <CardContent className="overflow-x-auto pt-6">
        {data.length === 0 ? <p className="text-sm text-muted-foreground">No history yet.</p> : (
          <table className="w-full text-sm">
            <thead className="text-left text-muted-foreground"><tr><th className="py-1">When</th><th>Who</th><th>Action</th><th>Details</th></tr></thead>
            <tbody>
              {data.map((r) => (
                <tr key={r.id} className="border-t">
                  <td className="py-1 whitespace-nowrap">{new Date(r.at).toLocaleString("en-IN")}</td>
                  <td>{r.by}</td>
                  <td>{ACTION_LABEL[r.action] ?? r.action}</td>
                  <td className="text-xs text-muted-foreground">{describe(r)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </CardContent>
    </Card>
  );
}
