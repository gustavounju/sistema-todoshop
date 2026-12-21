'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { AlertCircle, CalendarClock, CheckCircle2, History, MessageCircle, Pencil, Plus, Wallet, X } from 'lucide-react';
import { AppShell } from '@/components/AppShell';
import { createClient } from '@/lib/supabase/client';
import { buildWhatsappUrl, formatMoney, Installment, Payment, PaymentMethod, Sale } from '@/lib/types';

const PAYMENT_METHOD_LABELS: Record<PaymentMethod, string> = {
  efectivo: 'Efectivo',
  transferencia: 'Transferencia',
  mercado_pago: 'Mercado Pago',
  tarjeta: 'Tarjeta',
};

interface PaymentHistoryEntry {
  payment: Payment;
  saleDate: string;
  saleTotal: number;
}

interface PendingSaleItem {
  sale: Sale;
  installment?: Installment;
  dueDate: string;
  nextDueAmount: number;
  saleBalance: number;
  lastPayment: { amount: number; date: string } | null;
  isOverdue: boolean;
  isThisWeek: boolean;
}

interface CustomerDebtGroup {
  customerId: string;
  customerName: string;
  customerPhone: string | null;
  items: PendingSaleItem[];
  payments: PaymentHistoryEntry[];
  totalPaid: number;
  totalDebt: number;
  earliestDueDate: string;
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

  // Modal de cobro unificado por cliente
  const [payingGroup, setPayingGroup] = useState<CustomerDebtGroup | null>(null);
  const [historyGroup, setHistoryGroup] = useState<CustomerDebtGroup | null>(null);
  const [editingPlan, setEditingPlan] = useState<{
    customerName: string;
    item: PendingSaleItem;
  } | null>(null);
  const [editInstCount, setEditInstCount] = useState('1');
  const [editFirstDueDate, setEditFirstDueDate] = useState('');
  const [savingPlan, setSavingPlan] = useState(false);
  const [targetSaleId, setTargetSaleId] = useState<string>('auto');
  const [payAmount, setPayAmount] = useState('');
  const [payMethod, setPayMethod] = useState<PaymentMethod>('efectivo');
  const [payNotes, setPayNotes] = useState('');
  const [savingPay, setSavingPay] = useState(false);

