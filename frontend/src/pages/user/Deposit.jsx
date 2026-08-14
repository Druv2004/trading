import React, { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import api, { money, formatApiError } from "@/lib/api";
import { PageHeader, StatusBadge, DisclaimerBar, Empty } from "@/components/common";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Copy, CheckCircle2, ShieldAlert } from "lucide-react";

export default function Deposit() {
  const qc = useQueryClient();
  const { data: pkgs = [] } = useQuery({ queryKey: ["packages"], queryFn: async () => (await api.get("/packages")).data });
  const { data: settings } = useQuery({ queryKey: ["pub-settings"], queryFn: async () => (await api.get("/settings/public")).data });
  const { data: deposits = [] } = useQuery({ queryKey: ["deposits"], queryFn: async () => (await api.get("/deposits")).data });

  const [sel, setSel] = useState(null);
  const [amount, setAmount] = useState("");
  const [network, setNetwork] = useState("TRON (TRC20)");
  const [currency, setCurrency] = useState("USDT");
  const [active, setActive] = useState(null); // active deposit awaiting payment
  const [tx, setTx] = useState("");

  const crypto = settings?.crypto || {};

  const createDeposit = async () => {
    if (!sel || !amount) { toast.error("Select a package and amount"); return; }
    try {
      const { data } = await api.post("/deposits", { package_id: sel.id, amount: Number(amount), currency, network });
      setActive(data.deposit);
      qc.invalidateQueries({ queryKey: ["deposits"] });
      toast.success("Deposit created. Send crypto to the wallet below.");
    } catch (e) { toast.error(formatApiError(e.response?.data?.detail)); }
  };

  const submitTx = async (id) => {
    if (!tx.trim()) { toast.error("Enter transaction hash"); return; }
    try {
      await api.post(`/deposits/${id}/submit-tx`, { tx_hash: tx.trim() });
      await api.post(`/deposits/${id}/verify`); // demo auto-verify
      toast.success("Payment verified! Investment activated.");
      setActive(null); setTx(""); setSel(null); setAmount("");
      qc.invalidateQueries({ queryKey: ["deposits"] });
      qc.invalidateQueries({ queryKey: ["dashboard"] });
    } catch (e) { toast.error(formatApiError(e.response?.data?.detail)); }
  };

  const walletAddr = active?.destination_address || crypto.deposit_wallet || "";
  const qr = `https://api.qrserver.com/v1/create-qr-code/?size=220x220&data=${encodeURIComponent(walletAddr)}`;

  return (
    <div className="space-y-6" data-testid="user-deposit">
      <PageHeader title="Deposit / Purchase Package" subtitle="Fund your investment with USDT or USDC" />

      {!active ? (
        <>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {pkgs.map((p) => (
              <button key={p.id} onClick={() => { setSel(p); setAmount(String(p.min_amount)); }} data-testid={`pkg-${p.name}`}
                className={`sys-card p-5 text-left transition ${sel?.id === p.id ? "ring-2 ring-blue-600" : "hover:border-blue-300"}`}>
                <h3 className="font-head text-base font-semibold text-slate-900">{p.name}</h3>
                <div className="mt-2 font-mono text-xl font-bold text-slate-900">{money(p.min_amount)}</div>
                <div className="mt-1 text-xs text-slate-500">up to {money(p.max_amount)}</div>
                <div className="mt-2 text-xs text-blue-600">~{p.return_rate}% / day declared</div>
              </button>
            ))}
          </div>

          {sel && (
            <div className="sys-card max-w-2xl p-6" data-testid="deposit-form">
              <h3 className="font-head text-lg font-semibold text-slate-900">Purchase {sel.name}</h3>
              <div className="mt-4 grid gap-4 sm:grid-cols-2">
                <div><Label>Amount (USD)</Label><Input data-testid="deposit-amount" type="number" className="mt-1.5" value={amount} onChange={(e) => setAmount(e.target.value)} min={sel.min_amount} max={sel.max_amount} /><p className="mt-1 text-xs text-slate-400">Min {money(sel.min_amount)} · Max {money(sel.max_amount)}</p></div>
                <div><Label>Currency</Label>
                  <Select value={currency} onValueChange={setCurrency}><SelectTrigger className="mt-1.5" data-testid="deposit-currency"><SelectValue /></SelectTrigger>
                    <SelectContent>{(crypto.coins || ["USDT", "USDC"]).map((c) => <SelectItem key={c} value={c}>{c}</SelectItem>)}</SelectContent></Select>
                </div>
                <div className="sm:col-span-2"><Label>Network</Label>
                  <Select value={network} onValueChange={setNetwork}><SelectTrigger className="mt-1.5" data-testid="deposit-network"><SelectValue /></SelectTrigger>
                    <SelectContent>{(crypto.networks || ["TRON (TRC20)"]).map((n) => <SelectItem key={n} value={n}>{n}</SelectItem>)}</SelectContent></Select>
                </div>
              </div>
              <Button onClick={createDeposit} className="mt-5 w-full bg-blue-600 hover:bg-blue-700" data-testid="deposit-create-btn">Continue to payment</Button>
            </div>
          )}
        </>
      ) : (
        <div className="sys-card max-w-2xl p-6" data-testid="deposit-payment">
          <div className="flex items-center gap-2 text-sm text-slate-500"><span className="rounded bg-blue-50 px-2 py-0.5 text-blue-700">{active.package_name}</span><span className="mono font-semibold text-slate-900">{money(active.amount)}</span><span>·</span><span>{active.currency} on {active.network}</span></div>
          <div className="mt-5 grid gap-6 sm:grid-cols-[220px_1fr]">
            <div className="rounded-xl border border-slate-200 p-3"><img src={qr} alt="wallet qr" className="h-full w-full" /></div>
            <div>
              <Label>Platform deposit address</Label>
              <div className="mt-1.5 flex items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2">
                <span className="mono flex-1 break-all text-xs text-slate-700">{walletAddr}</span>
                <button onClick={() => { navigator.clipboard.writeText(walletAddr); toast.success("Address copied"); }} data-testid="copy-address"><Copy size={16} className="text-blue-600" /></button>
              </div>
              <div className="mt-4 flex items-start gap-2 rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-800">
                <ShieldAlert size={14} className="mt-0.5" /> Send only {active.currency} on {active.network}. Sending another token or network may result in permanent loss. Never share your seed phrase or private key.
              </div>
              <div className="mt-4">
                <Label>Transaction hash</Label>
                <Input data-testid="tx-hash-input" className="mt-1.5" value={tx} onChange={(e) => setTx(e.target.value)} placeholder="Paste your blockchain tx hash" />
                <Button onClick={() => submitTx(active.id)} className="mt-3 w-full bg-blue-600 hover:bg-blue-700" data-testid="submit-tx-btn">Submit & verify payment</Button>
                <button onClick={() => setActive(null)} className="mt-2 w-full text-xs text-slate-400">Cancel</button>
              </div>
            </div>
          </div>
        </div>
      )}

      <div>
        <h3 className="mb-3 font-head text-lg font-semibold text-slate-900">Deposit history</h3>
        {deposits.length === 0 ? <Empty>No deposits yet.</Empty> : (
          <div className="sys-card overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="border-b border-slate-200 text-left text-xs uppercase text-slate-400"><tr><th className="px-4 py-3">Package</th><th className="px-4 py-3">Amount</th><th className="px-4 py-3">Network</th><th className="px-4 py-3">Tx Hash</th><th className="px-4 py-3">Status</th></tr></thead>
              <tbody>{deposits.map((d) => (
                <tr key={d.id} className="border-b border-slate-100 hover:bg-slate-50"><td className="px-4 py-3">{d.package_name}</td><td className="mono px-4 py-3">{money(d.amount)}</td><td className="px-4 py-3 text-slate-500">{d.network}</td><td className="mono px-4 py-3 text-xs text-slate-400">{d.tx_hash ? d.tx_hash.slice(0, 14) + "…" : "—"}</td><td className="px-4 py-3"><StatusBadge status={d.status} /></td></tr>
              ))}</tbody>
            </table>
          </div>
        )}
      </div>
      <DisclaimerBar />
    </div>
  );
}
