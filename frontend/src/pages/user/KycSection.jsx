import React, { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import api, { formatApiError } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { StatusBadge } from "@/components/common";
import { FileCheck, Upload } from "lucide-react";

export default function KycSection() {
  const qc = useQueryClient();
  const { data: kyc } = useQuery({ queryKey: ["my-kyc"], queryFn: async () => (await api.get("/kyc")).data });
  const [f, setF] = useState({ legal_name: "", dob: "", country: "", address: "" });
  const [idDoc, setIdDoc] = useState(null);
  const [selfie, setSelfie] = useState(null);
  const [loading, setLoading] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    if (!idDoc || !selfie) { toast.error("Upload both your ID document and a selfie"); return; }
    setLoading(true);
    try {
      const fd = new FormData();
      Object.entries(f).forEach(([k, v]) => fd.append(k, v));
      fd.append("id_document", idDoc);
      fd.append("selfie", selfie);
      await api.post("/kyc", fd, { headers: { "Content-Type": "multipart/form-data" } });
      toast.success("KYC submitted for review");
      qc.invalidateQueries({ queryKey: ["my-kyc"] });
    } catch (err) { toast.error(formatApiError(err.response?.data?.detail)); }
    finally { setLoading(false); }
  };

  const status = kyc?.status;
  return (
    <div className="sys-card p-6" data-testid="kyc-section">
      <div className="mb-4 flex items-center justify-between">
        <h3 className="flex items-center gap-2 font-head text-lg font-semibold text-slate-900"><FileCheck size={18} /> KYC / Identity verification</h3>
        <StatusBadge status={status || "not_submitted"} />
      </div>
      {status === "verified" && <p className="text-sm text-emerald-600">Your identity has been verified. ✓</p>}
      {status === "pending" && <p className="text-sm text-amber-600">Your documents are under review. We'll notify you once complete.</p>}
      {status === "rejected" && <p className="mb-3 text-sm text-red-600">Rejected: {kyc.reject_reason || "Please resubmit with clearer documents."}</p>}
      {(!status || status === "rejected") && (
        <form onSubmit={submit} className="space-y-3">
          <div className="grid gap-3 sm:grid-cols-2">
            <div><Label>Legal full name</Label><Input className="mt-1.5" value={f.legal_name} onChange={(e) => setF({ ...f, legal_name: e.target.value })} data-testid="kyc-name" required /></div>
            <div><Label>Date of birth</Label><Input type="date" className="mt-1.5" value={f.dob} onChange={(e) => setF({ ...f, dob: e.target.value })} required /></div>
            <div><Label>Country</Label><Input className="mt-1.5" value={f.country} onChange={(e) => setF({ ...f, country: e.target.value })} required /></div>
            <div><Label>Residential address</Label><Input className="mt-1.5" value={f.address} onChange={(e) => setF({ ...f, address: e.target.value })} required /></div>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div><Label>ID document (image/PDF)</Label><Input type="file" accept="image/*,.pdf" className="mt-1.5" onChange={(e) => setIdDoc(e.target.files[0])} data-testid="kyc-id-file" /></div>
            <div><Label>Selfie</Label><Input type="file" accept="image/*" className="mt-1.5" onChange={(e) => setSelfie(e.target.files[0])} data-testid="kyc-selfie-file" /></div>
          </div>
          <Button type="submit" disabled={loading} className="bg-blue-600 hover:bg-blue-700" data-testid="kyc-submit"><Upload size={15} className="mr-1.5" />{loading ? "Uploading..." : "Submit for verification"}</Button>
        </form>
      )}
    </div>
  );
}