  const loadData = useCallback(async () => {
    const supabase = createClient();

    const [salesRes, resCount] = await Promise.all([
      supabase
        .from('sales')
        .select('*, customer:customers(*), installments(*), payments(*)')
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
        .select('*, customer:customers(*), installments(*), payments(*)')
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

  const { groups, totalReceivable, overdueTotal, weekTotal } = useMemo(() => {
    const { todayStr, weekStr } = dateBounds;
    const byCustomer = new Map<string, CustomerDebtGroup>();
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

      const salePaymentsSorted = [...(sale.payments ?? [])].sort((a, b) =>
        b.paid_at.localeCompare(a.paid_at)
      );
      const lastPayment =
        salePaymentsSorted.length > 0
          ? {
              amount: Number(salePaymentsSorted[0].amount),
              date: salePaymentsSorted[0].paid_at.slice(0, 10),
            }
          : null;

      let item: PendingSaleItem;
      if (pendingInsts.length > 0) {
        const nextInst = pendingInsts[0];
        const instRem = Math.max(0, Number(nextInst.amount_due) - Number(nextInst.amount_paid));
        const isOverdue = Boolean(todayStr) && nextInst.due_date < todayStr;
        const isThisWeek = Boolean(todayStr) && !isOverdue && nextInst.due_date <= weekStr;

        if (isOverdue) overdue += instRem;
        if (isThisWeek) week += instRem;

        item = {
          sale,
          installment: nextInst,
          dueDate: nextInst.due_date,
          nextDueAmount: instRem,
          saleBalance: saleRemaining,
          lastPayment,
          isOverdue,
          isThisWeek,
        };
      } else {
        const saleDateStr = sale.sale_date.slice(0, 10);
        const isOverdue = Boolean(todayStr) && saleDateStr < todayStr;
        if (isOverdue) overdue += saleRemaining;
        item = {
          sale,
          dueDate: saleDateStr,
          nextDueAmount: saleRemaining,
          saleBalance: saleRemaining,
          lastPayment,
          isOverdue,
          isThisWeek: false,
        };
      }

      const salePayments: PaymentHistoryEntry[] = (sale.payments ?? []).map((payment) => ({
        payment,
        saleDate: sale.sale_date.slice(0, 10),
        saleTotal: Number(sale.total_amount),
      }));
      const salePaid = Number(sale.paid_amount) || 0;

      const existing = byCustomer.get(sale.customer_id);
      if (existing) {
        existing.items.push(item);
        existing.payments.push(...salePayments);
        existing.totalPaid += salePaid;
        existing.totalDebt += saleRemaining;
        if (item.dueDate < existing.earliestDueDate) {
          existing.earliestDueDate = item.dueDate;
        }
        if (item.isOverdue) existing.isOverdue = true;
        if (item.isThisWeek) existing.isThisWeek = true;
      } else {
        byCustomer.set(sale.customer_id, {
          customerId: sale.customer_id,
          customerName: sale.customer?.name ?? 'Cliente',
          customerPhone: sale.customer?.phone ?? null,
          items: [item],
          payments: salePayments,
          totalPaid: salePaid,
          totalDebt: saleRemaining,
          earliestDueDate: item.dueDate,
          isOverdue: item.isOverdue,
          isThisWeek: item.isThisWeek,
        });
      }
    }

    const groupedList = Array.from(byCustomer.values()).map((g) => {
      g.items.sort((a, b) => a.dueDate.localeCompare(b.dueDate));
      g.payments.sort((a, b) => b.payment.paid_at.localeCompare(a.payment.paid_at));
      return {
        ...g,
        isThisWeek: !g.isOverdue && g.isThisWeek,
      };
    });

    groupedList.sort((a, b) => a.earliestDueDate.localeCompare(b.earliestDueDate));
    return { groups: groupedList, totalReceivable: totalRec, overdueTotal: overdue, weekTotal: week };
  }, [sales, dateBounds]);

  function openEditPlanModal(customerName: string, item: PendingSaleItem) {
    const unpaidCount = (item.sale.installments ?? []).filter((i) => i.status !== 'pagada').length;
    setEditingPlan({ customerName, item });
    setEditInstCount(String(Math.max(1, unpaidCount || 1)));
    setEditFirstDueDate(item.dueDate);
  }

  function getEditPlanPreview(): { number: number; due_date: string; amount_due: number }[] {
    if (!editingPlan || !editFirstDueDate) return [];
    const balance = editingPlan.item.saleBalance;
    const count = Math.min(24, Math.max(1, parseInt(editInstCount, 10) || 1));
    const baseAmount = Math.floor((balance / count) * 100) / 100;
    const result: { number: number; due_date: string; amount_due: number }[] = [];
    const paidCount = (editingPlan.item.sale.installments ?? []).filter(
      (i) => i.status === 'pagada'
    ).length;

    for (let i = 0; i < count; i++) {
      const d = new Date(`${editFirstDueDate}T12:00:00`);
      if (Number.isNaN(d.getTime())) return [];
      d.setMonth(d.getMonth() + i);
      const amount =
        i === count - 1
          ? Math.round((balance - baseAmount * (count - 1)) * 100) / 100
          : baseAmount;
      result.push({
        number: paidCount + i + 1,
        due_date: d.toISOString().slice(0, 10),
        amount_due: amount,
      });
    }
    return result;
  }

  const editPlanPreview = getEditPlanPreview();

  async function handleSaveEditPlan(e: React.FormEvent) {
    e.preventDefault();
    if (!editingPlan || editPlanPreview.length === 0) return;

    setSavingPlan(true);
    const supabase = createClient();
    const saleId = editingPlan.item.sale.id;

    const { error: delError } = await supabase
      .from('installments')
      .delete()
      .eq('sale_id', saleId)
      .neq('status', 'pagada');

    if (delError) {
      setSavingPlan(false);
      alert(delError.message);
      return;
    }

    const { error: insError } = await supabase.from('installments').insert(
      editPlanPreview.map((inst) => ({
        sale_id: saleId,
        installment_number: inst.number,
        due_date: inst.due_date,
        amount_due: inst.amount_due,
        amount_paid: 0,
        status: 'pendiente',
      }))
    );

    setSavingPlan(false);
    if (insError) {
      alert(insError.message);
      await loadData();
      return;
    }

    setEditingPlan(null);
    await loadData();
  }

  function openPayModal(group: CustomerDebtGroup) {
    setPayingGroup(group);
    setTargetSaleId('auto');
    const defaultAmount =
      group.items.length === 1 ? group.items[0].nextDueAmount : group.totalDebt;
    setPayAmount(String(defaultAmount));
    setPayMethod('efectivo');
    setPayNotes('');
  }

  function handleTargetSaleChange(nextTarget: string) {
    setTargetSaleId(nextTarget);
    if (!payingGroup) return;
    if (nextTarget === 'auto') {
      setPayAmount(String(payingGroup.totalDebt));
    } else {
      const found = payingGroup.items.find((i) => i.sale.id === nextTarget);
      if (found) {
        setPayAmount(String(found.nextDueAmount));
      }
    }
  }

  const maxPayableAmount = useMemo(() => {
    if (!payingGroup) return 0;
    if (targetSaleId === 'auto') return payingGroup.totalDebt;
    const found = payingGroup.items.find((i) => i.sale.id === targetSaleId);
    return found ? found.saleBalance : payingGroup.totalDebt;
  }, [payingGroup, targetSaleId]);

  async function handleConfirmPay(e: React.FormEvent) {
    e.preventDefault();
    if (!payingGroup) return;
    const amount = Number(payAmount);
    if (!amount || amount <= 0) return;

    setSavingPay(true);
    const supabase = createClient();

    if (targetSaleId !== 'auto') {
      const item = payingGroup.items.find((i) => i.sale.id === targetSaleId);
      if (!item) {
        setSavingPay(false);
        return;
      }
      const { error: rpcError } = await supabase.rpc('register_payment', {
        p_sale_id: item.sale.id,
        p_amount: amount,
        p_payment_method: payMethod,
        p_installment_id: item.installment?.id ?? null,
        p_notes: payNotes.trim() || null,
      });

      setSavingPay(false);
      if (rpcError) {
        alert(rpcError.message);
        return;
      }
    } else {
      let remaining = amount;
      for (const item of payingGroup.items) {
        if (remaining <= 0) break;
        const toPay = Math.min(remaining, item.saleBalance);
        if (toPay <= 0) continue;

        const { error: rpcError } = await supabase.rpc('register_payment', {
          p_sale_id: item.sale.id,
          p_amount: toPay,
          p_payment_method: payMethod,
          p_installment_id: item.installment?.id ?? null,
          p_notes: payNotes.trim() || null,
        });

        if (rpcError) {
          setSavingPay(false);
          alert(rpcError.message);
          await loadData();
          return;
        }
        remaining = Math.round((remaining - toPay) * 100) / 100;
      }
      setSavingPay(false);
    }

    setPayingGroup(null);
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

        {/* Lista de recordatorios unificados por cliente */}
        <section className="space-y-2.5">
          <h2 className="text-sm font-semibold text-slate-700 flex items-center gap-1.5">
            <CalendarClock className="w-4 h-4 text-indigo-600" />
            Recordatorios de cobro ({groups.length})
          </h2>

          {error && (
            <div className="bg-rose-50 border border-rose-200 text-rose-700 text-sm rounded-xl p-3">
              Error al cargar datos: {error}. Verificá que hayas ejecutado el esquema SQL en Supabase.
            </div>
          )}

          {loading ? (
            <p className="text-sm text-slate-500 py-6 text-center">Cargando cobranzas...</p>
          ) : groups.length === 0 ? (
            <div className="bg-white rounded-2xl border border-slate-200 p-6 text-center">
              <CheckCircle2 className="w-8 h-8 text-emerald-500 mx-auto mb-2" />
              <p className="text-sm font-medium text-slate-700">¡No tenés cobros pendientes!</p>
              <p className="text-xs text-slate-500 mt-1">
                Cuando registres ventas en cuotas o fiado sin pago inicial, aparecerán acá.
              </p>
            </div>
          ) : (
            <div className="space-y-2.5">
              {groups.map((group) => {
                const firstItem = group.items[0];
                const isMultiple = group.items.length > 1;
                const msg = isMultiple
                  ? `Hola ${group.customerName}! Te recuerdo tu saldo pendiente en TodoShop por un total de ${formatMoney(
                      group.totalDebt
                    )} (${group.items.length} compras, próximo vencimiento ${group.earliestDueDate}). ¡Gracias!`
                  : `Hola ${group.customerName}! Te recuerdo tu cuota de TodoShop por ${formatMoney(
                      firstItem.nextDueAmount
                    )} (vence ${firstItem.dueDate}). Saldo total de la compra: ${formatMoney(
                      firstItem.saleBalance
                    )}. ¡Gracias!`;
                const waUrl = buildWhatsappUrl(group.customerPhone, msg);

                return (
                  <div
                    key={group.customerId}
                    className={`bg-white rounded-xl border p-3.5 shadow-xs ${
                      group.isOverdue
                        ? 'border-rose-300 bg-rose-50/30'
                        : group.isThisWeek
                          ? 'border-amber-300'
                          : 'border-slate-200'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="font-semibold text-slate-900">{group.customerName}</span>
                          {isMultiple && (
                            <span className="text-[11px] font-semibold bg-indigo-50 text-indigo-700 px-2 py-0.5 rounded-full">
                              {group.items.length} ventas
                            </span>
                          )}
                          {group.isOverdue && (
                            <span className="inline-flex items-center gap-0.5 text-[11px] font-semibold bg-rose-100 text-rose-700 px-2 py-0.5 rounded-full">
                              <AlertCircle className="w-3 h-3" /> Vencido
                            </span>
                          )}
                          {group.isThisWeek && !group.isOverdue && (
                            <span className="text-[11px] font-semibold bg-amber-100 text-amber-800 px-2 py-0.5 rounded-full">
                              Esta semana
                            </span>
                          )}
                        </div>

                        {!isMultiple ? (
                          <>
                            <p className="text-xs text-slate-600 mt-0.5">
                              {firstItem.installment
                                ? `Cuota #${firstItem.installment.installment_number} · Vence el ${firstItem.dueDate}`
                                : `Fiado sin entrega inicial · Fecha: ${firstItem.dueDate}`}
                            </p>
                            <p className="text-xs text-slate-500 mt-0.5">
                              Total compra: {formatMoney(firstItem.sale.total_amount)} ·{' '}
                              {Number(firstItem.sale.paid_amount) > 0
                                ? `Pagado: ${formatMoney(firstItem.sale.paid_amount)}`
                                : 'Sin pagos registrados'}
                            </p>
                            {firstItem.lastPayment && (
                              <p className="text-xs text-emerald-700 font-medium mt-0.5">
                                Último pago: {formatMoney(firstItem.lastPayment.amount)} el{' '}
                                {firstItem.lastPayment.date}
                              </p>
                            )}
                          </>
                        ) : (
                          <p className="text-xs text-slate-500 mt-0.5">
                            Próximo vencimiento: {group.earliestDueDate} · Deuda total unificada
                          </p>
                        )}
                      </div>

                      <div className="text-right shrink-0">
                        <p className="text-[11px] text-slate-500">
                          {isMultiple ? 'Deuda total' : 'Falta cobrar'}
                        </p>
                        <p className="text-base font-bold text-slate-900">
                          {formatMoney(group.totalDebt)}
                        </p>
                        {!isMultiple && firstItem.nextDueAmount < firstItem.saleBalance && (
                          <p className="text-[11px] text-slate-500">
                            Próx. cuota: {formatMoney(firstItem.nextDueAmount)}
                          </p>
                        )}
                      </div>
                    </div>

                    {isMultiple && (
                      <div className="mt-2.5 rounded-lg bg-slate-50 border border-slate-100 divide-y divide-slate-100">
                        {group.items.map((item) => (
                          <div
                            key={item.sale.id}
                            className="px-2.5 py-2 flex items-center justify-between gap-2 text-xs"
                          >
                            <div className="min-w-0 space-y-0.5">
                              <p className="text-slate-800 font-medium truncate">
                                {item.installment
                                  ? `Cuota #${item.installment.installment_number} · Vence el ${item.dueDate}`
                                  : `Fiado sin entrega inicial · Fecha: ${item.dueDate}`}
                                {item.isOverdue && (
                                  <span className="ml-1.5 text-[10px] font-semibold text-rose-700">
                                    (Vencido)
                                  </span>
                                )}
                              </p>
                              <p className="text-[11px] text-slate-500">
                                Total compra: {formatMoney(item.sale.total_amount)} ·{' '}
                                {Number(item.sale.paid_amount) > 0
                                  ? `Pagado: ${formatMoney(item.sale.paid_amount)}`
                                  : 'Sin pagos registrados'}
                              </p>
                              {item.lastPayment && (
                                <p className="text-[11px] text-emerald-700 font-medium">
                                  Último pago: {formatMoney(item.lastPayment.amount)} el{' '}
                                  {item.lastPayment.date}
                                </p>
                              )}
                            </div>
                            <div className="flex items-center gap-2 shrink-0">
                              <div className="text-right">
                                <p className="text-[10px] text-slate-400">Falta</p>
                                <span className="font-semibold text-slate-900">
                                  {formatMoney(item.saleBalance)}
                                </span>
                              </div>
                              <button
                                type="button"
                                onClick={() => openEditPlanModal(group.customerName, item)}
                                title="Editar cuotas y vencimiento"
                                aria-label="Editar cuotas y vencimiento"
                                className="p-1.5 rounded-lg text-slate-400 hover:text-indigo-600 hover:bg-indigo-50 transition cursor-pointer"
                              >
                                <Pencil className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}

                    <div className="mt-3 flex flex-wrap items-center gap-2">
                      <button
                        onClick={() => openPayModal(group)}
                        className="flex-1 min-w-[140px] flex items-center justify-center gap-1.5 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold py-2 px-3 rounded-lg transition cursor-pointer"
                      >
                        <Wallet className="w-3.5 h-3.5" />
                        Registrar cobro
                      </button>

                      {!isMultiple && (
                        <button
                          type="button"
                          onClick={() => openEditPlanModal(group.customerName, firstItem)}
                          className="flex items-center justify-center gap-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 border border-slate-200 text-xs font-semibold py-2 px-3 rounded-lg transition cursor-pointer"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                          Editar cuotas
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={() => setHistoryGroup(group)}
                        className="flex items-center justify-center gap-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 border border-slate-200 text-xs font-semibold py-2 px-3 rounded-lg transition cursor-pointer"
                      >
                        <History className="w-3.5 h-3.5" />
                        Historial{group.payments.length > 0 ? ` (${group.payments.length})` : ''}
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

      {/* Modal de edición de cuotas y vencimiento */}
      {editingPlan && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div className="bg-white w-full sm:max-w-md rounded-t-2xl sm:rounded-2xl p-5 shadow-xl">
            <div className="flex items-start justify-between gap-2">
              <div>
                <h3 className="text-base font-bold text-slate-900">
                  Editar cuotas — {editingPlan.customerName}
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Saldo pendiente a reprogramar:{' '}
                  <strong className="text-slate-800">
                    {formatMoney(editingPlan.item.saleBalance)}
                  </strong>
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEditingPlan(null)}
                aria-label="Cerrar edición de cuotas"
                className="p-1 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveEditPlan} className="mt-4 space-y-3">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Cantidad de cuotas
                  </label>
                  <input
                    type="number"
                    min="1"
                    max="24"
                    required
                    value={editInstCount}
                    onChange={(e) => setEditInstCount(e.target.value)}
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:ring-2 focus:ring-indigo-500 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Próximo vencimiento
                  </label>
                  <input
                    type="date"
                    required
                    value={editFirstDueDate}
                    onChange={(e) => setEditFirstDueDate(e.target.value)}
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:ring-2 focus:ring-indigo-500 focus:outline-none"
                  />
                </div>
              </div>

              {editPlanPreview.length > 0 && (
                <div className="rounded-xl bg-slate-50 border border-slate-200 p-3 space-y-1 max-h-40 overflow-y-auto">
                  <p className="text-[11px] font-semibold text-slate-600">
                    Así quedarían las cuotas pendientes:
                  </p>
                  {editPlanPreview.map((inst) => (
                    <div
                      key={inst.number}
                      className="flex justify-between text-xs text-slate-700"
                    >
                      <span>
                        Cuota #{inst.number} · Vence el {inst.due_date}
                      </span>
                      <span className="font-semibold">{formatMoney(inst.amount_due)}</span>
                    </div>
                  ))}
                </div>
              )}

              <div className="flex gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setEditingPlan(null)}
                  className="flex-1 py-2.5 rounded-xl border border-slate-300 text-sm font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={savingPlan || editPlanPreview.length === 0}
                  className="flex-1 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-60 text-white text-sm font-semibold cursor-pointer"
                >
                  {savingPlan ? 'Guardando...' : 'Guardar cuotas'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal de historial de pagos */}
      {historyGroup && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div className="bg-white w-full sm:max-w-md rounded-t-2xl sm:rounded-2xl p-5 shadow-xl max-h-[85vh] flex flex-col">
            <div className="flex items-start justify-between gap-2">
              <div>
                <h3 className="text-base font-bold text-slate-900">
                  Historial de pagos — {historyGroup.customerName}
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Pagado: <strong className="text-emerald-700">{formatMoney(historyGroup.totalPaid)}</strong> ·
                  Saldo pendiente: <strong className="text-rose-700">{formatMoney(historyGroup.totalDebt)}</strong>
                </p>
              </div>
              <button
                type="button"
                onClick={() => setHistoryGroup(null)}
                aria-label="Cerrar historial"
                className="p-1 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="mt-4 overflow-y-auto space-y-2 flex-1">
              {historyGroup.payments.length === 0 ? (
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-5 text-center text-xs text-slate-500">
                  Todavía no hay pagos registrados para {historyGroup.items.length > 1 ? 'estas ventas' : 'esta venta'}.
                </div>
              ) : (
                historyGroup.payments.map(({ payment, saleDate, saleTotal }) => (
                  <div
                    key={payment.id}
                    className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 flex items-start justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="text-xs font-semibold text-slate-800">
                          {new Date(payment.paid_at).toLocaleString('es-AR', {
                            dateStyle: 'short',
                            timeStyle: 'short',
                          })}
                        </span>
                        <span className="text-[11px] font-medium bg-indigo-50 text-indigo-700 px-2 py-0.5 rounded-full">
                          {PAYMENT_METHOD_LABELS[payment.payment_method] ?? payment.payment_method}
                        </span>
                      </div>
                      <p className="text-[11px] text-slate-500 mt-1">
                        Venta del {saleDate} (total {formatMoney(saleTotal)})
                      </p>
                      {payment.notes && (
                        <p className="text-xs text-slate-600 mt-1">Nota: {payment.notes}</p>
                      )}
                    </div>
                    <span className="text-sm font-bold text-emerald-700 shrink-0">
                      + {formatMoney(payment.amount)}
                    </span>
                  </div>
                ))
              )}
            </div>

            <div className="mt-4 pt-2 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setHistoryGroup(null)}
                className="w-full py-2.5 rounded-xl border border-slate-300 text-sm font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                Cerrar
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal de cobro */}
      {payingGroup && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div className="bg-white w-full sm:max-w-md rounded-t-2xl sm:rounded-2xl p-5 shadow-xl">
            <h3 className="text-base font-bold text-slate-900">
              Registrar cobro — {payingGroup.customerName}
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Deuda total pendiente: {formatMoney(payingGroup.totalDebt)}
              {payingGroup.items.length > 1 ? ` (${payingGroup.items.length} ventas)` : ''}
            </p>

            <form onSubmit={handleConfirmPay} className="mt-4 space-y-3">
              {payingGroup.items.length > 1 && (
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Aplicar cobro a
                  </label>
                  <select
                    value={targetSaleId}
                    onChange={(e) => handleTargetSaleChange(e.target.value)}
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm bg-white focus:ring-2 focus:ring-indigo-500 focus:outline-none"
                  >
                    <option value="auto">
                      Todas las deudas (más antigua primero · {formatMoney(payingGroup.totalDebt)})
                    </option>
                    {payingGroup.items.map((item) => (
                      <option key={item.sale.id} value={item.sale.id}>
                        Vence {item.dueDate} — Saldo {formatMoney(item.saleBalance)}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Monto a cobrar ($)</label>
                <input
                  type="number"
                  step="1"
                  min="1"
                  max={maxPayableAmount}
                  required
                  value={payAmount}
                  onChange={(e) => setPayAmount(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:ring-2 focus:ring-indigo-500 focus:outline-none"
                />
                {payingGroup.items.length > 1 && targetSaleId === 'auto' && (
                  <div className="flex flex-wrap gap-1.5 mt-1.5">
                    <button
                      type="button"
                      onClick={() => setPayAmount(String(payingGroup.items[0].nextDueAmount))}
                      className="text-[11px] font-medium bg-slate-100 hover:bg-slate-200 text-slate-700 px-2 py-0.5 rounded-md cursor-pointer"
                    >
                      Próx. cuota ({formatMoney(payingGroup.items[0].nextDueAmount)})
                    </button>
                    <button
                      type="button"
                      onClick={() => setPayAmount(String(payingGroup.totalDebt))}
                      className="text-[11px] font-medium bg-indigo-50 hover:bg-indigo-100 text-indigo-700 px-2 py-0.5 rounded-md cursor-pointer"
                    >
                      Total ({formatMoney(payingGroup.totalDebt)})
                    </button>
                  </div>
                )}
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
                  onClick={() => setPayingGroup(null)}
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