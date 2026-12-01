export type PrizeList = "lucky_draw" | "leaderboard";

export function winnerPhoneKeys(
  winners: Array<{ id: string; prize_type: string; phone: string | null }>,
  list: PrizeList,
  exceptId: string | null,
): Set<string> {
  return new Set(winners
    .filter((winner) => winner.prize_type === list && winner.id !== exceptId)
    .map((winner) => (winner.phone ?? "").replace(/\D/g, "").slice(-10))
    .filter((phone) => phone.length === 10));
}