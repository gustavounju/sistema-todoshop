'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Check, Plus, ShoppingCart, Trash2, UserPlus } from 'lucide-react';
import { AppShell } from '@/components/AppShell';
import { createClient } from '@/lib/supabase/client';
import {
  Channel,
  Combo,
  Customer,
  formatMoney,
  getComboAvailable,
  getProductAvailable,
  PaymentMethod,
  PaymentMode,
  Product,
} from '@/lib/types';

interface CartItem {
  item_type: 'product' | 'combo';
  id: string;
  name: string;
  quantity: number;
  max_available: number;
  presencial_price: number;
  online_price: number;
}

export default function VenderPage() {
  const router = useRouter();
  const [products, setProducts] = useState<Product[]>([]);
  const [combos, setCombos] = useState<Combo[]>([]);
  const [customers, setCustomers] = useState<Customer[]>([]);

  const [customerId, setCustomerId] = useState('');
  const [channel, setChannel] = useState<Channel>('presencial');
  const [cart, setCart] = useState<CartItem[]>([]);
  const [paymentMode, setPaymentMode] = useState<PaymentMode>('contado');
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('efectivo');
  const [initialPayment, setInitialPayment] = useState('');
  const [installmentCount, setInstallmentCount] = useState(2);
  const [firstDueDate, setFirstDueDate] = useState('');
  const [notes, setNotes] = useState('');

  useEffect(() => {
    const d = new Date();
    d.setDate(d.getDate() + 30);
    setFirstDueDate(d.toISOString().slice(0, 10));
  }, []);
  const [submitting, setSubmitting] = useState(false);

  // Cliente rápido inline
  const [showQuickCustomer, setShowQuickCustomer] = useState(false);
  const [qcName, setQcName] = useState('');
  const [qcPhone, setQcPhone] = useState('');

  const loadData = useCallback(async () => {
    const supabase = createClient();
    const [prodRes, comboRes, custRes] = await Promise.all([
      supabase.from('products').select('*').eq('active', true).order('name'),
      supabase.from('combos').select('*, combo_items(*, product:products(*))').eq('active', true).order('name'),
      supabase.from('customers').select('*').order('name'),
    ]);
    setProducts((prodRes.data as Product[]) ?? []);
    setCombos((comboRes.data as Combo[]) ?? []);
    const custs = (custRes.data as Customer[]) ?? [];
    setCustomers(custs);
    if (custs.length > 0 && !customerId) {
      setCustomerId(custs[0].id);
    }
  }, [customerId]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const productsById = useMemo(() => {
    const map = new Map<string, Product>();
    products.forEach((p) => map.set(p.id, p));
    return map;
  }, [products]);

  const total = useMemo(() => {
    return cart.reduce((acc, item) => {
      const price = channel === 'presencial' ? item.presencial_price : item.online_price;
      return acc + price * item.quantity;
    }, 0);
  }, [cart, channel]);

  function addToCart(type: 'product' | 'combo', id: string) {
    if (!id) return;
    const existing = cart.find((c) => c.item_type === type && c.id === id);
    if (existing) {
      if (existing.quantity >= existing.max_available) {
        alert(`Stock disponible máximo: ${existing.max_available}`);
        return;
      }
      setCart(
        cart.map((c) => (c.item_type === type && c.id === id ? { ...c, quantity: c.quantity + 1 } : c))
      );
      return;
    }

    if (type === 'product') {
      const p = productsById.get(id);
      if (!p) return;
      const avail = getProductAvailable(p);
      if (avail <= 0) return;
      setCart([
        ...cart,
        {
          item_type: 'product',
          id: p.id,
          name: p.name,
          quantity: 1,
          max_available: avail,
          presencial_price: Number(p.presencial_price),
          online_price: Number(p.online_price),
        },
      ]);
    } else {
      const cb = combos.find((x) => x.id === id);
      if (!cb) return;
      const avail = getComboAvailable(cb, productsById);
      if (avail <= 0) return;
      setCart([
        ...cart,
        {
          item_type: 'combo',
          id: cb.id,
          name: `[Combo] ${cb.name}`,
          quantity: 1,
          max_available: avail,
          presencial_price: Number(cb.presencial_price),
          online_price: Number(cb.online_price),
        },
      ]);
    }
  }

  async function handleQuickCustomer(e: React.FormEvent) {
    e.preventDefault();
    if (!qcName.trim()) return;
    const supabase = createClient();
    const { data, error } = await supabase
      .from('customers')
      .insert({ name: qcName.trim(), phone: qcPhone.trim() || null })
      .select()
      .single();
    if (error || !data) {
      alert(error?.message ?? 'Error al crear cliente');
      return;
    }
    const created = data as Customer;
    setCustomers((prev) => [...prev, created].sort((a, b) => a.name.localeCompare(b.name)));
    setCustomerId(created.id);
    setQcName('');
    setQcPhone('');
    setShowQuickCustomer(false);
  }

  function buildInstallments(): { due_date: string; amount_due: number }[] {
    if (paymentMode === 'contado') return [];

    const initial = paymentMode === 'inicial_y_cuotas' ? Number(initialPayment) || 0 : 0;
    const balance = Math.max(0, total - initial);
    if (balance <= 0) return [];

    const count = paymentMode === 'fiado_sin_inicial' ? Math.max(1, installmentCount) : Math.max(1, installmentCount);
    const baseAmount = Math.floor((balance / count) * 100) / 100;
    const result: { due_date: string; amount_due: number }[] = [];

    for (let i = 0; i < count; i++) {
      const d = new Date(`${firstDueDate}T12:00:00`);
      d.setMonth(d.getMonth() + i);
      const amount =
        i === count - 1
          ? Math.round((balance - baseAmount * (count - 1)) * 100) / 100
          : baseAmount;
      result.push({
        due_date: d.toISOString().slice(0, 10),
        amount_due: amount,
      });
    }
    return result;
  }

  async function handleSubmitSale(e: React.FormEvent) {
    e.preventDefault();
    if (!customerId) {
      alert('Seleccioná a quién se le vende.');
      return;
    }
    if (cart.length === 0) {
      alert('Agregá al menos un producto o combo.');
      return;
    }

    const initVal = paymentMode === 'inicial_y_cuotas' ? Number(initialPayment) || 0 : 0;
    if (paymentMode === 'inicial_y_cuotas' && (initVal <= 0 || initVal >= total)) {
      alert('La entrega inicial debe ser mayor a $0 y menor al total de la venta.');
      return;
    }

    setSubmitting(true);
    const supabase = createClient();
    const { error } = await supabase.rpc('create_sale', {
      p_customer_id: customerId,
      p_channel: channel,
      p_payment_mode: paymentMode,
      p_initial_payment: initVal,
      p_payment_method: paymentMethod,
      p_installments: buildInstallments(),
      p_notes: notes.trim() || null,
      p_items: cart.map((item) => ({
        item_type: item.item_type,
        product_id: item.item_type === 'product' ? item.id : null,
        combo_id: item.item_type === 'combo' ? item.id : null,
        quantity: item.quantity,
        unit_price: channel === 'presencial' ? item.presencial_price : item.online_price,
      })),
    });

    setSubmitting(false);
    if (error) {
      alert(error.message);
      return;
    }

    router.push('/');
    router.refresh();
  }

  return (
    <AppShell title="Nueva Venta">
      <form onSubmit={handleSubmitSale} className="space-y-4">
        {/* Canal: Presencial vs Online */}
        <div className="bg-white rounded-xl border border-slate-200 p-3.5 shadow-xs space-y-3">
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => setChannel('presencial')}
              className={`py-2.5 px-3 rounded-xl text-sm font-semibold border transition cursor-pointer ${
                channel === 'presencial'
                  ? 'bg-indigo-600 text-white border-indigo-600'
                  : 'bg-slate-50 text-slate-700 border-slate-300'
              }`}
            >
              Presencial (Sin imp.)
            </button>
            <button
              type="button"
              onClick={() => setChannel('online')}
              className={`py-2.5 px-3 rounded-xl text-sm font-semibold border transition cursor-pointer ${
                channel === 'online'
                  ? 'bg-indigo-600 text-white border-indigo-600'
                  : 'bg-slate-50 text-slate-700 border-slate-300'
              }`}
            >
              Online / Web (Precio web)
            </button>
          </div>

          {/* Cliente */}
          <div>
            <div className="flex items-center justify-between mb-1">
              <label className="text-xs font-medium text-slate-700">Cliente *</label>
              <button
                type="button"
                onClick={() => setShowQuickCustomer(!showQuickCustomer)}
                className="text-xs font-semibold text-indigo-600 flex items-center gap-1 cursor-pointer"
              >
                <UserPlus className="w-3.5 h-3.5" />
                Cliente rápido
              </button>
            </div>
            <select
              required
              value={customerId}
              onChange={(e) => setCustomerId(e.target.value)}
              className="w-full rounded-xl border border-slate-300 px-3 py-2.5 text-sm bg-white"
            >
              <option value="">Elegir cliente...</option>
              {customers.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name} {c.phone ? `(${c.phone})` : ''}
                </option>
              ))}
            </select>
          </div>

          {showQuickCustomer && (
            <div className="bg-indigo-50/70 border border-indigo-200 rounded-xl p-3 space-y-2">
              <p className="text-xs font-semibold text-indigo-900">Agregar cliente nuevo</p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <input
                  type="text"
                  placeholder="Nombre *"
                  value={qcName}
                  onChange={(e) => setQcName(e.target.value)}
                  className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                />
                <input
                  type="tel"
                  placeholder="Teléfono / WhatsApp"
                  value={qcPhone}
                  onChange={(e) => setQcPhone(e.target.value)}
                  className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                />
              </div>
              <button
                type="button"
                onClick={handleQuickCustomer}
                className="inline-flex items-center gap-1 bg-indigo-600 text-white text-xs font-semibold px-3 py-1.5 rounded-lg cursor-pointer"
              >
                <Check className="w-3.5 h-3.5" /> Guardar cliente
              </button>
            </div>
          )}
        </div>

        {/* Agregar productos / combos */}
        <div className="bg-white rounded-xl border border-slate-200 p-3.5 shadow-xs space-y-3">
          <div className="flex items-center gap-2">
            <ShoppingCart className="w-4 h-4 text-indigo-600" />
            <h2 className="text-sm font-semibold text-slate-900">Productos y Combos</h2>
          </div>

          <select
            value=""
            onChange={(e) => {
              const [t, id] = e.target.value.split(':');
              if (t === 'product' || t === 'combo') addToCart(t, id);
            }}
            className="w-full rounded-xl border border-slate-300 px-3 py-2.5 text-sm bg-white"
          >
            <option value="">+ Agregar juguete o combo al carrito...</option>
            {products
              .filter((p) => getProductAvailable(p) > 0)
              .map((p) => {
                const price = channel === 'presencial' ? p.presencial_price : p.online_price;
                return (
                  <option key={p.id} value={`product:${p.id}`}>
                    {p.name} — {formatMoney(price)} (Disp: {getProductAvailable(p)})
                  </option>
                );
              })}
            {combos
              .filter((c) => getComboAvailable(c, productsById) > 0)
              .map((c) => {
                const price = channel === 'presencial' ? c.presencial_price : c.online_price;
                return (
                  <option key={c.id} value={`combo:${c.id}`}>
                    [Combo] {c.name} — {formatMoney(price)} (Disp: {getComboAvailable(c, productsById)})
                  </option>
                );
              })}
          </select>

          {cart.length === 0 ? (
            <p className="text-xs text-slate-400 text-center py-2">El carrito está vacío.</p>
          ) : (
            <div className="space-y-2">
              {cart.map((item, idx) => {
                const unitPrice = channel === 'presencial' ? item.presencial_price : item.online_price;
                return (
                  <div
                    key={`${item.item_type}-${item.id}`}
                    className="flex items-center justify-between gap-2 bg-slate-50 rounded-xl p-2.5 border border-slate-200"
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-slate-900 truncate">{item.name}</p>
                      <p className="text-xs text-slate-500">
                        {formatMoney(unitPrice)} c/u · Subtotal: {formatMoney(unitPrice * item.quantity)}
                      </p>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <input
                        type="number"
                        min="1"
                        max={item.max_available}
                        value={item.quantity}
                        onChange={(e) => {
                          const q = Math.min(item.max_available, Math.max(1, Number(e.target.value) || 1));
                          setCart(cart.map((c, i) => (i === idx ? { ...c, quantity: q } : c)));
                        }}
                        className="w-14 rounded-lg border border-slate-300 bg-white px-2 py-1 text-sm text-center"
                      />
                      <button
                        type="button"
                        onClick={() => setCart(cart.filter((_, i) => i !== idx))}
                        className="text-rose-500 p-1 cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                );
              })}

              <div className="flex items-center justify-between pt-2 border-t border-slate-200">
                <span className="text-sm font-semibold text-slate-700">Total Venta</span>
                <span className="text-xl font-bold text-indigo-700">{formatMoney(total)}</span>
              </div>
            </div>
          )}
        </div>

        {/* Forma de pago */}
        <div className="bg-white rounded-xl border border-slate-200 p-3.5 shadow-xs space-y-3">
          <h2 className="text-sm font-semibold text-slate-900">Modalidad de pago</h2>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            <button
              type="button"
              onClick={() => setPaymentMode('contado')}
              className={`py-2 px-3 rounded-xl text-xs font-semibold border cursor-pointer ${
                paymentMode === 'contado'
                  ? 'bg-emerald-600 text-white border-emerald-600'
                  : 'bg-slate-50 text-slate-700 border-slate-300'
              }`}
            >
              Contado (100%)
            </button>
            <button
              type="button"
              onClick={() => setPaymentMode('inicial_y_cuotas')}
              className={`py-2 px-3 rounded-xl text-xs font-semibold border cursor-pointer ${
                paymentMode === 'inicial_y_cuotas'
                  ? 'bg-amber-500 text-white border-amber-500'
                  : 'bg-slate-50 text-slate-700 border-slate-300'
              }`}
            >
              Entrega inicial + Cuotas
            </button>
            <button
              type="button"
              onClick={() => setPaymentMode('fiado_sin_inicial')}
              className={`py-2 px-3 rounded-xl text-xs font-semibold border cursor-pointer ${
                paymentMode === 'fiado_sin_inicial'
                  ? 'bg-rose-600 text-white border-rose-600'
                  : 'bg-slate-50 text-slate-700 border-slate-300'
              }`}
            >
              Sin pago inicial (Fiado)
            </button>
          </div>

          {paymentMode !== 'fiado_sin_inicial' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {paymentMode === 'inicial_y_cuotas' && (
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Entrega inicial ($) *</label>
                  <input
                    type="number"
                    min="1"
                    required
                    value={initialPayment}
                    onChange={(e) => setInitialPayment(e.target.value)}
                    placeholder="Ej. 5000"
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
              )}
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Medio de pago</label>
                <select
                  value={paymentMethod}
                  onChange={(e) => setPaymentMethod(e.target.value as PaymentMethod)}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm bg-white"
                >
                  <option value="efectivo">Efectivo</option>
                  <option value="transferencia">Transferencia</option>
                  <option value="mercado_pago">Mercado Pago</option>
                  <option value="tarjeta">Tarjeta</option>
                </select>
              </div>
            </div>
          )}

          {paymentMode !== 'contado' && (
            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Cantidad de cuotas</label>
                <input
                  type="number"
                  min="1"
                  max="24"
                  value={installmentCount}
                  onChange={(e) => setInstallmentCount(Math.max(1, Number(e.target.value) || 1))}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">1er vencimiento / cobro</label>
                <input
                  type="date"
                  required
                  value={firstDueDate}
                  onChange={(e) => setFirstDueDate(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
            </div>
          )}

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Notas (opcional)</label>
            <input
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Ej. Paga los 10 de cada mes"
              className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
        </div>

        <button
          type="submit"
          disabled={submitting || cart.length === 0}
          className="w-full flex items-center justify-center gap-2 bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white font-bold py-3.5 rounded-xl text-base shadow-sm cursor-pointer"
        >
          <Plus className="w-5 h-5" />
          {submitting ? 'Registrando venta...' : `Confirmar Venta (${formatMoney(total)})`}
        </button>
      </form>
    </AppShell>
  );
}
