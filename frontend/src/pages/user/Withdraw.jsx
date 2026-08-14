import React, { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import api, { money, shortDate, formatApiError } from "@/lib/api";
import { PageHeader, StatusBadge, Empty } from "@/components/common";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Wallet, Clock } from "lucide-react";

const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

export default function Withdraw() {
  const qc = useQueryClient();
  const { data: d } = useQuery({ queryKey: ["dashboard"], queryFn: async () => (await api.get("/dashboard")).data });
  const { data: rules } = useQuery({ queryKey: ["wd-rules"], queryFn: async () => (await api.get("/withdrawals/rules")).data });
  const { data: wds = [] } = useQuery({ queryKey: ["my-wds"], queryFn: async () => (await api.get("/withdrawals")).data });
  const [f, setF] = useState({ amount: "", currency: "USDT", network: "TRON (TRC20)", wallet_address: "", wallet_confirm: "" });
  const [loading, setLoading] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    setLoading(true);
    try {
      await api.post("/withdrawals", { ...f, amount: Number(f.amount) });
      toast.success("Withdrawal request submitted for review");
      setF({ ...f, amount: "", wallet_address: "", wallet_confirm: "" });
      qc.invalidateQueries({ queryKey: ["my-wds"] });
      qc.invalidateQueries({ queryKey: ["dashboard"] });
    } catch (err) { toast.error(formatApiError(err.response?.data?.detail)); }
    finally { setLoading(false); }
  };

  const cancel = async (id) => {
    try { await api.post(`/withdrawals/${id}/cancel`); toast.success("Cancelled"); qc.invalidateQueries({ queryKey: ["my-wds"] }); qc.invalidateQueries({ queryKey: ["dashboard"] }); }
    catch (e) { toast.error(formatApiError(e.response?.data?.detail)); }
  };

  const fee = rules ? Number(f.amount || 0) * (rules.fee_percent || 0) / 100 : 0;

  return (
    <div className="space-y-6" data-testid="user-withdraw">
      <PageHeader title="Withdraw" subtitle="Request a payout to your crypto wallet" />
      <div className="grid gap-6 lg:grid-cols-3">
        <div className="sys-card p-6 lg:col-span-2">
          <div className="mb-4 flex items-center gap-3 rounded-lg bg-blue-50 px-4 py-3">
            <Wallet className="text-blue-600" size={20} />
            <div><div className="text-xs text-slate-500">Available balance</div><div className="mono text-lg font-semibold text-slate-900" data-testid="wd-available">{money(d?.available_balance)}</div></div>
          </div>
          <form onSubmit={submit} className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <div><Label>Amount (USD)</Label><Input data-testid="wd-amount" type="number" className="mt-1.5" value={f.amount} onChange={(e) => setF({ ...f, amount: e.target.value })} required /></div>
              <div><Label>Currency</Label><Select value={f.currency} onValueChange={(v) => setF({ ...f, currency: v })}><SelectTrigger className="mt-1.5"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="USDT">USDT</SelectItem><SelectItem value="USDC">USDC</SelectItem></SelectContent></Select></div>
            </div>
            <div><Label>Network</Label><Select value={f.network} onValueChange={(v) => setF({ ...f, network: v })}><SelectTrigger className="mt-1.5"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="TRON (TRC20)">TRON (TRC20)</SelectItem><SelectItem value="Ethereum (ERC20)">Ethereum (ERC20)</SelectItem><SelectItem value="BSC (BEP20)">BSC (BEP20)</SelectItem></SelectContent></Select></div>
            <div><Label>Wallet address</Label><Input data-testid="wd-address" className="mt-1.5 font-mono text-sm" value={f.wallet_address} onChange={(e) => setF({ ...f, wallet_address: e.target.value })} required /></div>
            <div><Label>Confirm wallet address</Label><Input data-testid="wd-address-confirm" className="mt-1.5 font-mono text-sm" value={f.wallet_confirm} onChange={(e) => setF({ ...f, wallet_confirm: e.target.value })} required /></div>
            {f.amount && <div className="rounded-lg bg-slate-50 px-4 py-3 text-sm text-slate-600">Fee ({rules?.fee_percent || 0}%): <span className="mono">{money(fee)}</span> · You receive: <span className="mono font-semibold text-slate-900">{money(Number(f.amount) - fee)}</span></div>}
            <Button data-testid="wd-submit" type="submit" disabled={loading} className="w-full bg-blue-600 hover:bg-blue-700">{loading ? "Submitting..." : "Submit withdrawal request"}</Button>
          </form>
        </div>
        <div className="sys-card h-fit p-6">
          <h3 className="flex items-center gap-2 font-head text-base font-semibold text-slate-900"><Clock size={16} /> Withdrawal schedule</h3>
          {rules && (
            <div className="mt-4 space-y-2 text-sm text-slate-600">
              <div className="flex justify-between"><span>Allowed days</span><span className="font-medium text-slate-900">{(rules.allowed_days || []).map((i) => DAYS[i]).join(", ")}</span></div>
              <div className="flex justify-between"><span>Window</span><span className="mono">{rules.open_time}–{rules.close_time}</span></div>
              <div className="flex justify-between"><span>Minimum</span><span className="mono">{money(rules.min_amount)}</span></div>
              <div className="flex justify-between"><span>Maximum</span><span className="mono">{money(rules.max_amount)}</span></div>
              <div className="flex justify-between"><span>Fee</span><span className="mono">{rules.fee_percent}%</span></div>
            </div>
          )}
        </div>
      </div>

      <div>
        <h3 className="mb-3 font-head text-lg font-semibold text-slate-900">Withdrawal history</h3>
        {wds.length === 0 ? <Empty>No withdrawal requests yet.</Empty> : (
          <div className="sys-card overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="border-b border-slate-200 text-left text-xs uppercase text-slate-400"><tr><th className="px-4 py-3">Date</th><th className="px-4 py-3">Amount</th><th className="px-4 py-3">Network</th><th className="px-4 py-3">Status</th><th className="px-4 py-3"></th></tr></thead>
              <tbody>{wds.map((w) => (
                <tr key={w.id} className="border-b border-slate-100 hover:bg-slate-50"><td className="px-4 py-3 text-slate-500">{shortDate(w.created_at)}</td><td className="mono px-4 py-3">{money(w.amount)}</td><td className="px-4 py-3 text-slate-500">{w.network}</td><td className="px-4 py-3"><StatusBadge status={w.status} /></td><td className="px-4 py-3">{w.status === "pending" && <button onClick={() => cancel(w.id)} className="text-xs text-red-600">Cancel</button>}</td></tr>
              ))}</tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
