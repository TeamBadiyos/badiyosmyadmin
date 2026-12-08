import { describe, expect, it } from "vitest";
import { ccServiceVisible, ccNavService, ccCategoryService, visibleSummaryRows, totalSummary, type CCServiceFlag } from "./cc-visibility";
const flags: CCServiceFlag[] = ["clean", "wash", "solar", "store", "food", "courier"].map(service_key => ({ service_key, city_id: "latur", show_in_command_center: service_key === "clean" }));
describe("independent Command Center visibility", () => {
  it("keeps Maid and hides all five disabled services", () => {
    expect(ccServiceVisible(flags, "maid")).toBe(true);
    for (const key of ["wash", "solar", "store", "food", "parcel"]) expect(ccServiceVisible(flags, key)).toBe(false);
  });
  it("maps operational aliases without hiding neutral choices", () => {
    expect(ccServiceVisible(flags, "clean_auto")).toBe(false);
    expect(ccServiceVisible(flags, "grocery")).toBe(false);
    expect(ccServiceVisible(flags, "website")).toBe(true);
    expect(ccServiceVisible(flags, "all")).toBe(true);
  });
  it("keeps a mixed rider card when Store OR Food OR Parcel is visible", () => {
    expect(ccServiceVisible(flags, "rider")).toBe(false);
    for (const service of ["store", "food", "courier"]) expect(ccServiceVisible(flags.map(f => ({ ...f, show_in_command_center: f.service_key === service })), "rider")).toBe(true);
  });
  it("uses selected city, and any visible permitted city for All cities", () => {
    const multi = [...flags, { service_key: "wash", city_id: "other", show_in_command_center: true }];
    expect(ccServiceVisible(multi, "wash", "latur")).toBe(false);
    expect(ccServiceVisible(multi, "wash", "other")).toBe(true);
    expect(ccServiceVisible(multi, "wash", "all")).toBe(true);
  });
  it("keeps the Clean parent if any child is shown", () => {
    expect(ccServiceVisible(flags, "clean_parent")).toBe(true);
    expect(ccServiceVisible(flags.map(f => ({ ...f, show_in_command_center: false })), "clean_parent")).toBe(false);
  });
  it("maps each service navigation group but never finance, reports or visibility settings", () => {
    for (const [nav, service] of [["maid-bookings", "clean"], ["clean-experts", "clean"], ["wash-settings", "wash"], ["solar-team", "solar"], ["store-orders", "store"], ["food-orders", "food"], ["courier-riders", "courier"]]) expect(ccNavService(nav!)).toBe(service);
    for (const nav of ["fin-refunds", "fin-overview", "reports", "services", "tax-settings"]) expect(ccNavService(nav)).toBeNull();
  });
  for (const period of ["Today", "Yesterday", "7 days", "30 days"]) {
    it(`${period}: hides OFF services even with orders, refunds and money; retains ON zero rows`, () => {
      const rows = [
        { r: { key: "maid" }, orders: 2, cancelled: 0, gross: 200, discount: 10, refund: 0, net: 190, earning: 40 },
        { r: { key: "wash" }, orders: 0, cancelled: 0, gross: 0, discount: 0, refund: 0, net: 0, earning: 0 },
        { r: { key: "store" }, orders: 3, cancelled: 1, gross: 100, discount: 0, refund: 25, net: 75, earning: 15 },
        { r: { key: "food" }, orders: 0, cancelled: 0, gross: 0, discount: 0, refund: 0, net: 0, earning: 0 },
      ];
      const shown = visibleSummaryRows(rows, key => ccServiceVisible(flags, key));
      expect(shown.map(x => x.r.key)).toEqual(["maid"]);
      expect(visibleSummaryRows(rows, () => true)).toHaveLength(4);
      expect(rows).toHaveLength(4);
    });
    it(`${period}: Total includes only shown rows, never hidden refunds or earnings`, () => {
      const rows = [
        { r: { key: "maid" }, orders: 2, cancelled: 1, gross: 200, discount: 10, refund: 20, net: 170, earning: 40 },
        { r: { key: "solar" }, orders: 1, cancelled: 0, gross: 50, discount: 0, refund: 0, net: 50, earning: 10 },
        { r: { key: "store" }, orders: 0, cancelled: 1, gross: 0, discount: 0, refund: 25, net: -25, earning: -5 },
      ];
      const shown = visibleSummaryRows(rows, key => key === "maid" || key === "solar");
      expect(totalSummary(shown)).toEqual({ orders: 3, cancelled: 1, gross: 250, discount: 10, refund: 20, net: 220, earning: 50 });
    });
  }
  it("shows no rows while visibility is unavailable and totals zero when all services are OFF", () => {
    const rows = [{ r: { key: "maid" }, orders: 2, cancelled: 0, gross: 200, discount: 0, refund: 0, net: 200, earning: 40 }];
    const shown = visibleSummaryRows(rows, () => false);
    expect(shown).toEqual([]);
    expect(totalSummary(shown)).toEqual({ orders: 0, cancelled: 0, gross: 0, discount: 0, refund: 0, net: 0, earning: 0 });
  });
  it("classifies category slugs including duplicate Solar categories", () => {
    expect(ccCategoryService("solar-cleaning-i81b")).toBe("solar");
    expect(ccCategoryService("car-bike-wash")).toBe("wash");
    expect(ccCategoryService("home-cleaning")).toBe("clean");
    expect(ccCategoryService("bulk-delivery")).toBe("courier");
  });
});
