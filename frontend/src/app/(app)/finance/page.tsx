'use client';

import { Suspense } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { useAuth } from '@/lib/auth-context';
import { Tabs } from '@/components/ui/Tabs';
import { FinanceOverview } from '@/components/finance/FinanceOverview';
import { FinanceInvoices } from '@/components/finance/FinanceInvoices';
import { FinanceExpenses } from '@/components/finance/FinanceExpenses';
import { FeeSchedules } from '@/components/finance/FeeSchedules';

const TABS = [
  { value: 'overview', label: 'Overview' },
  { value: 'invoices', label: 'Invoices' },
  { value: 'expenses', label: 'Expenses' },
  { value: 'fees', label: 'Fee schedules' },
];

/** Setjeka Group's own finances (the user, 1 Dec 2026): apart from a
 * project's Commercial (budgets, estimates, variations, valuations), this is
 * the company's money: the invoices it raises, the payments it receives,
 * what it spends, and each project's fee. Administrators only. */
function FinancePage() {
  const { user } = useAuth();
  const params = useSearchParams();
  const router = useRouter();
  const tab = TABS.some((t) => t.value === params.get('tab')) ? params.get('tab')! : 'overview';

  if (user && user.role !== 'ADMIN') {
    return <p className="mx-auto max-w-3xl rounded-md bg-slate-50 px-3 py-2 text-sm text-slate-600 dark:bg-slate-900 dark:text-slate-300">Finance is open to Setjeka&apos;s administrators only.</p>;
  }

  return (
    <div className="mx-auto max-w-6xl space-y-4">
      <div>
        <h1 className="text-2xl font-semibold text-slate-900 dark:text-slate-100">Finance</h1>
        <p className="text-sm text-slate-600 dark:text-slate-300">Setjeka Group&apos;s own money: invoices, payments received, expenses and project fees. A project&apos;s budget, estimates and valuations stay in its Commercial.</p>
      </div>
      <Tabs tabs={TABS} value={tab} onChange={(v) => router.replace(v === 'overview' ? '/finance' : `/finance?tab=${v}`)} />
      {tab === 'overview' && <FinanceOverview />}
      {tab === 'invoices' && <FinanceInvoices />}
      {tab === 'expenses' && <FinanceExpenses />}
      {tab === 'fees' && <FeeSchedules />}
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
