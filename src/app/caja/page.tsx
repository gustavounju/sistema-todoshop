'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { Banknote, Receipt, TrendingUp, Wallet } from 'lucide-react';
import { AppShell } from '@/components/AppShell';
import { createClient } from '@/lib/supabase/client';
import { formatMoney, PaymentMethod } from '@/lib/types';

type Period = 'hoy' | '7dias' | 'mes' | 'todo';

interface PaymentRow {
  id: string;
  sale_id: string;
  amount: number;
  payment_method: PaymentMethod;
  paid_at: string;
  notes: string | null;
  sale?: {
    channel: 'presencial' | 'online';
    customer?: { name: string } | null;
  } | null;
}

interface SaleItemCostRow {
  id: string;
  item_type: 'product' | 'combo';
  quantity: number;
  unit_price: number;
  subtotal: number;
  product?: { name: string; cost_price: number; freight_cost: number } | null;
  combo?: {
    name: string;
    combo_items?: {
      quantity: number;
      product?: { cost_price: number; freight_cost: number } | null;
    }[];
  } | null;
}

interface SaleFinanceRow {
  id: string;
  channel: 'presencial' | 'online';
  total_amount: number;
  paid_amount: number;
  status: string;
  sale_date: string;
  customer?: { name: string } | null;
  sale_items?: SaleItemCostRow[];
}

interface DateRanges {
  todayStr: string;
  weekAgoStr: string;
  monthStartStr: string;
}

const METHOD_LABELS: Record<PaymentMethod, string> = {
  efectivo: 'Efectivo',
  transferencia: 'Transferencia',
  mercado_pago: 'Mercado Pago',
  tarjeta: 'Tarjeta',
};

function calcSaleItemCost(item: SaleItemCostRow): number {
  if (item.item_type === 'product' && item.product) {
    const unitCost = Number(item.product.cost_price || 0) + Number(item.product.freight_cost || 0);
    return unitCost * item.quantity;
  }
  if (item.item_type === 'combo' && item.combo) {
    const comboUnitCost = (item.combo.combo_items ?? []).reduce((acc, ci) => {
      const compCost = Number(ci.product?.cost_price || 0) + Number(ci.product?.freight_cost || 0);
      return acc + compCost * ci.quantity;
    }, 0);
    return comboUnitCost * item.quantity;
  }
  return 0;
}

function buildDateRanges(): DateRanges {
  const now = new Date();
  const todayStr = now.toISOString().slice(0, 10);
  const w = new Date(now);
  w.setDate(w.getDate() - 7);
  const weekAgoStr = w.toISOString().slice(0, 10);
  const monthStartStr = `${now.toISOString().slice(0, 7)}-01`;
  return { todayStr, weekAgoStr, monthStartStr };
}

