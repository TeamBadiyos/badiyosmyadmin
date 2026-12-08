import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { getGlobalVisibility, setGlobalVisibility, setCCVisibility } from "@/lib/service-visibility.functions";

const CONTROLS = [
  ["clean_parent", "Clean"], ["clean", "Clean → Maid (Clean Home)"],
  ["wash", "Clean → Car/Bike Wash"], ["solar", "Clean → Solar Cleaning"],
  ["store", "Store"], ["food", "Food"], ["courier", "Parcel"],
] as const;
const STATUSES = [["live", "Live"], ["coming_soon", "Coming Soon"], ["temporarily_stopped", "Temporarily Stopped"], ["hidden", "Hidden"]] as const;

export function GlobalVisibilityPanel({ canWrite, onSaved }: { canWrite: boolean; onSaved: () => void }) {
  const fetchSettings = useServerFn(getGlobalVisibility);
  const save = useServerFn(setGlobalVisibility);
  const saveCC = useServerFn(setCCVisibility);
  const ccMutation = useMutation({ mutationFn: saveCC, onSuccess: async () => { await qc.invalidateQueries({ queryKey: ["services"] }); onSaved(); toast.success("Command Center visibility saved"); }, onError: (e) => toast.error(e.message) });
  const qc = useQueryClient();
  const [busy, setBusy] = useState<string | null>(null);
  const query = useQuery({ queryKey: ["services", "global-visibility"], queryFn: () => fetchSettings() });
  async function update(key: string, input: { serviceKey?: string; status?: string; showContest?: boolean }) {
    setBusy(key);
    try {
      await save({ data: input });
      await qc.invalidateQueries({ queryKey: ["services"] });
      onSaved();
      toast.success("Visibility saved");
    } catch (error) { toast.error(error instanceof Error ? error.message : "Save failed"); }
    finally { setBusy(null); }
  }
  if (query.isPending) return <p className="text-sm text-muted-foreground">Loading visibility…</p>;
  if (query.isError || !query.data) return <p role="alert" className="text-sm text-destructive">Could not load visibility settings.</p>;
  const settings = query.data;
  return <section className="w-full">
    <h2 className="mb-3 text-lg font-bold">Global Service Visibility</h2>
    <p className="mb-3 text-sm text-muted-foreground">Customer App status and Show in Command Center are independent. Finance and reports always include every service.</p>
    <div className="divide-y divide-border border-y border-border">
      {CONTROLS.map(([key, label]) => {
        const states = key === "clean_parent" ? settings.segments.filter(s => s.slug === "clean").map(s => s.status) : settings.services.filter(s => s.service_key === key).map(s => s.status);
        const current = new Set(states).size === 1 ? states[0] : null;
        const ccStates = settings.services.filter(s => key === "clean_parent" ? ["clean", "wash", "solar"].includes(s.service_key) : s.service_key === key);
        const ccOn = ccStates.some(s => s.show_in_command_center);
        return <div key={key} className="flex flex-wrap items-center justify-between gap-3 py-4">
          <span className="text-sm font-semibold">{label}</span>
          <div role="group" aria-label={`${label} status`} className="flex flex-wrap gap-1.5">
            {STATUSES.map(([status, title]) => <Button key={status} size="sm" variant={current === status ? "default" : "outline"} aria-pressed={current === status} disabled={!canWrite || busy !== null || ccMutation.isPending} onClick={() => void update(key, { serviceKey: key, status })}>{title}</Button>)}
          </div>
          <div className="flex items-center gap-2">
            <label htmlFor={`cc-visible-${key}`} className="text-sm">Show in Command Center</label>
            <Switch id={`cc-visible-${key}`} aria-label={`${label} Show in Command Center`} checked={ccOn} disabled={!canWrite || busy !== null || ccMutation.isPending} onCheckedChange={show => ccMutation.mutate({ data: { serviceKey: key, show } })} />
          </div>
        </div>;
      })}
      <div className="flex items-center justify-between gap-3 py-4">
        <label htmlFor="rewards-contest-visible" className="text-sm font-semibold">Show Contest in Rewards</label>
        <Switch id="rewards-contest-visible" checked={settings.show_contest_in_rewards} disabled={!canWrite || busy !== null || ccMutation.isPending} onCheckedChange={showContest => void update("contest", { showContest })} />
      </div>
    </div>
  </section>;
}