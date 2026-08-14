import React, { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import api, { shortDate, formatApiError, API } from "@/lib/api";
import { PageHeader, StatusBadge, Empty } from "@/components/common";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Eye } from "lucide-react";

function SecureImage({ path }) {
  const [url, setUrl] = useState(null);
  React.useEffect(() => {
    let revoke;
    (async () => {
      try {
        const res = await api.get(`/files/${path}`, { responseType: "blob" });
        revoke = URL.createObjectURL(res.data);
        setUrl(revoke);
      } catch { /* ignore */ }
    })();
    return () => revoke && URL.revokeObjectURL(revoke);
  }, [path]);
  if (!url) return <div className="grid h-40 place-items-center rounded-lg bg-slate-100 text-xs text-slate-400">Loading…</div>;
  return <img src={url} alt="kyc doc" className="max-h-64 w-full rounded-lg border border-slate-200 object-contain" />;
}

export default function AdminKyc() {
  const qc = useQueryClient();
  const { data: recs = [] } = useQuery({ queryKey: ["admin-kyc"], queryFn: async () => (await api.get("/admin/kyc")).data });
  const [detail, setDetail] = useState(null);

  const act = async (id, action) => {
    try {
      const reason = action === "reject" ? (window.prompt("Rejection reason:") || "") : "";
      await api.post(`/admin/kyc/${id}/action`, { action, reason });
      toast.success(`KYC ${action}d`); setDetail(null); qc.invalidateQueries({ queryKey: ["admin-kyc"] });
    } catch (e) { toast.error(formatApiError(e.response?.data?.detail)); }
  };

  return (
    <div className="space-y-6" data-testid="admin-kyc">
      <PageHeader title="KYC / Compliance" subtitle="Review submitted identity documents" />
      {recs.length === 0 ? <Empty>No KYC submissions.</Empty> : (
        <div className="sys-card overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="border-b border-slate-200 text-left text-xs uppercase text-slate-400"><tr><th className="px-4 py-3">User</th><th className="px-4 py-3">Legal name</th><th className="px-4 py-3">Country</th><th className="px-4 py-3">Submitted</th><th className="px-4 py-3">Status</th><th className="px-4 py-3"></th></tr></thead>
            <tbody>{recs.map((r) => (
              <tr key={r.id} className="border-b border-slate-100 hover:bg-slate-50" data-testid="kyc-row">
                <td className="px-4 py-3 font-medium text-slate-900">{r.user_name}</td>
                <td className="px-4 py-3">{r.legal_name}</td>
                <td className="px-4 py-3 text-slate-500">{r.country}</td>
                <td className="px-4 py-3 text-slate-500">{shortDate(r.created_at)}</td>
                <td className="px-4 py-3"><StatusBadge status={r.status} /></td>
                <td className="px-4 py-3"><Button size="sm" variant="outline" onClick={() => setDetail(r)}><Eye size={14} /></Button></td>
              </tr>
            ))}</tbody>
          </table>
        </div>
      )}

      <Dialog open={!!detail} onOpenChange={(v) => !v && setDetail(null)}>
        <DialogContent className="max-h-[90vh] max-w-2xl overflow-y-auto">
          {detail && (<>
            <DialogHeader><DialogTitle>{detail.legal_name} <StatusBadge status={detail.status} /></DialogTitle></DialogHeader>
            <div className="grid gap-1 text-sm sm:grid-cols-2">
              <div className="flex justify-between border-b py-1"><span className="text-slate-500">DOB</span><span>{detail.dob}</span></div>
              <div className="flex justify-between border-b py-1"><span className="text-slate-500">Country</span><span>{detail.country}</span></div>
              <div className="col-span-2 flex justify-between border-b py-1"><span className="text-slate-500">Address</span><span>{detail.address}</span></div>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <div><div className="mb-1 text-xs font-medium text-slate-500">ID Document</div><SecureImage path={detail.id_document_path} /></div>
              <div><div className="mb-1 text-xs font-medium text-slate-500">Selfie</div><SecureImage path={detail.selfie_path} /></div>
            </div>
            {detail.status === "pending" && (
              <div className="flex gap-2">
                <Button className="flex-1 bg-emerald-600 hover:bg-emerald-700" onClick={() => act(detail.id, "approve")} data-testid="kyc-approve">Approve</Button>
                <Button variant="outline" className="flex-1 text-red-600" onClick={() => act(detail.id, "reject")} data-testid="kyc-reject">Reject</Button>
              </div>
            )}
          </>)}
        </DialogContent>
      </Dialog>
    </div>
  );
}