export default function CajaPage() {
  const [period, setPeriod] = useState<Period>('mes');
  const [payments, setPayments] = useState<PaymentRow[]>([]);
  const [sales, setSales] = useState<SaleFinanceRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [viewTab, setViewTab] = useState<'ganancias' | 'cobros'>('ganancias');
  const [dateRanges, setDateRanges] = useState<DateRanges>({
    todayStr: '',
    weekAgoStr: '',
    monthStartStr: '',
  });

  useEffect(() => {
    let active = true;
    const supabase = createClient();

    Promise.all([
      supabase
        .from('payments')
        .select('*, sale:sales(channel, customer:customers(name))')
        .order('paid_at', { ascending: false }),
      supabase
        .from('sales')
        .select(
          '*, customer:customers(name), sale_items(*, product:products(name, cost_price, freight_cost), combo:combos(name, combo_items(quantity, product:products(cost_price, freight_cost))))'
        )
        .neq('status', 'anulada')
        .order('sale_date', { ascending: false }),
    ]).then(([payRes, saleRes]) => {
      if (!active) return;
      setPayments((payRes.data as PaymentRow[]) ?? []);
      setSales((saleRes.data as SaleFinanceRow[]) ?? []);
      setDateRanges(buildDateRanges());
      setLoading(false);
    });

    return () => {
      active = false;
    };
  }, []);

  const { todayStr, weekAgoStr, monthStartStr } = dateRanges;

  const inPeriod = useCallback(
    (isoDate: string) => {
      if (period === 'todo' || !todayStr) return true;
      const d = isoDate.slice(0, 10);
      if (period === 'hoy') return d === todayStr;
      if (period === '7dias') return d >= weekAgoStr;
      if (period === 'mes') return d >= monthStartStr;
      return true;
    },
    [period, todayStr, weekAgoStr, monthStartStr]
  );

  const filteredPayments = useMemo(
    () => payments.filter((p) => inPeriod(p.paid_at)),
    [payments, inPeriod]
  );

  const filteredSales = useMemo(
    () => sales.filter((s) => inPeriod(s.sale_date)),
    [sales, inPeriod]
  );

  const totalCollected = useMemo(
    () => filteredPayments.reduce((acc, p) => acc + Number(p.amount || 0), 0),
    [filteredPayments]
  );

  const byMethod = useMemo(() => {
    const map: Record<PaymentMethod, number> = {
      efectivo: 0,
      transferencia: 0,
      mercado_pago: 0,
      tarjeta: 0,
    };
    for (const p of filteredPayments) {
      map[p.payment_method] = (map[p.payment_method] || 0) + Number(p.amount || 0);
    }
    return map;
  }, [filteredPayments]);

  const salesWithProfit = useMemo(() => {
    return filteredSales.map((s) => {
      const cost = (s.sale_items ?? []).reduce((acc, it) => acc + calcSaleItemCost(it), 0);
      const total = Number(s.total_amount || 0);
      const profit = total - cost;
      return { ...s, cost, profit };
    });
  }, [filteredSales]);

  const { totalSold, totalCost, totalProfit, marginPct } = useMemo(() => {
    const sold = salesWithProfit.reduce((acc, s) => acc + Number(s.total_amount || 0), 0);
    const cost = salesWithProfit.reduce((acc, s) => acc + s.cost, 0);
    const profit = sold - cost;
    const margin = sold > 0 ? Math.round((profit / sold) * 100) : 0;
    return { totalSold: sold, totalCost: cost, totalProfit: profit, marginPct: margin };
  }, [salesWithProfit]);

  return (
    <AppShell title="Caja y Ganancias">
      <div className="space-y-4">
        {/* Filtro de período */}
        <div className="grid grid-cols-4 bg-slate-200/70 p-1 rounded-xl gap-1">
          {(
            [
              ['hoy', 'Hoy'],
              ['7dias', '7 días'],
              ['mes', 'Este mes'],
              ['todo', 'Todo'],
            ] as [Period, string][]
          ).map(([key, label]) => (
            <button
              key={key}
              onClick={() => setPeriod(key)}
              className={`py-2 rounded-lg text-xs font-semibold transition cursor-pointer ${period === key ? 'bg-white text-indigo-700 shadow-xs' : 'text-slate-600'
                }`}
            >
              {label}
            </button>
          ))}
        </div>

        {/* Tarjetas resumen */}
        <div className="grid grid-cols-2 gap-2.5">
          <div className="bg-emerald-50 rounded-xl p-3.5 border border-emerald-200 shadow-xs">
            <p className="text-xs text-emerald-700 font-medium flex items-center gap-1">
              <Wallet className="w-3.5 h-3.5" /> Ya cobrado
            </p>
            <p className="text-xl font-bold text-emerald-800 mt-0.5">{formatMoney(totalCollected)}</p>
            <p className="text-[11px] text-emerald-700/80">{filteredPayments.length} pago(s) recibido(s)</p>
          </div>

          <div className="bg-indigo-50 rounded-xl p-3.5 border border-indigo-200 shadow-xs">
            <p className="text-xs text-indigo-700 font-medium flex items-center gap-1">
              <TrendingUp className="w-3.5 h-3.5" /> Ganancia neta
            </p>
            <p className="text-xl font-bold text-indigo-800 mt-0.5">{formatMoney(totalProfit)}</p>
            <p className="text-[11px] text-indigo-700/80">Margen: {marginPct}% sobre vendido</p>
          </div>

          <div className="bg-white rounded-xl p-3 border border-slate-200 shadow-xs">
            <p className="text-xs text-slate-500">Total vendido</p>
            <p className="text-base font-bold text-slate-900">{formatMoney(totalSold)}</p>
          </div>

          <div className="bg-white rounded-xl p-3 border border-slate-200 shadow-xs">
            <p className="text-xs text-slate-500">Costo real (c/ flete)</p>
            <p className="text-base font-bold text-slate-900">{formatMoney(totalCost)}</p>
          </div>
        </div>

        {/* Desglose por medio de pago */}
        <div className="bg-white rounded-xl border border-slate-200 p-3.5 shadow-xs">
          <h2 className="text-xs font-semibold text-slate-700 mb-2 flex items-center gap-1.5">
            <Banknote className="w-4 h-4 text-emerald-600" />
            Cobrado por medio de pago
          </h2>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
            {(Object.keys(METHOD_LABELS) as PaymentMethod[]).map((m) => (
              <div key={m} className="bg-slate-50 rounded-lg p-2 border border-slate-200">
                <p className="text-slate-500">{METHOD_LABELS[m]}</p>
                <p className="font-bold text-slate-900 mt-0.5">{formatMoney(byMethod[m])}</p>
              </div>
            ))}
          </div>
        </div>

        {/* Sub-tabs detalle */}
        <div className="grid grid-cols-2 bg-slate-200/70 p-1 rounded-xl gap-1">
          <button
            onClick={() => setViewTab('ganancias')}
            className={`py-2 rounded-lg text-xs font-semibold transition cursor-pointer ${viewTab === 'ganancias' ? 'bg-white text-indigo-700 shadow-xs' : 'text-slate-600'
              }`}
          >
            Ganancia por Venta ({salesWithProfit.length})
          </button>
          <button
            onClick={() => setViewTab('cobros')}
            className={`py-2 rounded-lg text-xs font-semibold transition cursor-pointer ${viewTab === 'cobros' ? 'bg-white text-indigo-700 shadow-xs' : 'text-slate-600'
              }`}
          >
            Cobros Recibidos ({filteredPayments.length})
          </button>
        </div>

        {loading ? (
          <p className="text-sm text-slate-500 text-center py-6">Cargando resumen...</p>
        ) : viewTab === 'ganancias' ? (
          salesWithProfit.length === 0 ? (
            <div className="bg-white rounded-2xl border border-slate-200 p-6 text-center text-sm text-slate-500">
              No hay ventas en este período.
            </div>
          ) : (
            <div className="space-y-2">
              {salesWithProfit.map((s) => (
                <div key={s.id} className="bg-white rounded-xl border border-slate-200 p-3 shadow-xs text-xs">
                  <div className="flex items-start justify-between">
                    <div>
                      <p className="font-semibold text-slate-900 text-sm">{s.customer?.name ?? 'Cliente'}</p>
                      <p className="text-slate-500">
                        {s.sale_date.slice(0, 10)} · {s.channel === 'presencial' ? 'Presencial' : 'Online'}
                      </p>
                    </div>
                    <span
                      className={`font-bold px-2 py-0.5 rounded-full ${s.profit >= 0 ? 'bg-indigo-50 text-indigo-700' : 'bg-rose-50 text-rose-700'
                        }`}
                    >
                      Ganancia: {formatMoney(s.profit)}
                    </span>
                  </div>
                  <div className="mt-2 pt-2 border-t border-slate-100 flex justify-between text-slate-600">
                    <span>Vendido: {formatMoney(s.total_amount)}</span>
                    <span>Costo: {formatMoney(s.cost)}</span>
                    <span className="text-emerald-700 font-medium">Cobrado: {formatMoney(s.paid_amount)}</span>
                  </div>
                </div>
              ))}
            </div>
          )
        ) : filteredPayments.length === 0 ? (
          <div className="bg-white rounded-2xl border border-slate-200 p-6 text-center text-sm text-slate-500">
            No hay cobros registrados en este período.
          </div>
        ) : (
          <div className="space-y-2">
            {filteredPayments.map((p) => (
              <div
                key={p.id}
                className="bg-white rounded-xl border border-slate-200 p-3 shadow-xs flex items-center justify-between text-xs"
              >
                <div className="flex items-center gap-2.5">
                  <div className="w-8 h-8 rounded-lg bg-emerald-50 text-emerald-600 flex items-center justify-center shrink-0">
                    <Receipt className="w-4 h-4" />
                  </div>
                  <div>
                    <p className="font-semibold text-slate-900 text-sm">
                      {p.sale?.customer?.name ?? 'Cliente'}
                    </p>
                    <p className="text-slate-500">
                      {p.paid_at.slice(0, 10)} · {METHOD_LABELS[p.payment_method]}
                      {p.notes ? ` · ${p.notes}` : ''}
                    </p>
                  </div>
                </div>
                <span className="text-sm font-bold text-emerald-700">{formatMoney(p.amount)}</span>
              </div>
            ))}
          </div>
        )}
      </div>
    </AppShell>
  );
}