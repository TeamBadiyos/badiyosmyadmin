import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Sun, Save, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { useCity } from "@/lib/city-scope";
import { getSolarConfig, saveSolarConfig, type SolarPatch, type SolarPriceRow } from "@/lib/solar.functions";
import { SOLAR_DEFAULT_REQUIREMENTS, solarExpertPay } from "@/lib/solar";
import { ServiceHoursPanel } from "@/components/ops-panels";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";

export function useSolarConfig() {
  const { cityId } = useCity();
  const get = useServerFn(getSolarConfig), save = useServerFn(saveSolarConfig);
  const qc = useQueryClient();
  const query = useQuery({ queryKey: ["solar-config", cityId], enabled: !!cityId && cityId !== "all", queryFn: () => get({ data: { cityId: cityId ?? "" } }) });
  const mutation = useMutation({ mutationFn: (patch: SolarPatch) => save({ data: { cityId: cityId ?? "", patch } }), onSuccess: (data) => { qc.setQueryData(["solar-config", cityId], data); qc.invalidateQueries({ queryKey: ["slot-cap"] }); qc.invalidateQueries({ queryKey: ["slot-overrides"] }); qc.invalidateQueries({ queryKey: ["services"] }); toast.success("Solar settings saved"); }, onError: (e: Error) => toast.error(e.message) });
  return { query, mutation };
}

export function SolarPricingPage() {
  const { query, mutation } = useSolarConfig();
  const [draft, setDraft] = useState<Record<string, SolarPriceRow>>({});
  const rows = (query.data?.prices ?? []).map((p) => draft[p.id] ?? p);
  const pct = Number(query.data?.settings["solar_payout_percent"] ?? 70);
  const edit = (p: SolarPriceRow, patch: Partial<SolarPriceRow>) => setDraft((d) => ({ ...d, [p.id]: { ...p, ...patch } }));
  if (query.isError) return <p className="text-destructive">{query.error.message}</p>;
  return <section className="max-w-4xl space-y-5">
    <header className="flex items-center gap-3"><Sun className="text-warning" /><h2 className="text-lg font-bold">System size</h2></header>
    {query.isPending && <p className="text-muted-foreground">Loading…</p>}
    <div className="overflow-x-auto"><table className="w-full text-sm"><thead className="text-muted-foreground"><tr className="border-b border-border"><th className="py-3 text-left">System size</th><th className="py-3 text-left">MRP ₹ (excl. GST)</th><th className="py-3 text-left">Offer ₹ (excl. GST)</th><th className="py-3 text-left">Offer</th><th className="py-3 text-right">Expert pay (excl. GST)</th></tr></thead><tbody>{rows.map((p) => <tr key={p.id} className="border-b border-border"><td className="py-4 pr-4 font-semibold whitespace-nowrap">{p.label}{p.label === "Above 5 kW" && <span className="block font-normal text-xs text-muted-foreground">Per extra kW above 5</span>}</td><td className="py-4 pr-3"><Input aria-label={`${p.label} MRP`} className="w-24" type="number" min="1" step="0.01" value={p.mrp} disabled={!query.data?.canEdit} onChange={(e) => edit(p, { mrp: Number(e.target.value) })} /></td><td className="py-4 pr-3"><Input aria-label={`${p.label} offer price`} className="w-24" type="number" min="1" step="0.01" value={p.offer} disabled={!query.data?.canEdit} onChange={(e) => edit(p, { offer: Number(e.target.value) })} /></td><td><Switch aria-label={`${p.label} offer enabled`} checked={p.offer_on} disabled={!query.data?.canEdit} onCheckedChange={(on) => edit(p, { offer_on: on })} /></td><td className="text-right whitespace-nowrap">₹{solarExpertPay(p.offer_on ? p.offer : p.mrp, pct).toLocaleString("en-IN")}</td></tr>)}</tbody></table></div>
    {query.data?.canEdit && <Button disabled={mutation.isPending || !Object.keys(draft).length} onClick={() => mutation.mutate({ prices: rows }, { onSuccess: () => setDraft({}) })}><Save size={15} />Save prices</Button>}
  </section>;
}

