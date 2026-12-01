'use client';

import { Suspense, useEffect, useState } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { useAuth } from '@/lib/auth-context';
import { Sidebar } from '@/components/Sidebar';
import { Header } from '@/components/Header';
import { ChatWidget } from '@/components/ChatWidget';
import { isOperatorUser } from '@/lib/portal';
import { Guide } from '@/components/guide/Guide';
import { SignoffReminder } from '@/components/signoff/SignoffReminder';

export default function AppLayout({ children }: { children: React.ReactNode }) {
  const { user, loading } = useAuth();
  const router = useRouter();
  const pathname = usePathname();
  const [sidebarOpen, setSidebarOpen] = useState(false);

  useEffect(() => {
    if (!loading && !user) router.replace('/login');
  }, [loading, user, router]);

  // Close the mobile drawer on every navigation.
  useEffect(() => {
    setSidebarOpen(false);
  }, [pathname]);

  if (loading || !user) {
    return (
      <main className="flex flex-1 items-center justify-center">
        <p className="text-sm text-slate-500 dark:text-slate-400">Loading…</p>
      </main>
    );
  }

  return (
    <div className="flex h-dvh">
      {/* The first thing a keyboard reaches: past the menu to the page
          (critique M-13). Hidden until focused. */}
      <a
        href="#main"
        className="sr-only z-50 rounded-md bg-emerald-700 px-3 py-2 text-sm font-medium text-white focus:not-sr-only focus:fixed focus:left-3 focus:top-3"
      >
        Skip to content
      </a>
      {sidebarOpen && (
        <div
          className="fixed inset-0 z-30 bg-black/30 lg:hidden"
          onClick={() => setSidebarOpen(false)}
          aria-hidden="true"
        />
      )}
      <Sidebar open={sidebarOpen} />
      {/* min-w-0: without it this flex child grows to fit its widest
          descendant (tab strips, tables), pushing the page sideways on phones. */}
      <div className="flex min-w-0 flex-1 flex-col">
        <Header onMenuClick={() => setSidebarOpen(true)} />
        <main id="main" tabIndex={-1} className="flex-1 overflow-y-auto focus:outline-none bg-slate-50 px-4 pb-24 pt-6 dark:bg-slate-950 sm:px-8 sm:pb-28 sm:pt-8">{children}</main>
      </div>
      {!isOperatorUser(user) && <ChatWidget />}
      <SignoffReminder />
      <Suspense fallback={null}>
        <Guide />
      </Suspense>
    </div>
  );
}
