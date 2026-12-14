'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { AlertCircle, CalendarClock, CheckCircle2, MessageCircle, Plus, Wallet } from 'lucide-react';
import { AppShell } from '@/components/AppShell';
import { createClient } from '@/lib/supabase/client';
import { buildWhatsappUrl, formatMoney, Installment, PaymentMethod, Sale } from '@/lib/types';

interface PendingRow {
  sale: Sale;
  installment?: Installment;
  customerName: string;
  customerPhone: string | null;
  dueDate: string;
  pendingAmount: number;
  isOverdue: boolean;
  isThisWeek: boolean;
}

function getDateBounds() {
  const now = new Date();
  const todayStr = now.toISOString().slice(0, 10);
  const weekDate = new Date(now);
  weekDate.setDate(weekDate.getDate() + 7);
  const weekStr = weekDate.toISOString().slice(0, 10);
  return { todayStr, weekStr };
}

export default function CobrosPage() {
  const [sales, setSales] = useState<Sale[]>([]);
  const [activeReservationsCount, setActiveReservationsCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [dateBounds, setDateBounds] = useState<{ todayStr: string; weekStr: string }>({
    todayStr: '',
    weekStr: '',
  });

  // Modal de cobro
  const [payingRow, setPayingRow] = useState<PendingRow | null>(null);
  const [payAmount, setPayAmount] = useState('');
  const [payMethod, setPayMethod] = useState<PaymentMethod>('efectivo');
  const [payNotes, setPayNotes] = useState('');
  const [savingPay, setSavingPay] = useState(false);

  const loadData = useCallback(async () => {
    const supabase = createClient();

    const [salesRes, resCount] = await Promise.all([
      supabase
        .from('sales')
        .select('*, customer:customers(*), installments(*)')
        .in('status', ['pendiente', 'parcial'])
        .order('sale_date', { ascending: false }),
      supabase.from('reservations').select('id', { count: 'exact', head: true }).eq('status', 'activa'),
    ]);

    if (salesRes.error) {
      setError(salesRes.error.message);
    } else {
      setError(null);
      setSales((salesRes.data as Sale[]) ?? []);
    }
    setDateBounds(getDateBounds());
    setActiveReservationsCount(resCount.count ?? 0);
    setLoading(false);
  }, []);

  useEffect(() => {
    let active = true;
    const supabase = createClient();

    Promise.all([
      supabase
        .from('sales')
        .select('*, customer:customers(*), installments(*)')
        .in('status', ['pendiente', 'parcial'])
        .order('sale_date', { ascending: false }),
      supabase.from('reservations').select('id', { count: 'exact', head: true }).eq('status', 'activa'),
    ]).then(([salesRes, resCount]) => {
      if (!active) return;
      if (salesRes.error) {
        setError(salesRes.error.message);
      } else {
        setError(null);
        setSales((salesRes.data as Sale[]) ?? []);
      }
      setDateBounds(getDateBounds());
      setActiveReservationsCount(resCount.count ?? 0);
      setLoading(false);
    });

    return () => {
      active = false;
    };
  }, []);

  const { rows, totalReceivable, overdueTotal, weekTotal } = useMemo(() => {
    const { todayStr, weekStr } = dateBounds;
    const list: PendingRow[] = [];
    let totalRec = 0;
    let overdue = 0;
    let week = 0;

    for (const sale of sales) {
      const saleRemaining = Math.max(0, Number(sale.total_amount) - Number(sale.paid_amount));
      if (saleRemaining <= 0) continue;
      totalRec += saleRemaining;

      const pendingInsts = (sale.installments ?? [])
        .filter((i) => i.status !== 'pagada')
        .sort((a, b) => a.due_date.localeCompare(b.due_date));

      if (pendingInsts.length > 0) {
        const nextInst = pendingInsts[0];
        const instRem = Math.max(0, Number(nextInst.amount_due) - Number(nextInst.amount_paid));
        const isOverdue = Boolean(todayStr) && nextInst.due_date < todayStr;
        const isThisWeek = Boolean(todayStr) && !isOverdue && nextInst.due_date <= weekStr;

        if (isOverdue) overdue += instRem;
        if (isThisWeek) week += instRem;

        list.push({
          sale,
          installment: nextInst,
          customerName: sale.customer?.name ?? 'Cliente',
          customerPhone: sale.customer?.phone ?? null,
          dueDate: nextInst.due_date,
          pendingAmount: instRem,
          isOverdue,
          isThisWeek,
        });
      } else {
        const saleDateStr = sale.sale_date.slice(0, 10);
        const isOverdue = Boolean(todayStr) && saleDateStr < todayStr;
        if (isOverdue) overdue += saleRemaining;
        list.push({
          sale,
          customerName: sale.customer?.name ?? 'Cliente',
          customerPhone: sale.customer?.phone ?? null,
          dueDate: saleDateStr,
          pendingAmount: saleRemaining,
          isOverdue,
          isThisWeek: false,
        });
      }
    }

    list.sort((a, b) => a.dueDate.localeCompare(b.dueDate));
    return { rows: list, totalReceivable: totalRec, overdueTotal: overdue, weekTotal: week };
  }, [sales, dateBounds]);

  function openPayModal(row: PendingRow) {
    setPayingRow(row);
    setPayAmount(String(row.pendingAmount));
    setPayMethod('efectivo');
    setPayNotes('');
  }

  async function handleConfirmPay(e: React.FormEvent) {
    e.preventDefault();
    if (!payingRow) return;
    const amount = Number(payAmount);
    if (!amount || amount <= 0) return;

    setSavingPay(true);
    const supabase = createClient();
    const { error: rpcError } = await supabase.rpc('register_payment', {
      p_sale_id: payingRow.sale.id,
      p_amount: amount,
      p_payment_method: payMethod,
      p_installment_id: payingRow.installment?.id ?? null,
      p_notes: payNotes.trim() || null,
    });

    setSavingPay(false);
    if (rpcError) {
      alert(rpcError.message);
      return;
    }
    setPayingRow(null);
    await loadData();
  }

  return (
    <AppShell title="Cobros y Recordatorios">
      <div className="space-y-4">
        {/* Resumen rápido */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
          <div className="bg-white rounded-xl p-3 border border-slate-200 shadow-xs">
            <p className="text-xs text-slate-500">Total a cobrar</p>
            <p className="text-lg font-bold text-slate-900">{formatMoney(totalReceivable)}</p>
          </div>
          <div className="bg-rose-50 rounded-xl p-3 border border-rose-200 shadow-xs">
            <p className="text-xs text-rose-700 font-medium">Vencido</p>
            <p className="text-lg font-bold text-rose-700">{formatMoney(overdueTotal)}</p>
          </div>
          <div className="bg-amber-50 rounded-xl p-3 border border-amber-200 shadow-xs">
            <p className="text-xs text-amber-800 font-medium">Próx. 7 días</p>
            <p className="text-lg font-bold text-amber-800">{formatMoney(weekTotal)}</p>
          </div>
          <Link
            href="/stock?tab=reservas"
            className="bg-indigo-50 rounded-xl p-3 border border-indigo-200 shadow-xs hover:bg-indigo-100 transition"
          >
            <p className="text-xs text-indigo-700 font-medium">Reservas activas</p>
            <p className="text-lg font-bold text-indigo-700">{activeReservationsCount}</p>
          </Link>
        </div>

        {/* Acciones rápidas */}
        <div className="flex gap-2">
          <Link
            href="/vender"
            className="flex-1 flex items-center justify-center gap-2 bg-indigo-600 hover:bg-indigo-700 text-white font-semibold py-2.5 px-4 rounded-xl text-sm shadow-xs transition"
          >
            <Plus className="w-4 h-4" />
            Nueva Venta
          </Link>
          <Link
            href="/stock"
            className="flex items-center justify-center gap-2 bg-white hover:bg-slate-100 text-slate-800 border border-slate-300 font-semibold py-2.5 px-4 rounded-xl text-sm shadow-xs transition"
          >
            Ver Stock
          </Link>
        </div>

        {/* Lista de recordatorios */}
        <section className="space-y-2.5">
          <h2 className="text-sm font-semibold text-slate-700 flex items-center gap-1.5">
            <CalendarClock className="w-4 h-4 text-indigo-600" />
            Recordatorios de cobro ({rows.length})
          </h2>

          {error && (
            <div className="bg-rose-50 border border-rose-200 text-rose-700 text-sm rounded-xl p-3">
              Error al cargar datos: {error}. Verificá que hayas ejecutado el esquema SQL en Supabase.
            </div>
          )}

          {loading ? (
            <p className="text-sm text-slate-500 py-6 text-center">Cargando cobranzas...</p>
          ) : rows.length === 0 ? (
            <div className="bg-white rounded-2xl border border-slate-200 p-6 text-center">
              <CheckCircle2 className="w-8 h-8 text-emerald-500 mx-auto mb-2" />
              <p className="text-sm font-medium text-slate-700">¡No tenés cobros pendientes!</p>
              <p className="text-xs text-slate-500 mt-1">
                Cuando registres ventas en cuotas o fiado sin pago inicial, aparecerán acá.
              </p>
            </div>
          ) : (
            <div className="space-y-2.5">
              {rows.map((row) => {
                const saleBalance = Number(row.sale.total_amount) - Number(row.sale.paid_amount);
                const msg = `Hola ${row.customerName}! Te recuerdo tu cuota de TodoShop por ${formatMoney(
                  row.pendingAmount
                )} (vence ${row.dueDate}). Saldo total de la compra: ${formatMoney(saleBalance)}. ¡Gracias!`;
                const waUrl = buildWhatsappUrl(row.customerPhone, msg);

                return (
                  <div
                    key={`${row.sale.id}-${row.installment?.id ?? 'sale'}`}
                    className={`bg-white rounded-xl border p-3.5 shadow-xs ${row.isOverdue
                        ? 'border-rose-300 bg-rose-50/30'
                        : row.isThisWeek
                          ? 'border-amber-300'
                          : 'border-slate-200'
                      }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="flex items-center gap-1.5">
                          <span className="font-semibold text-slate-900">{row.customerName}</span>
                          {row.isOverdue && (
                            <span className="inline-flex items-center gap-0.5 text-[11px] font-semibold bg-rose-100 text-rose-700 px-2 py-0.5 rounded-full">
                              <AlertCircle className="w-3 h-3" /> Vencido
                            </span>
                          )}
                          {row.isThisWeek && !row.isOverdue && (
                            <span className="text-[11px] font-semibold bg-amber-100 text-amber-800 px-2 py-0.5 rounded-full">
                              Esta semana
                            </span>
                          )}
                        </div>
                        <p className="text-xs text-slate-500 mt-0.5">
                          {row.installment
                            ? `Cuota #${row.installment.installment_number} · Vence: ${row.dueDate}`
                            : `Fiado sin inicial · Fecha: ${row.dueDate}`}
                        </p>
                        <p className="text-xs text-slate-500">
                          Saldo total venta: {formatMoney(saleBalance)} de {formatMoney(row.sale.total_amount)}
                        </p>
                      </div>

                      <div className="text-right">
                        <p className="text-base font-bold text-slate-900">{formatMoney(row.pendingAmount)}</p>
                      </div>
                    </div>

                    <div className="mt-3 flex items-center gap-2">
                      <button
                        onClick={() => openPayModal(row)}
                        className="flex-1 flex items-center justify-center gap-1.5 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold py-2 px-3 rounded-lg transition cursor-pointer"
                      >
                        <Wallet className="w-3.5 h-3.5" />
                        Registrar cobro
                      </button>

                      {waUrl && (
                        <a
                          href={waUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="flex items-center justify-center gap-1.5 bg-green-50 hover:bg-green-100 text-green-700 border border-green-300 text-xs font-semibold py-2 px-3 rounded-lg transition"
                        >
                          <MessageCircle className="w-3.5 h-3.5" />
                          WhatsApp
                        </a>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </div>

      {/* Modal de cobro */}
      {payingRow && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div className="bg-white w-full sm:max-w-md rounded-t-2xl sm:rounded-2xl p-5 shadow-xl">
            <h3 className="text-base font-bold text-slate-900">
              Registrar cobro — {payingRow.customerName}
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Saldo total de la venta:{' '}
              {formatMoney(Number(payingRow.sale.total_amount) - Number(payingRow.sale.paid_amount))}
            </p>

            <form onSubmit={handleConfirmPay} className="mt-4 space-y-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Monto a cobrar ($)</label>
                <input
                  type="number"
                  step="1"
                  min="1"
                  max={Number(payingRow.sale.total_amount) - Number(payingRow.sale.paid_amount)}
                  required
                  value={payAmount}
                  onChange={(e) => setPayAmount(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:ring-2 focus:ring-indigo-500 focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Medio de pago</label>
                <select
                  value={payMethod}
                  onChange={(e) => setPayMethod(e.target.value as PaymentMethod)}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm bg-white focus:ring-2 focus:ring-indigo-500 focus:outline-none"
                >
                  <option value="efectivo">Efectivo</option>
                  <option value="transferencia">Transferencia</option>
                  <option value="mercado_pago">Mercado Pago</option>
                  <option value="tarjeta">Tarjeta</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Nota (opcional)</label>
                <input
                  type="text"
                  value={payNotes}
                  onChange={(e) => setPayNotes(e.target.value)}
                  placeholder="Ej. Pagó en mano"
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:ring-2 focus:ring-indigo-500 focus:outline-none"
                />
              </div>

              <div className="flex gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setPayingRow(null)}
                  className="flex-1 py-2.5 rounded-xl border border-slate-300 text-sm font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={savingPay}
                  className="flex-1 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white text-sm font-semibold cursor-pointer"
                >
                  {savingPay ? 'Guardando...' : 'Confirmar cobro'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </AppShell>
  );
}