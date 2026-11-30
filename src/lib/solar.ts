export const SOLAR_SERVICE_ID = "17966c34-1360-4d34-91ca-2a2b95baf841";
export const SOLAR_OPTION_IDS = [
  "51f2c484-cb70-4bfa-8d09-d8574a8e3ae1",
  "51f2c484-cb70-4bfa-8d09-d8574a8e3ae2",
  "51f2c484-cb70-4bfa-8d09-d8574a8e3ae3",
] as const;
export const SOLAR_DEFAULT_REQUIREMENTS = ["Chhat pe paani ka connection", "Bijli ka point (electric point)", "Stool / seedhi (ladder)"];
export function solarPrice(kw: number, small = 149, medium = 249, extra = 59) {
  if (!Number.isFinite(kw) || kw <= 0 || kw > 1000) throw new Error("Invalid system size");
  return Math.round((kw <= 3 ? small : kw <= 5 ? medium : medium + (kw - 5) * extra) * 100) / 100;
}
export function solarExpertPay(netPrice: number, percent = 70) {
  if (!Number.isFinite(percent) || percent <= 0 || percent > 100) throw new Error("Payout must be greater than 0 and at most 100%");
  return Math.round(netPrice * percent) / 100;
}
export function solarSlotAllowed(slotType: string, minute: number, first = 540, last = 1140) {
  return slotType === "scheduled" && minute % 60 === 0 && minute >= first && minute <= last;
}
export function categoryServiceGroup(slug?: string | null): "clean" | "wash" | "solar" {
  return slug?.startsWith("solar-cleaning") ? "solar" : slug === "car-bike-wash" ? "wash" : "clean";
}