"use client";

import Image from "next/image";
import Link from "next/link";
import { useState } from "react";
import { ArrowRight, ArrowUpRight, BookOpen, Calculator, ClipboardList, Phone } from "lucide-react";
import { calculateContractualSchedule, percentageCharge, safeRate } from "../../lib/loanRepaymentCalculator";
import { SITE_CONTENT } from "../../lib/siteContent";
import { useTenant } from "./layout";

type LoanProduct = (typeof SITE_CONTENT.services)[number];

const productPages: Record<string, { path: string; image: string }> = {
  PERSONAL: { path: "/personal-loans", image: "/personal-loan.webp" },
  BUSINESS: { path: "/business-loans", image: "/business-loan.webp" },
  AUTO: { path: "/vehicle-loans", image: "/vehicle-loan.webp" },
  SALARY_ADVANCE: { path: "/salary-advance", image: "/salary-advance.webp" },
  AGRICULTURAL: { path: "/agriculture-loans", image: "/agriculture-loan.webp" },
};

const quickActions = [
  { title: "Track an application", description: "Check your status with your application reference.", path: "/track", icon: ClipboardList },
  { title: "Estimate repayments", description: "See payments and fees before you apply.", path: "#repayment-estimate", icon: Calculator },
  { title: "Get help", description: "Find practical steps for applying and repaying.", path: "/help", icon: BookOpen },
];

const borrowerSteps = [
  { title: "Choose a loan", description: "Review the eligibility, documents and terms for your loan." },
  { title: "Submit your application", description: "Complete the form and keep the application reference." },
  { title: "Track the decision", description: "Check the status online and review the agreement if you receive an offer." },
];

function formatAmount(amount: number, currency: string) {
  return `${currency} ${Math.round(amount).toLocaleString("en-RW")}`;
}

function LoanEstimate({ products, currency }: { products: LoanProduct[]; currency: string }) {
  const [productIndex, setProductIndex] = useState(0);
  const product = products[productIndex];
  const [amountInput, setAmountInput] = useState(String(product.minAmount ?? 1_000_000));
  const [months, setMonths] = useState(product.minTermMonths ?? 1);

  const minimum = Number(product.minAmount ?? 1_000_000);
  const maximum = product.maxAmount == null ? undefined : Number(product.maxAmount);
  const minTerm = product.minTermMonths ?? 1;
  const maxTerm = product.maxTermMonths ?? minTerm;
  const amount = Number(amountInput);
  const validAmount = Number.isSafeInteger(amount) && Number.isSafeInteger(amount * 100) && amount >= minimum && (maximum === undefined || amount <= maximum);
  const interestRate = safeRate(product.interestRate ?? product.rate, 5);
  const managementRate = safeRate(product.managementFeeRate, 5);
  const applicationRate = safeRate(product.applicationFeeRate, 2);
  const estimate = validAmount ? calculateContractualSchedule(amount, months, interestRate, managementRate) : null;
  const applicationFee = validAmount ? percentageCharge(amount, applicationRate) : null;
  const field = "mt-2 h-12 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#0F1B3D]";
  const money = (value: number) => formatAmount(value, currency);

  return (
    <div className="grid overflow-hidden rounded-3xl border border-slate-200 bg-white lg:grid-cols-2">
      <div className="space-y-5 p-5 sm:p-8">
        <label className="block text-sm font-semibold text-slate-800">
          Loan product
          <select value={productIndex} className={field} onChange={(event) => {
            const index = Number(event.target.value);
            setProductIndex(index);
            setAmountInput(String(products[index].minAmount ?? 1_000_000));
            setMonths(products[index].minTermMonths ?? 1);
          }}>
            {products.map((item, index) => <option key={item.title} value={index}>{item.title}</option>)}
          </select>
        </label>
        <div className="grid gap-5 sm:grid-cols-2">
          <label className="block min-w-0 text-sm font-semibold text-slate-800">
            Amount ({currency})
            <input type="number" inputMode="numeric" step={1} min={minimum} max={maximum}
              value={amountInput} onChange={(event) => setAmountInput(event.target.value)}
              aria-invalid={!validAmount} aria-describedby="estimate-amount-range" className={field} />
            <span id="estimate-amount-range" className={`mt-2 block text-xs ${validAmount ? "text-slate-600" : "text-red-800"}`}>
              {validAmount ? "" : "Enter a whole amount. "}{maximum === undefined ? `Minimum ${money(minimum)}` : `${money(minimum)} to ${money(maximum)}`}
            </span>
          </label>
          <label className="block min-w-0 text-sm font-semibold text-slate-800">
            Repayment term
            <select value={months} onChange={(event) => setMonths(Number(event.target.value))} className={field}>
              {Array.from({ length: maxTerm - minTerm + 1 }, (_, index) => minTerm + index).map((term) =>
                <option key={term} value={term}>{term} {term === 1 ? "month" : "months"}</option>)}
            </select>
          </label>
        </div>
        <Link href={`/apply?type=${encodeURIComponent(product.title)}`}
          className="inline-flex min-h-11 items-center gap-2 rounded-lg bg-[#0F1B3D] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#20375d]">
          Apply for this loan <ArrowRight size={16} aria-hidden="true" />
        </Link>
      </div>
      <div className="bg-[#0B1D36] p-5 text-white sm:p-8" aria-live="polite">
        <p className="text-sm font-medium text-slate-300">Estimated total repayment</p>
        <p className="mt-2 break-words text-3xl font-semibold tabular-nums text-[#F5CE6A] sm:text-4xl">
          {estimate ? money(estimate.total) : "—"}
        </p>
        {estimate && applicationFee != null && (
          <dl className="mt-5 divide-y divide-white/15 text-sm">
            {[
              ["Average monthly repayment", estimate.total / months],
              ["Total interest", estimate.interest],
              ["Total management fees", estimate.management],
              ["Application fee (shown separately)", applicationFee],
            ].map(([label, value]) => (
              <div key={label} className="flex flex-wrap justify-between gap-x-4 gap-y-1 py-2">
                <dt className="text-slate-300">{label}</dt>
                <dd className="font-medium tabular-nums">{money(Number(value))}</dd>
              </div>
            ))}
          </dl>
        )}
        <p className="mt-4 text-xs leading-5 text-slate-300">
          Actual instalments may vary. Review your loan agreement for the final cost and repayment schedule.
        </p>
      </div>
    </div>
  );
}

