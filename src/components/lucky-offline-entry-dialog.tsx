import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { editLuckyOfflineEntry, type LuckyEnrolmentRow } from "@/lib/lucky-draw.functions";

export function LuckyOfflineEntryDialog({ row, campaignId, onClose, onChanged }: {
  row: LuckyEnrolmentRow; campaignId: string; onClose: () => void; onChanged: () => void;
}) {
  const [fullName, setFullName] = useState(row.full_name ?? "");
  const [phone, setPhone] = useState(row.phone ?? "");
  const saveFn = useServerFn(editLuckyOfflineEntry);
  const save = useMutation({
    mutationFn: async () => {
      if (!row.offline_entry_id) throw new Error("Entry not found");
      return saveFn({ data: { campaignId, entryId: row.offline_entry_id, fullName, phone } });
    },
    onSuccess: () => { toast.success("Entry saved"); onChanged(); onClose(); },
    onError: (e) => toast.error(e instanceof Error ? e.message : String(e)),
  });
  return <Dialog open onOpenChange={(open) => { if (!open && !save.isPending) onClose(); }}>
    <DialogContent>
      <DialogHeader><DialogTitle>Edit entry · {row.entry_no}</DialogTitle></DialogHeader>
      <form onSubmit={(event) => { event.preventDefault(); save.mutate(); }} className="space-y-4">
        <div className="space-y-2"><Label htmlFor="entry-name">Full name</Label><Input id="entry-name" value={fullName} onChange={(event) => setFullName(event.target.value)} required /></div>
        <div className="space-y-2"><Label htmlFor="entry-phone">Phone</Label><Input id="entry-phone" type="tel" value={phone} onChange={(event) => setPhone(event.target.value)} placeholder="+91XXXXXXXXXX" /></div>
        <DialogFooter><Button type="button" variant="outline" onClick={onClose} disabled={save.isPending}>Cancel</Button><Button type="submit" disabled={save.isPending || !fullName.trim()}>{save.isPending ? "Saving…" : "Save"}</Button></DialogFooter>
      </form>
    </DialogContent>
  </Dialog>;
}