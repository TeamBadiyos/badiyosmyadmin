export type AttendanceStatus = "present" | "leave" | "half_day" | "late";
export const ATTENDANCE_LABELS: Record<AttendanceStatus, string> = {
  present: "Present",
  leave: "Holiday/Leave",
  half_day: "Half Day",
  late: "Late",
};
export function megAttendance(
  monthly: number,
  days: number,
  eligible: number,
  leave: number,
  half: number,
  late: number,
  earnings: number,
) {
  const perDay = monthly / days;
  const deductions =
    Math.round(perDay * (leave + half * 0.5 + Math.floor(late / 3) * 0.5) * 100) / 100;
  const guarantee = Math.max(0, Math.round(perDay * eligible * 100) / 100 - deductions);
  return { perDay, deductions, guarantee, topUp: Math.max(0, guarantee - earnings) };
}
export function travelSplit(
  actual: number,
  hours: number | null,
  rate: number,
  choice: "maid_full" | "company_extra",
) {
  const cap = hours === null ? null : Math.round(hours * rate * 100) / 100;
  if (choice === "company_extra" && cap === null)
    throw new Error("Link a booking for Company pays extra");
  const maid = choice === "company_extra" ? Math.min(actual, cap ?? actual) : actual;
  return {
    cap,
    maid,
    companyExtra: Math.round((actual - maid) * 100) / 100,
    overCap: cap === null ? null : Math.max(0, actual - cap),
  };
}
