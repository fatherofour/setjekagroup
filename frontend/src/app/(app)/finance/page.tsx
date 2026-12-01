'use client';

import { Suspense } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { useAuth } from '@/lib/auth-context';
import { Tabs } from '@/components/ui/Tabs';
import { FinanceInvoices } from '@/components/finance/FinanceInvoices';
import { FinanceIncome } from '@/components/finance/FinanceIncome';

const TABS = [
  { value: 'invoices', label: 'Invoices' },
  { value: 'income', label: 'Income' },
];

/** Setjeka Group's own finances (the user, 1 Dec 2026), kept simple: "just
 * invoice generation and income". Apart from a project's Commercial
 * (budgets, estimates, variations, valuations). Administrators only. */
function FinancePage() {
  const { user } = useAuth();
  const params = useSearchParams();
  const router = useRouter();
  const tab = params.get('tab') === 'income' ? 'income' : 'invoices';

  if (user && user.role !== 'ADMIN') {
    return <p className="mx-auto max-w-3xl rounded-md bg-slate-50 px-3 py-2 text-sm text-slate-600 dark:bg-slate-900 dark:text-slate-300">Finance is open to Setjeka&apos;s administrators only.</p>;
  }

  return (
    <div className="mx-auto max-w-5xl space-y-4">
      <div>
        <h1 className="text-2xl font-semibold text-slate-900 dark:text-slate-100">Finance</h1>
        <p className="text-sm text-slate-600 dark:text-slate-300">Setjeka Group&apos;s invoices and income. A project&apos;s budget, estimates and valuations stay in its Commercial.</p>
      </div>
      <Tabs tabs={TABS} value={tab} onChange={(v) => router.replace(v === 'invoices' ? '/finance' : `/finance?tab=${v}`)} />
      {tab === 'invoices' && <FinanceInvoices />}
      {tab === 'income' && <FinanceIncome />}
    </div>
  );
}

export default function Page() {
  return (
    <Suspense fallback={null}>
      <FinancePage />
    </Suspense>
  );
}