export default function HomePage() {
  const tenant = useTenant() || SITE_CONTENT;
  const products = tenant.services.length ? tenant.services : SITE_CONTENT.services;
  const currency = tenant.currency || "RWF";

  return (
    <div className="text-[#0F1B3D]">
      <section className="relative isolate overflow-hidden bg-[#081A31] text-white" aria-labelledby="home-hero-title">
        <div className="site-public-hero-photo absolute inset-0 lg:left-[22%]" aria-hidden="true">
          <Image
            src="/hero-borrower.webp"
            alt=""
            fill
            priority
            sizes="(min-width: 1024px) 78vw, 100vw"
            className="object-cover object-[center_30%]"
          />
        </div>
        <div className="site-public-hero-overlay pointer-events-none absolute inset-0" aria-hidden="true" />
        <div className="relative mx-auto flex max-w-7xl items-end px-5 pb-12 pt-56 sm:px-8 sm:pb-16 sm:pt-72 lg:min-h-[34rem] lg:items-center lg:py-20">
          <div className="max-w-xl">
            <p className="mb-5 flex items-center gap-3 text-sm font-semibold text-[#F5CE6A]">
              <span className="h-px w-8 bg-[#F5CE6A]" aria-hidden="true" />
              Lending in {tenant.country || "Rwanda"}
            </p>
            <h1 id="home-hero-title" className="text-[clamp(2.6rem,6vw,5.25rem)] font-semibold leading-[1.02] tracking-[-0.055em]">
              Loans for your life <span className="text-[#F5CE6A]">and business.</span>
            </h1>
            <p className="mt-5 max-w-lg text-base leading-7 text-slate-100 sm:text-lg">
              Compare financing for personal needs, business, vehicles, and agriculture. Estimate your repayments before you apply.
            </p>
            <div className="mt-7 flex flex-wrap gap-3">
              <Link href="/apply" className="inline-flex min-h-12 items-center gap-2 rounded-lg bg-[#F5CE6A] px-6 py-3 text-sm font-bold text-[#081A31] hover:bg-[#FBE199]">
                Start an application <ArrowRight size={18} aria-hidden="true" />
              </Link>
              <Link href="#loan-products" className="inline-flex min-h-12 items-center rounded-lg border border-white/60 bg-[#081A31]/50 px-6 py-3 text-sm font-semibold hover:bg-[#081A31]/80">
                Compare loans
              </Link>
            </div>
          </div>
        </div>
      </section>

      <nav aria-label="Popular borrower tasks" className="border-b border-slate-200 bg-white/60">
        <div className="mx-auto grid max-w-7xl divide-y divide-slate-200 px-5 sm:grid-cols-3 sm:divide-x sm:divide-y-0 sm:px-8">
          {quickActions.map(({ title, description, path, icon: Icon }) => (
            <Link key={path} href={path} className="group flex min-w-0 items-center gap-3 px-3 py-5 hover:bg-slate-50 sm:px-4 lg:px-6">
              <span className="grid h-10 w-10 shrink-0 place-items-center rounded-lg bg-[#EDF2F8] text-[#0F1B3D]"><Icon size={19} aria-hidden="true" /></span>
              <span className="min-w-0">
                <span className="block text-sm font-semibold">{title}</span>
                <span className="mt-1 block text-xs leading-5 text-slate-600">{description}</span>
              </span>
              <ArrowUpRight className="ml-auto shrink-0 text-slate-500 group-hover:text-[#0F1B3D]" size={17} aria-hidden="true" />
            </Link>
          ))}
        </div>
      </nav>

      <section id="loan-products" className="mx-auto max-w-7xl scroll-mt-24 px-5 py-12 sm:px-8 sm:py-16">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h2 className="text-3xl font-semibold tracking-tight sm:text-4xl">Compare loan products</h2>
            <p className="mt-2 text-sm leading-6 text-slate-600">Check each loan’s purpose, terms, and required documents.</p>
          </div>
          <Link href="/services" className="inline-flex items-center gap-2 text-sm font-semibold underline underline-offset-4">
            All loans <ArrowRight size={16} aria-hidden="true" />
          </Link>
        </div>
        <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5">
          {products.slice(0, 5).map((product) => {
            const details = productPages[(product.loanType ?? "").toUpperCase()];
            return (
              <Link key={product.title} href={details?.path ?? "/services"}
                className="group flex min-w-0 flex-col overflow-hidden rounded-xl border border-slate-200 bg-white/[.85] hover:border-[#B98823]">
                <div className="relative aspect-[16/9] overflow-hidden bg-slate-200">
                  <Image src={details?.image ?? "/personal-loan.webp"} alt="" fill
                    sizes="(min-width: 1280px) 225px, (min-width: 1024px) 32vw, (min-width: 640px) 48vw, 100vw"
                    className="object-cover motion-safe:transition-transform motion-safe:group-hover:scale-105" />
                </div>
                <div className="flex flex-1 flex-col p-4">
                  <h3 className="text-base font-semibold">{product.title}</h3>
                  <p className="mt-2 flex-1 text-sm leading-6 text-slate-600">{product.description}</p>
                  {product.term && <p className="mt-3 text-xs text-slate-600">Term: {product.term}</p>}
                  <span className="mt-4 flex items-center justify-between border-t border-slate-200 pt-3 text-sm font-semibold">
                    View details <ArrowRight size={16} aria-hidden="true" />
                  </span>
                </div>
              </Link>
            );
          })}
        </div>
      </section>

      <section id="repayment-estimate" className="scroll-mt-24 border-y border-slate-200 bg-[#EAF0F7]/[.55]">
        <div className="mx-auto max-w-7xl px-5 py-12 sm:px-8 sm:py-16">
          <h2 className="text-3xl font-semibold tracking-tight sm:text-4xl">Estimate your repayments</h2>
          <p className="mb-6 mt-2 text-sm leading-6 text-slate-600">Choose a loan, amount, and term to see an estimated cost breakdown.</p>
          <LoanEstimate products={products} currency={currency} />
        </div>
      </section>

      <section className="mx-auto max-w-7xl px-5 py-12 sm:px-8 sm:py-16">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <h2 className="text-3xl font-semibold tracking-tight sm:text-4xl">From application to decision</h2>
          <Link href="/how-it-works" className="font-semibold underline underline-offset-4">How it works</Link>
        </div>
        <ol className="mt-6 grid gap-4 md:grid-cols-3">
          {borrowerSteps.map((step, index) => (
            <li key={step.title} className="rounded-xl border border-slate-200 bg-white/[.85] p-5">
              <span className="mb-3 grid h-8 w-8 place-items-center rounded-full bg-[#FCF2DA] text-sm font-bold text-[#775414]">{index + 1}</span>
              <h3 className="font-semibold">{step.title}</h3>
              <p className="mt-2 text-sm leading-6 text-slate-600">{step.description}</p>
            </li>
          ))}
        </ol>
      </section>

      <section className="border-t border-slate-200 bg-white/[.65]">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-5 px-5 py-8 sm:px-8">
          <div>
            <h2 className="text-2xl font-semibold tracking-tight">Have a question before you apply?</h2>
            <p className="mt-1 text-sm text-slate-600">Ask the Noble team about eligibility, documents, or repayments.</p>
          </div>
          <Link href="/contact" className="inline-flex min-h-11 items-center gap-2 rounded-lg border border-slate-300 px-5 py-2.5 text-sm font-semibold hover:bg-slate-50">
            <Phone size={16} aria-hidden="true" /> Contact Noble
          </Link>
        </div>
      </section>
    </div>
  );
}