export function SolarSettingsPage() {
  const { query, mutation } = useSolarConfig();
  const [tab, setTab] = useState("timings");
  const [lines, setLines] = useState<string[] | null>(null);
  const [pct, setPct] = useState<string | null>(null);
  const data = query.data;
  let requirements = SOLAR_DEFAULT_REQUIREMENTS;
  try { const value: unknown = JSON.parse(data?.settings["solar_requirements"] ?? "null"); if (Array.isArray(value)) requirements = value.map(String); } catch { /* defaults */ }
  const shown = lines ?? requirements;
  return <div className="flex flex-col gap-5 md:flex-row">
    <nav className="flex gap-2 overflow-x-auto md:w-48 md:shrink-0 md:flex-col">{["timings", "booking", "requirements", "status"].map((t) => <Button key={t} variant={tab === t ? "default" : "outline"} onClick={() => setTab(t)} className="justify-start capitalize">{t === "booking" ? "Booking & earnings" : t}</Button>)}</nav>
    <section className="max-w-3xl flex-1 space-y-5 min-w-0">
      {query.isError && <p className="text-destructive">{query.error.message}</p>}
      {tab === "timings" && <ServiceHoursPanel serviceKey="solar" title="Solar opening hours" />}
      {tab === "booking" && <><h2 className="text-lg font-bold">Scheduled booking</h2><div className="border-b border-border pb-4 text-sm">Hourly slots</div><label className="block space-y-2"><span className="text-sm font-semibold">Expert payout · % of net price (excluding GST)</span><div className="flex gap-3"><Input aria-label="Solar expert payout percentage" type="number" min="0.01" max="100" step="0.01" className="w-28" disabled={!data?.canEdit} value={pct ?? data?.settings["solar_payout_percent"] ?? "70"} onChange={(e) => setPct(e.target.value)} /><Button disabled={!data?.canEdit || pct == null || mutation.isPending} onClick={() => mutation.mutate({ settings: { solar_payout_percent: pct ?? "70" } }, { onSuccess: () => setPct(null) })}><Save size={15} />Save</Button></div></label></>}
      {tab === "requirements" && <><h2 className="text-lg font-bold">Customer requirements</h2>{shown.map((line, i) => <div key={i} className="flex items-center gap-2"><Input aria-label={`Requirement ${i + 1}`} value={line} maxLength={240} disabled={!data?.canEdit} onChange={(e) => setLines(shown.map((x, k) => k === i ? e.target.value : x))} /><Button size="icon" variant="ghost" aria-label={`Remove requirement ${i + 1}`} disabled={!data?.canEdit} onClick={() => setLines(shown.filter((_, k) => k !== i))}><Trash2 size={16} /></Button></div>)}<div className="flex gap-3"><Button variant="outline" disabled={!data?.canEdit || shown.length >= 15} onClick={() => setLines([...shown, ""])}><Plus size={15} />Add requirement</Button><Button disabled={!data?.canEdit || lines == null || mutation.isPending} onClick={() => mutation.mutate({ settings: { solar_requirements: JSON.stringify(shown) } }, { onSuccess: () => setLines(null) })}><Save size={15} />Save</Button></div></>}
      {tab === "status" && <><h2 className="text-lg font-bold">Clean Solar</h2><div className="flex items-center justify-between border-b border-border py-4"><span className="text-sm font-semibold">Enabled in this city</span><Switch aria-label="Solar enabled in this city" checked={data?.flag.is_active ?? false} disabled={!data?.canEdit || mutation.isPending} onCheckedChange={(enabled) => mutation.mutate({ enabled })} /></div><div className="flex gap-3">{(["live", "coming_soon"] as const).map((status) => <Button key={status} variant={data?.flag.status === status ? "default" : "outline"} disabled={!data?.canEdit || mutation.isPending} onClick={() => mutation.mutate({ status })}>{status === "live" ? "Live" : "Coming Soon"}</Button>)}</div></>}
    </section>
  </div>;
}