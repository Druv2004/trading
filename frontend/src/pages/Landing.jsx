import React from "react";
import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import api, { money } from "@/lib/api";
import { Logo, DISCLAIMER } from "@/components/common";
import { Button } from "@/components/ui/button";
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion";
import { ShieldCheck, TrendingUp, Users, Award, Wallet, ArrowRight, CheckCircle2, Lock, LineChart, Crown, MessageCircle } from "lucide-react";

const FAQS = [
  ["Are returns guaranteed?", "No. All returns are admin-declared performance rates and are not guaranteed. Past performance does not guarantee future results."],
  ["How do I deposit?", "Choose a package, then send USDT/USDC to the displayed platform wallet via Trust Wallet or any wallet. Your investment activates after blockchain confirmation."],
  ["How does the referral program work?", "Every verified user gets a unique referral code. You may earn a Direct Lead Bonus and Direct Team Income based on admin-configured rules."],
  ["When can I withdraw?", "Withdrawals follow an admin-configured schedule (days, time window, min/max). All requests are reviewed before payout to your validated wallet address."],
];

export default function Landing() {
  const { data: pkgs = [] } = useQuery({ queryKey: ["pub-packages"], queryFn: async () => (await api.get("/packages")).data });

  return (
    <div className="min-h-screen bg-white">
      {/* Nav */}
      <header className="sticky top-0 z-40 border-b border-slate-200 bg-white/80 backdrop-blur-md">
        <div className="mx-auto flex max-w-7xl items-center justify-between px-4 py-3 sm:px-6">
          <Logo textClass="text-slate-900" />
          <nav className="hidden items-center gap-7 text-sm font-medium text-slate-600 md:flex">
            <a href="#how" className="hover:text-blue-600">How it works</a>
            <a href="#packages" className="hover:text-blue-600">Packages</a>
            <a href="#program" className="hover:text-blue-600">Rewards</a>
            <a href="#faq" className="hover:text-blue-600">FAQ</a>
          </nav>
          <div className="flex items-center gap-2">
            <Link to="/login"><Button variant="outline" data-testid="nav-login-btn">Login</Button></Link>
            <Link to="/register"><Button className="bg-blue-600 hover:bg-blue-700" data-testid="nav-register-btn">Register</Button></Link>
          </div>
        </div>
      </header>

      {/* Hero */}
      <section className="relative overflow-hidden sys-gradient-navy">
        <div className="absolute inset-0 opacity-20" style={{ backgroundImage: "url(https://images.unsplash.com/photo-1594655151913-93647a6d998e)", backgroundSize: "cover", backgroundPosition: "center" }} />
        <div className="relative mx-auto grid max-w-7xl gap-10 px-4 py-20 sm:px-6 lg:grid-cols-2 lg:py-28">
          <div className="sys-fade-up">
            <span className="inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/5 px-3 py-1 text-xs font-medium text-blue-200">
              <ShieldCheck size={14} /> Institutional-grade investment platform
            </span>
            <h1 className="mt-5 font-head text-4xl font-bold leading-tight tracking-tight text-white sm:text-5xl lg:text-6xl">
              Grow your capital with <span className="text-gold">StableYourShield</span>
            </h1>
            <p className="mt-5 max-w-lg text-base leading-relaxed text-slate-300">
              A transparent, admin-configured performance platform with crypto deposits, referral rewards, ranks and a fully auditable financial ledger.
            </p>
            <div className="mt-8 flex flex-wrap gap-3">
              <Link to="/register"><Button size="lg" className="bg-blue-600 hover:bg-blue-700" data-testid="hero-get-started">Get started <ArrowRight size={16} className="ml-1" /></Button></Link>
              <a href="#packages"><Button size="lg" variant="outline" className="border-white/20 bg-white/5 text-white hover:bg-white/10">View packages</Button></a>
            </div>
            <div className="mt-6 flex flex-wrap gap-5 text-sm text-slate-300">
              <span className="flex items-center gap-2"><CheckCircle2 size={16} className="text-emerald-400" /> USDT / USDC deposits</span>
              <span className="flex items-center gap-2"><CheckCircle2 size={16} className="text-emerald-400" /> Transparent ledger</span>
              <span className="flex items-center gap-2"><CheckCircle2 size={16} className="text-emerald-400" /> Trust Wallet ready</span>
            </div>
          </div>
          <div className="hidden lg:block sys-fade-up">
            <div className="rounded-2xl border border-white/10 bg-white/5 p-6 backdrop-blur">
              <div className="rounded-xl bg-white p-5 shadow-2xl">
                <div className="flex items-center justify-between"><span className="text-xs font-medium text-slate-500">Portfolio Overview</span><LineChart size={16} className="text-blue-600" /></div>
                <div className="mt-3 font-mono text-3xl font-bold text-slate-900">$5,000.00</div>
                <div className="mt-1 text-xs text-emerald-600">Total returns credited: $650.00</div>
                <div className="mt-4 grid grid-cols-3 gap-3">
                  {[["Rank", "Silver"], ["Team", "64"], ["Available", "$1,250"]].map(([k, v]) => (
                    <div key={k} className="rounded-lg bg-slate-50 p-3"><div className="text-[10px] uppercase text-slate-400">{k}</div><div className="mono text-sm font-semibold text-slate-900">{v}</div></div>
                  ))}
                </div>
                <div className="mt-4 h-24 rounded-lg bg-gradient-to-t from-blue-50 to-transparent" style={{ backgroundImage: "linear-gradient(to top, #dbeafe, transparent)" }} />
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* How it works */}
      <section id="how" className="mx-auto max-w-7xl px-4 py-20 sm:px-6">
        <h2 className="text-center font-head text-3xl font-bold tracking-tight text-slate-900">How it works</h2>
        <div className="mt-12 grid gap-6 md:grid-cols-3">
          {[
            [Wallet, "1. Deposit crypto", "Pick a package and send USDT/USDC to the platform wallet from Trust Wallet or any wallet."],
            [LineChart, "2. Earn declared returns", "Admin declares a daily performance rate. Credits appear in your dashboard with a full calculation trail."],
            [Wallet, "3. Withdraw anytime", "Request withdrawals to your validated wallet address, reviewed and processed by our team."],
          ].map(([Icon, t, d]) => (
            <div key={t} className="sys-card p-7">
              <span className="grid h-12 w-12 place-items-center rounded-xl bg-blue-50 text-blue-600"><Icon size={22} /></span>
              <h3 className="mt-4 font-head text-lg font-semibold text-slate-900">{t}</h3>
              <p className="mt-2 text-sm leading-relaxed text-slate-500">{d}</p>
            </div>
          ))}
        </div>
      </section>

      {/* Packages */}
      <section id="packages" className="bg-slate-50 py-20">
        <div className="mx-auto max-w-7xl px-4 sm:px-6">
          <h2 className="text-center font-head text-3xl font-bold tracking-tight text-slate-900">Investment packages</h2>
          <p className="mx-auto mt-3 max-w-xl text-center text-sm text-slate-500">Current return rates are admin-declared performance rates, not guaranteed.</p>
          <div className="mt-12 grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
            {pkgs.map((p, i) => (
              <div key={p.id} className={`sys-card p-6 ${i === 2 ? "ring-2 ring-blue-500" : ""}`}>
                {i === 2 && <span className="mb-3 inline-block rounded-full bg-blue-600 px-2.5 py-0.5 text-xs font-medium text-white">Popular</span>}
                <h3 className="font-head text-lg font-semibold text-slate-900">{p.name}</h3>
                <div className="mt-3 font-mono text-2xl font-bold text-slate-900">{money(p.min_amount)}<span className="text-sm font-normal text-slate-400"> min</span></div>
                <div className="mt-1 text-sm text-blue-600">Current rate ~{p.return_rate}% / day</div>
                <ul className="mt-4 space-y-2 text-sm text-slate-500">
                  <li className="flex gap-2"><CheckCircle2 size={16} className="text-emerald-500" /> Up to {money(p.max_amount)}</li>
                  <li className="flex gap-2"><CheckCircle2 size={16} className="text-emerald-500" /> {p.duration_days} days duration</li>
                  <li className="flex gap-2"><CheckCircle2 size={16} className="text-emerald-500" /> Referral & rank eligible</li>
                </ul>
                <Link to="/register"><Button className="mt-5 w-full bg-blue-600 hover:bg-blue-700">Invest now</Button></Link>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Disclaimer */}
      <section className="bg-navy py-8">
        <div className="mx-auto max-w-5xl px-4 text-center text-sm text-slate-300 sm:px-6">
          <Lock className="mx-auto mb-3 text-gold" size={20} />
          <p className="font-medium">{DISCLAIMER}</p>
        </div>
      </section>

      {/* Program */}
      <section id="program" className="mx-auto max-w-7xl px-4 py-20 sm:px-6">
        <div className="grid gap-6 md:grid-cols-3">
          {[
            [Users, "Referral program", "Earn a Direct Lead Bonus (default 20%) on eligible direct investments and Direct Team Income (default 10%) on team earnings."],
            [Crown, "Lifetime Royalty", "Unlock monthly royalty tiers as your total team grows from 100 to 5,000+ members."],
            [Award, "Rank & Rewards", "Progress from Bronze to Diamond and earn one-time rank rewards from $50 up to $100,000."],
          ].map(([Icon, t, d]) => (
            <div key={t} className="sys-card p-7">
              <span className="grid h-12 w-12 place-items-center rounded-xl bg-amber-50 text-amber-600"><Icon size={22} /></span>
              <h3 className="mt-4 font-head text-lg font-semibold text-slate-900">{t}</h3>
              <p className="mt-2 text-sm leading-relaxed text-slate-500">{d}</p>
            </div>
          ))}
        </div>
      </section>

      {/* FAQ */}
      <section id="faq" className="bg-slate-50 py-20">
        <div className="mx-auto max-w-3xl px-4 sm:px-6">
          <h2 className="text-center font-head text-3xl font-bold tracking-tight text-slate-900">Frequently asked questions</h2>
          <Accordion type="single" collapsible className="mt-10">
            {FAQS.map(([q, a], i) => (
              <AccordionItem key={i} value={`i${i}`} className="border-slate-200">
                <AccordionTrigger className="text-left font-head text-base font-medium text-slate-900">{q}</AccordionTrigger>
                <AccordionContent className="text-sm text-slate-500">{a}</AccordionContent>
              </AccordionItem>
            ))}
          </Accordion>
        </div>
      </section>

      {/* Footer */}
      <footer className="sys-gradient-navy text-slate-300">
        <div className="mx-auto max-w-7xl px-4 py-14 sm:px-6">
          <div className="grid gap-8 md:grid-cols-4">
            <div>
              <Logo textClass="text-white" />
              <p className="mt-4 max-w-xs text-sm text-slate-400">Transparent, configurable investment management with a fully auditable ledger.</p>
            </div>
            <div>
              <h4 className="font-head text-sm font-semibold text-white">Platform</h4>
              <ul className="mt-3 space-y-2 text-sm text-slate-400">
                <li><a href="#packages">Packages</a></li><li><a href="#program">Rewards</a></li><li><Link to="/register">Register</Link></li>
              </ul>
            </div>
            <div>
              <h4 className="font-head text-sm font-semibold text-white">Legal</h4>
              <ul className="mt-3 space-y-2 text-sm text-slate-400">
                <li><Link to="/legal/terms" className="hover:text-white">Terms & Conditions</Link></li>
                <li><Link to="/legal/privacy" className="hover:text-white">Privacy Policy</Link></li>
                <li><Link to="/legal/risk" className="hover:text-white">Risk Disclosure</Link></li>
                <li><Link to="/legal/aml" className="hover:text-white">AML / KYC Policy</Link></li>
              </ul>
            </div>
            <div>
              <h4 className="font-head text-sm font-semibold text-white">Contact</h4>
              <ul className="mt-3 space-y-2 text-sm text-slate-400">
                <li>Stableyshield@gmail.com</li>
                <li className="flex items-center gap-2"><MessageCircle size={14} /> +57 311 3330766</li>
              </ul>
            </div>
          </div>
          <div className="mt-10 border-t border-white/10 pt-6 text-xs text-slate-500">
            {DISCLAIMER} © {new Date().getFullYear()} StableYourShield. Compliance requirements vary by jurisdiction.
          </div>
        </div>
      </footer>
    </div>
  );
}
