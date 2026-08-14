import React, { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import api, { money } from "@/lib/api";
import { PageHeader, Empty } from "@/components/common";
import { ChevronRight, Network } from "lucide-react";

function GenNode({ node, level }) {
  const [open, setOpen] = useState(level < 1);
  const { data: children = [], isFetched } = useQuery({
    queryKey: ["gen", node.id], enabled: open,
    queryFn: async () => (await api.get(`/admin/genealogy?root=${node.id}`)).data,
  });
  return (
    <div>
      <div className="flex items-center gap-2 rounded-lg border border-slate-100 bg-white px-3 py-2" style={{ marginLeft: level * 12 }}>
        <button onClick={() => setOpen(!open)} disabled={node.directs === 0}>
          {node.directs > 0 ? <ChevronRight size={16} className={`text-slate-400 transition ${open ? "rotate-90" : ""}`} /> : <span className="inline-block w-4" />}
        </button>
        <div className="grid h-7 w-7 place-items-center rounded-full bg-blue-100 text-xs font-semibold text-blue-700">{node.name[0]}</div>
        <div className="flex-1"><span className="text-sm font-medium text-slate-800">{node.name}</span><span className="ml-2 mono text-xs text-slate-400">{node.referral_code}</span></div>
        <span className="text-xs text-slate-500">{node.directs} directs</span>
        <span className="mono text-xs font-medium text-slate-700">{money(node.invested)}</span>
      </div>
      {open && children.length > 0 && <div className="mt-1 space-y-1 border-l border-slate-200 pl-2" style={{ marginLeft: level * 12 + 8 }}>{children.map((c) => React.createElement(GenNode, { key: c.id, node: c, level: level + 1 }))}</div>}
    </div>
  );
}

export default function AdminGenealogy() {
  const { data: roots = [] } = useQuery({ queryKey: ["gen-root"], queryFn: async () => (await api.get("/admin/genealogy")).data });
  return (
    <div className="space-y-6" data-testid="admin-genealogy">
      <PageHeader title="Referral Network" subtitle="Complete downline genealogy" />
      <div className="sys-card p-6">
        <h3 className="mb-4 flex items-center gap-2 font-head text-lg font-semibold text-slate-900"><Network size={18} /> Top-level sponsors</h3>
        {roots.length === 0 ? <Empty>No root users.</Empty> : <div className="space-y-1">{roots.map((r) => <GenNode key={r.id} node={r} level={0} />)}</div>}
      </div>
    </div>
  );
}
