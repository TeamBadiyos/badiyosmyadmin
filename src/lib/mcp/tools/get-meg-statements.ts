import { defineTool, ToolError } from "@lovable.dev/mcp-js";
import { detailSchema } from "../detail-reports";
import { reportParams } from "../reports";
import { supabaseForUser } from "../supabase";
export default defineTool({
  name: "get_meg_statements",
  title: "MEG statements",
  description:
    "Super Admin: scoped monthly guarantee drafts and approved statements, attendance deductions, earnings, top-ups and travel totals; names and always-masked phones. No notes or writes.",
  inputSchema: {
    from: detailSchema.from,
    to: detailSchema.to,
    city: detailSchema.city,
    zone: detailSchema.zone,
    expert_id: detailSchema.id,
    status: detailSchema.status,
    offset: detailSchema.offset,
    limit: detailSchema.limit,
  },
  annotations: {
    readOnlyHint: true,
    destructiveHint: false,
    idempotentHint: true,
    openWorldHint: false,
  },
  handler: async (args, ctx) => {
    if (!ctx.isAuthenticated()) throw new ToolError("Staff OAuth sign-in required");
    const sb = supabaseForUser(ctx);
    const log = async (outcome: string, rows: number) => {
      const { error } = await sb
        .rpc("mcp_log_meg", { _outcome: outcome, _rows: rows })
        .abortSignal(ctx.signal);
      if (error) throw new ToolError("Unable to record this analytics call");
    };
    await log("started", 0);
    try {
      const range = reportParams("get_overview", args);
      const { data, error } = await sb
        .rpc("mcp_meg_report", {
          _from: range._from,
          _to: range._to,
          _city: range._city,
          _zone: range._zone,
          _id: args.expert_id ?? null,
          _status: args.status ?? null,
          _offset: args.offset,
          _limit: args.limit,
        })
        .abortSignal(ctx.signal);
      if (error)
        throw new ToolError("MEG report requires Super Admin access and valid staff scope");
      const text = JSON.stringify(data);
      if (text.length > 750000) throw new ToolError("Reduce the date range or row limit");
      await log("success", Math.min(1000, Array.isArray(data?.rows) ? data.rows.length : 0));
      return { content: [{ type: "text", text }] };
    } catch {
      await log("error", 0);
      throw new ToolError("MEG report unavailable; check staff access and filters");
    }
  },
});
