import { describe, expect, it } from "vitest";
import { ccServiceVisible, ccNavService, ccCategoryService, showSummaryRow, totalSummary, type CCServiceFlag } from "./cc-visibility";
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
  it("hides a disabled summary row only after every value is known to be zero", () => {
    expect(showSummaryRow(false, { orders: 0, cancelled: 0, gross: 0, discount: 0, refund: 0, net: 0, earning: 0 }, true)).toBe(false);
    expect(showSummaryRow(true, { orders: 0 }, true)).toBe(true);
    expect(showSummaryRow(false, { orders: 0 }, false)).toBe(true);
  });
  for (const metric of ["orders", "cancelled", "gross", "discount", "refund", "net", "earning"]) it(`keeps a hidden service with ${metric} activity, even below one rupee`, () => {
    expect(showSummaryRow(false, { [metric]: 0.01 }, true)).toBe(true);
  });
  it("does not net away refund activity", () => {
    expect(showSummaryRow(false, { gross: 100, refund: 100, net: 0 }, true)).toBe(true);
  });
  it("always totals visible and hidden services before row filtering", () => {
    const rows = [
      { orders: 2, cancelled: 0, gross: 200, discount: 10, refund: 0, net: 190, earning: 40 },
      { orders: 0, cancelled: 1, gross: 0, discount: 0, refund: 25, net: -25, earning: -5 },
      { orders: 1, cancelled: 0, gross: 50, discount: 0, refund: 0, net: 50, earning: 10 },
    ];
    expect(totalSummary(rows)).toEqual({ orders: 3, cancelled: 1, gross: 250, discount: 10, refund: 25, net: 215, earning: 45 });
    expect(totalSummary(rows)).not.toEqual(totalSummary(rows.slice(0, 1)));
  });
  it("classifies category slugs including duplicate Solar categories", () => {
    expect(ccCategoryService("solar-cleaning-i81b")).toBe("solar");
    expect(ccCategoryService("car-bike-wash")).toBe("wash");
    expect(ccCategoryService("home-cleaning")).toBe("clean");
    expect(ccCategoryService("bulk-delivery")).toBe("courier");
  });
});
