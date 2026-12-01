import { describe, expect, it } from "vitest";
import { winnerPhoneKeys } from "./lucky-winner-eligibility";

const winners = [
  { id: "draw-winner", prize_type: "lucky_draw", phone: "+919123456789" },
  { id: "board-winner", prize_type: "leaderboard", phone: "+919876543210" },
];

describe("independent winner lists", () => {
  it("does not block a Lucky Draw winner from a Leaderboard prize", () => {
    expect(winnerPhoneKeys(winners, "leaderboard", null).has("9123456789")).toBe(false);
  });
  it("keeps one person one prize within the Leaderboard", () => {
    expect(winnerPhoneKeys(winners, "leaderboard", null).has("9876543210")).toBe(true);
  });
  it("does not block a Leaderboard winner from a Lucky Draw prize", () => {
    expect(winnerPhoneKeys(winners, "lucky_draw", null).has("9876543210")).toBe(false);
  });
  it("excludes the current slot when changing its winner", () => {
    expect(winnerPhoneKeys(winners, "leaderboard", "board-winner").has("9876543210")).toBe(false);
  });
});