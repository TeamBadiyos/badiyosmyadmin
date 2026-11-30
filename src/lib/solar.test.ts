import { describe, expect, it } from "vitest";
import { solarPrice, solarExpertPay, solarSlotAllowed, categoryServiceGroup } from "./solar";
describe("Solar rules", () => {
  it("charges the two initial offer prices", () => { expect(solarPrice(3)).toBe(149); expect(solarPrice(5)).toBe(249); });
  it("adds ₹59 per extra kW above the ₹249 base", () => { expect(solarPrice(6)).toBe(308); expect(solarPrice(7)).toBe(367); });
  it("pays the expert 70% of the net price excluding GST", () => { expect(solarExpertPay(149)).toBe(104.3); expect(solarExpertPay(308)).toBe(215.6); expect(solarExpertPay(308, 60)).toBe(184.8); });
  it("keeps MRP prices net when offers are off", () => { expect(solarPrice(3, 299, 449)).toBe(299); expect(solarPrice(5, 299, 449)).toBe(449); });
  it("accepts hourly scheduled slots from 9 AM through 7 PM only", () => { expect(solarSlotAllowed("scheduled",540)).toBe(true); expect(solarSlotAllowed("scheduled",1140)).toBe(true); expect(solarSlotAllowed("now",540)).toBe(false); expect(solarSlotAllowed("scheduled",570)).toBe(false); expect(solarSlotAllowed("scheduled",1200)).toBe(false); });
  it("keeps Solar, Auto and Home categories separate", () => { expect(categoryServiceGroup("solar-cleaning-i81b")).toBe("solar"); expect(categoryServiceGroup("car-bike-wash")).toBe("wash"); expect(categoryServiceGroup("home-cleaning")).toBe("clean"); });
});