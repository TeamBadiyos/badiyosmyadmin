export type CCServiceFlag = { service_key: string; city_id: string | null; show_in_command_center: boolean };
const ALIASES: Record<string, string> = { maid: "clean", service: "clean_parent", clean_auto: "wash", grocery: "store", parcel: "courier" };
export function ccServiceVisible(flags: CCServiceFlag[] | undefined, key: string, cityId = "all"): boolean {
  if (!flags) return true;
  if (key === "clean_parent") return ["clean", "wash", "solar"].some(s => ccServiceVisible(flags, s, cityId));
  if (key === "rider") return ["store", "food", "courier"].some(s => ccServiceVisible(flags, s, cityId));
  const canonical = ALIASES[key] ?? key;
  if (canonical !== key) return ccServiceVisible(flags, canonical, cityId);
  const rows = flags.filter(f => f.service_key === canonical && (cityId === "all" || f.city_id === cityId));
  return rows.length === 0 ? !["clean", "wash", "solar", "store", "food", "courier"].includes(canonical) : rows.some(f => f.show_in_command_center);
}
export function showSummaryRow(visible: boolean, values: Record<string, number | null | undefined>, ready: boolean): boolean {
  return visible || !ready || Object.values(values).some(v => Number(v ?? 0) !== 0);
}
export function ccNavService(key: string): string | null {
  if (key.startsWith("maid-") || key === "clean-experts" || key === "clean-training") return "clean";
  if (key.startsWith("wash-")) return "wash";
  if (key.startsWith("solar-")) return "solar";
  if (key.startsWith("store-")) return "store";
  if (key.startsWith("food-")) return "food";
  if (key.startsWith("courier-")) return "courier";
  if (key === "live-board" || key === "live-stores" || key === "merchants") return "rider";
  return null;
}

export function ccCategoryService(slug?: string | null): string {
  if (slug?.startsWith("solar-cleaning")) return "solar";
  if (slug === "car-bike-wash") return "wash";
  if (slug === "courier-delivery" || slug === "bulk-delivery") return "courier";
  return "clean";
}
