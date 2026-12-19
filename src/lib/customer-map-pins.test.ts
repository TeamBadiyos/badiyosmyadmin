import { describe, expect, it } from "vitest";
import { clusterCustomerPins, CUSTOMERS_DEFAULT_ON, type CustomerMapPin } from "./customer-map-pins";
const pin = (id: string, lng: number, lat = 18.4088): CustomerMapPin => ({ id, lat, lng, full_name: "Customer", phone: null, booking_count: 3 });
describe("customer map pins", () => {
  it("defaults Customers to ON", () => expect(CUSTOMERS_DEFAULT_ON).toBe(true));
  it("groups nearby customers into a numbered group", () => {
    const groups = clusterCustomerPins([pin("a", 76.56), pin("b", 76.56001)], 12);
    expect(groups).toHaveLength(1); expect(groups[0]?.pins).toHaveLength(2);
  });
  it("separates nearby pins on zoom", () => {
    const pins = [pin("a", 76.56), pin("b", 76.5601)];
    expect(clusterCustomerPins(pins, 12)).toHaveLength(1);
    expect(clusterCustomerPins(pins, 20)).toHaveLength(2);
  });
  it("groups neighbours across grid cell boundaries", () => {
    const scale = 256 * 2 ** 14;
    const edgeLng = (Math.floor((76.56 + 180) / 360 * scale / 48) * 48) / scale * 360 - 180;
    expect(clusterCustomerPins([pin("a", edgeLng - 0.000001), pin("b", edgeLng + 0.000001)], 14)).toHaveLength(1);
  });
  it("keeps distant addresses separate", () => expect(clusterCustomerPins([pin("a", 76.5), pin("b", 76.6)], 14)).toHaveLength(2));
  it("keeps coincident customers selectable together at full zoom", () => {
    const groups = clusterCustomerPins([pin("a", 76.56), pin("b", 76.56)], 21);
    expect(groups[0]?.pins.map(p => p.id)).toEqual(["a", "b"]);
  });
  it("never mutates booking details", () => {
    const pins = [pin("a", 76.56), pin("b", 76.56001)]; const before = structuredClone(pins);
    clusterCustomerPins(pins, 12); expect(pins).toEqual(before);
  });
  it("ignores invalid locations rather than showing false coordinates", () => expect(clusterCustomerPins([pin("a", NaN), pin("b", 76, 100)], 12)).toHaveLength(0));
});
