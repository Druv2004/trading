import React from "react";
import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import api, { money, shortDate } from "@/lib/api";
import { PageHeader, StatusBadge, Empty, DisclaimerBar } from "@/components/common";
import { Button } from "@/components/ui/button";

export default function Investments() {
  const { data: invs = [] } = useQuery({ queryKey: ["investments"], queryFn: async () => (await api.get("/investments")).data });

  return (
    <div className="space-y-6" data-testid="user-investments">
      <PageHeader title="My Investments" subtitle="All your active and completed packages"
        action={<Link to="/dashboard/deposit"><Button className="bg-blue-600 hover:bg-blue-700">New investment</Button></Link>} />
      {invs.length === 0 ? <Empty>No investments yet. Purchase a package to get started.</Empty> : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {invs.map((i) => (
            <div key={i.id} className="sys-card p-6" data-testid="investment-card">
              <div className="flex items-center justify-between">
                <h3 className="font-head text-lg font-semibold text-slate-900">{i.package_name}</h3>
                <StatusBadge status={i.status} />
              </div>
              <div className="mt-4 font-mono text-2xl font-bold text-slate-900">{money(i.principal)}</div>
              <div className="mt-3 space-y-2 text-sm">
                <Row k="Current value" v={money(i.current_value)} />
                <Row k="Total returns" v={money(i.total_returns)} green />
                <Row k="Activation" v={shortDate(i.activation_date)} />
              </div>
            </div>
          ))}
        </div>
      )}
      <DisclaimerBar />
    </div>
  );
}

function Row({ k, v, green }) {
  return <div className="flex justify-between"><span className="text-slate-500">{k}</span><span className={`mono font-medium ${green ? "text-emerald-600" : "text-slate-900"}`}>{v}</span></div>;
}
