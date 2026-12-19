import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { CityServiceStatusCards } from "@/components/courier/service-status-section";
import { GlobalVisibilityPanel } from "@/components/global-visibility-panel";
import { WeeklyHoursSummary } from "@/components/ops-panels";
import { ServicePreviewTable } from "@/components/courier/service-hours-section";
import { listServiceControl } from "@/lib/service-control.functions";

export function ServicesPage({ onEditHours }: { onEditHours?: (serviceKey: string) => void } = {}) {
  const fetchControl = useServerFn(listServiceControl);
  const query = useQuery({ queryKey: ["services", "control"], queryFn: () => fetchControl(), retry: false });
  if (query.isPending) return <p className="text-sm text-muted-foreground">Loading services…</p>;
  if (query.isError || !query.data) return <p role="alert" className="text-sm text-destructive">You do not have access to service controls.</p>;
  return <div className="space-y-5">
    <GlobalVisibilityPanel canWrite={query.data.canWrite} onSaved={() => { void query.refetch(); }} />
    <CityServiceStatusCards flags={query.data.flags} canWrite={query.data.canWrite} onSaved={() => { void query.refetch(); }} />
    <WeeklyHoursSummary onEdit={key => onEditHours?.(key)} />
    <ServicePreviewTable canWrite={query.data.canWrite} />
  </div>;
}
