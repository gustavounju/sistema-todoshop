'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { BellRing, LogOut, Package, ShoppingBag, TrendingUp, Users } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';

const NAV_ITEMS = [
  { href: '/', label: 'Cobros', icon: BellRing },
  { href: '/vender', label: 'Vender', icon: ShoppingBag },
  { href: '/stock', label: 'Stock', icon: Package },
  { href: '/clientes', label: 'Clientes', icon: Users },
  { href: '/caja', label: 'Caja', icon: TrendingUp },
];

export function AppShell({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const router = useRouter();

  async function handleLogout() {
    const supabase = createClient();
    await supabase.auth.signOut();
    router.push('/login');
    router.refresh();
  }

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 pb-20 md:pb-6">
      <header className="sticky top-0 z-30 bg-indigo-600 text-white shadow-sm">
        <div className="max-w-5xl mx-auto px-4 h-14 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <Link
              href="/"
              className="bg-white px-2.5 py-1 rounded-lg shadow-xs flex items-center shrink-0"
              aria-label="TodoShop Inicio"
            >
              <img src="/logo.png" alt="TodoShop" className="h-6 w-auto object-contain" />
            </Link>
            <span className="text-indigo-200 text-sm hidden sm:inline">| {title}</span>
          </div>

          <nav className="hidden md:flex items-center gap-1">
            {NAV_ITEMS.map(({ href, label, icon: Icon }) => {
              const active = pathname === href;
              return (
                <Link
                  key={href}
                  href={href}
                  className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-sm font-medium transition ${
                    active ? 'bg-white/20 text-white' : 'text-indigo-100 hover:bg-white/10'
                  }`}
                >
                  <Icon className="w-4 h-4" />
                  {label}
                </Link>
              );
            })}
          </nav>

          <button
            onClick={handleLogout}
            title="Cerrar sesión"
            className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium bg-indigo-700 hover:bg-indigo-800 transition cursor-pointer"
          >
            <LogOut className="w-4 h-4" />
            <span className="hidden sm:inline">Salir</span>
          </button>
        </div>
      </header>

      <main className="flex-1 max-w-5xl w-full mx-auto px-3 sm:px-4 py-4">{children}</main>

      <nav className="md:hidden fixed bottom-0 inset-x-0 z-30 bg-white border-t border-slate-200 grid grid-cols-5 h-16 shadow-lg">
        {NAV_ITEMS.map(({ href, label, icon: Icon }) => {
          const active = pathname === href;
          return (
            <Link
              key={href}
              href={href}
              className={`flex flex-col items-center justify-center gap-0.5 text-xs font-medium transition ${
                active ? 'text-indigo-600' : 'text-slate-500 hover:text-slate-800'
              }`}
            >
              <Icon className={`w-5 h-5 ${active ? 'stroke-[2.5]' : ''}`} />
              <span>{label}</span>
            </Link>
          );
        })}
      </nav>
    </div>
  );
}
