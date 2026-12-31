import { daily, defineSchedule, registerWorkflows } from "@lovable.dev/workflows-sdk";
import { megMonthly } from "./meg-monthly";
const schedule = defineSchedule({
  id: "meg-monthly-check",
  workflow: megMonthly,
  cadence: daily({ at: [0] }),
  timeZone: "Asia/Kolkata",
  input: {},
  overlapPolicy: "skip",
});
export default registerWorkflows({ workflows: [megMonthly], triggers: [schedule] });
