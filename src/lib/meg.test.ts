import { describe, it, expect } from "vitest";
import { megAttendance, travelSplit } from "./meg";
describe("MEG attendance and travel rules", () => {
  it("divides guarantee by calendar days", () =>
    expect(megAttendance(8000, 31, 31, 0, 0, 0, 0).guarantee).toBe(8000));
  it("deducts one day for Holiday/Leave", () =>
    expect(megAttendance(8400, 28, 28, 1, 0, 0, 0).guarantee).toBe(8100));
  it("deducts half a day for Half Day", () =>
    expect(megAttendance(8400, 28, 28, 0, 1, 0, 0).guarantee).toBe(8250));
  it("deducts half a day for every complete group of three Lates", () => {
    expect(megAttendance(8400, 28, 28, 0, 0, 2, 0).guarantee).toBe(8400);
    expect(megAttendance(8400, 28, 28, 0, 0, 3, 0).guarantee).toBe(8250);
    expect(megAttendance(8400, 28, 28, 0, 0, 6, 0).guarantee).toBe(8100);
  });
  it("prorates a mid-month effective date", () =>
    expect(megAttendance(8000, 31, 16, 0, 0, 0, 0).guarantee).toBe(4129.03));
  it("tops up only the gap and never below zero", () => {
    expect(megAttendance(8000, 31, 31, 0, 0, 0, 6200).topUp).toBe(1800);
    expect(megAttendance(8000, 31, 31, 0, 0, 0, 9000).topUp).toBe(0);
    expect(megAttendance(8000, 31, 1, 2, 0, 0, 0).guarantee).toBe(0);
  });
  it("caps maid travel at editable rate times booked hours when company pays extra", () =>
    expect(travelSplit(70, 2, 20, "company_extra")).toEqual({
      cap: 40,
      maid: 40,
      companyExtra: 30,
      overCap: 30,
    }));
  it("maid pays full leaves no company cost", () =>
    expect(travelSplit(70, 2, 20, "maid_full").maid).toBe(70));
  it("respects fractional booked hours and changed rate", () =>
    expect(travelSplit(70, 1.5, 25, "company_extra")).toMatchObject({
      cap: 37.5,
      maid: 37.5,
      companyExtra: 32.5,
    }));
  it("requires a booking for company-paid excess", () =>
    expect(() => travelSplit(50, null, 20, "company_extra")).toThrow("Link a booking"));
  it("permits an unlinked full maid debit", () =>
    expect(travelSplit(50, null, 20, "maid_full")).toMatchObject({
      cap: null,
      maid: 50,
      companyExtra: 0,
    }));
});
