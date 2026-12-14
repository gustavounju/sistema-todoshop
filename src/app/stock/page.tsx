'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  BookmarkCheck,
  Boxes,
  Layers,
  PackagePlus,
  Plus,
  Search,
  ShoppingBag,
  Trash2,
  XCircle,
} from 'lucide-react';
import { AppShell } from '@/components/AppShell';
import { createClient } from '@/lib/supabase/client';
import {
  Channel,
  Combo,
  Customer,
  formatMoney,
  getComboAvailable,
  getProductAvailable,
  getProductRealCost,
  PaymentMethod,
  PaymentMode,
  Product,
  Reservation,
} from '@/lib/types';

type Tab = 'productos' | 'combos' | 'reservas';

export default function StockPage() {
  const [tab, setTab] = useState<Tab>(() => {
    if (typeof window !== 'undefined') {
      const t = new URLSearchParams(window.location.search).get('tab');
      if (t === 'reservas' || t === 'combos' || t === 'productos') {
        return t;
      }
    }
    return 'productos';
  });
  const [products, setProducts] = useState<Product[]>([]);
  const [combos, setCombos] = useState<Combo[]>([]);
  const [reservations, setReservations] = useState<Reservation[]>([]);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);

  // Modal Nuevo/Editar Producto
  const [showProdModal, setShowProdModal] = useState(false);
  const [editingProd, setEditingProd] = useState<Product | null>(null);
  const [pName, setPName] = useState('');
  const [pSku, setPSku] = useState('');
  const [pCost, setPCost] = useState('0');
  const [pFreight, setPFreight] = useState('0');
  const [pPresencial, setPPresencial] = useState('');
  const [pOnline, setPOnline] = useState('');
  const [pStock, setPStock] = useState('0');
  const [pMinAlert, setPMinAlert] = useState('2');
  const [savingProd, setSavingProd] = useState(false);

  // Modal Nuevo/Editar Combo
  const [showComboModal, setShowComboModal] = useState(false);
  const [editingCombo, setEditingCombo] = useState<Combo | null>(null);
  const [cName, setCName] = useState('');
  const [cPresencial, setCPresencial] = useState('');
  const [cOnline, setCOnline] = useState('');
  const [cItems, setCItems] = useState<{ product_id: string; quantity: number }[]>([]);
  const [savingCombo, setSavingCombo] = useState(false);

  // Modal Nueva Reserva
  const [showResModal, setShowResModal] = useState(false);
  const [rCustomerId, setRCustomerId] = useState('');
  const [rChannel, setRChannel] = useState<Channel>('presencial');
  const [rExpires, setRExpires] = useState('');
  const [rNotes, setRNotes] = useState('');
  const [rItems, setRItems] = useState<
    { item_type: 'product' | 'combo'; id: string; name: string; quantity: number; unit_price: number }[]
  >([]);
  const [savingRes, setSavingRes] = useState(false);

  // Modal Convertir Reserva a Venta
  const [convertingRes, setConvertingRes] = useState<Reservation | null>(null);
  const [convPayMode, setConvPayMode] = useState<PaymentMode>('contado');
  const [convMethod, setConvMethod] = useState<PaymentMethod>('efectivo');
  const [convInitial, setConvInitial] = useState('');
  const [convDueDate, setConvDueDate] = useState('');
  const [savingConv, setSavingConv] = useState(false);

  const loadData = useCallback(async () => {
    const supabase = createClient();
    const [prodRes, comboRes, resRes, custRes] = await Promise.all([
      supabase.from('products').select('*').eq('active', true).order('name'),
      supabase.from('combos').select('*, combo_items(*, product:products(*))').eq('active', true).order('name'),
      supabase
        .from('reservations')
        .select('*, customer:customers(*), reservation_items(*, product:products(name), combo:combos(name))')
        .eq('status', 'activa')
        .order('created_at', { ascending: false }),
      supabase.from('customers').select('*').order('name'),
    ]);

    setProducts((prodRes.data as Product[]) ?? []);
    setCombos((comboRes.data as Combo[]) ?? []);
    setReservations((resRes.data as Reservation[]) ?? []);
    setCustomers((custRes.data as Customer[]) ?? []);
    setLoading(false);
  }, []);

  useEffect(() => {
    let active = true;
    const supabase = createClient();

    Promise.all([
      supabase.from('products').select('*').eq('active', true).order('name'),
      supabase.from('combos').select('*, combo_items(*, product:products(*))').eq('active', true).order('name'),
      supabase
        .from('reservations')
        .select('*, customer:customers(*), reservation_items(*, product:products(name), combo:combos(name))')
        .eq('status', 'activa')
        .order('created_at', { ascending: false }),
      supabase.from('customers').select('*').order('name'),
    ]).then(([prodRes, comboRes, resRes, custRes]) => {
      if (!active) return;
      setProducts((prodRes.data as Product[]) ?? []);
      setCombos((comboRes.data as Combo[]) ?? []);
      setReservations((resRes.data as Reservation[]) ?? []);
      setCustomers((custRes.data as Customer[]) ?? []);
      const due = new Date();
      due.setDate(due.getDate() + 30);
      setConvDueDate(due.toISOString().slice(0, 10));
      setLoading(false);
    });

    return () => {
      active = false;
    };
  }, []);

  const productsById = useMemo(() => {
    const map = new Map<string, Product>();
    products.forEach((p) => map.set(p.id, p));
    return map;
  }, [products]);

  const filteredProducts = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return products;
    return products.filter(
      (p) => p.name.toLowerCase().includes(q) || (p.sku ?? '').toLowerCase().includes(q)
    );
  }, [products, search]);

  function openNewProduct() {
    setEditingProd(null);
    setPName('');
    setPSku('');
    setPCost('0');
    setPFreight('0');
    setPPresencial('');
    setPOnline('');
    setPStock('0');
    setPMinAlert('2');
    setShowProdModal(true);
  }

  function openEditProduct(p: Product) {
    setEditingProd(p);
    setPName(p.name);
    setPSku(p.sku ?? '');
    setPCost(String(p.cost_price));
    setPFreight(String(p.freight_cost ?? 0));
    setPPresencial(String(p.presencial_price));
    setPOnline(String(p.online_price));
    setPStock(String(p.stock_physical));
    setPMinAlert(String(p.min_stock_alert));
    setShowProdModal(true);
  }

  async function handleSaveProduct(e: React.FormEvent) {
    e.preventDefault();
    setSavingProd(true);
    const supabase = createClient();

    const payload = {
      name: pName.trim(),
      sku: pSku.trim() || null,
      cost_price: Number(pCost) || 0,
      freight_cost: Number(pFreight) || 0,
      presencial_price: Number(pPresencial) || 0,
      online_price: Number(pOnline) || 0,
      stock_physical: Math.max(0, parseInt(pStock, 10) || 0),
      min_stock_alert: Math.max(0, parseInt(pMinAlert, 10) || 0),
    };

    const { error } = editingProd
      ? await supabase.from('products').update(payload).eq('id', editingProd.id)
      : await supabase.from('products').insert(payload);

    setSavingProd(false);
    if (error) {
      alert(error.message);
      return;
    }
    setShowProdModal(false);
    await loadData();
  }

  async function adjustPhysicalStock(p: Product, delta: number) {
    const next = p.stock_physical + delta;
    if (next < p.stock_reserved) {
      alert(`No podés bajar el stock físico por debajo del reservado (${p.stock_reserved}).`);
      return;
    }
    const supabase = createClient();
    const { error } = await supabase.from('products').update({ stock_physical: next }).eq('id', p.id);
    if (error) {
      alert(error.message);
      return;
    }
    await loadData();
  }

  // Combos
  function openNewCombo() {
    setEditingCombo(null);
    setCName('');
    setCPresencial('');
    setCOnline('');
    setCItems(products.length > 0 ? [{ product_id: products[0].id, quantity: 1 }] : []);
    setShowComboModal(true);
  }

  function openEditCombo(c: Combo) {
    setEditingCombo(c);
    setCName(c.name);
    setCPresencial(String(c.presencial_price));
    setCOnline(String(c.online_price));
    setCItems(
      (c.combo_items ?? []).map((ci) => ({
        product_id: ci.product_id,
        quantity: ci.quantity,
      }))
    );
    setShowComboModal(true);
  }

  async function handleSaveCombo(e: React.FormEvent) {
    e.preventDefault();
    if (cItems.length < 1) {
      alert('Agregá al menos un producto al combo.');
      return;
    }
    setSavingCombo(true);
    const supabase = createClient();

    let comboId = editingCombo?.id;

    if (editingCombo) {
      const { error } = await supabase
        .from('combos')
        .update({
          name: cName.trim(),
          presencial_price: Number(cPresencial) || 0,
          online_price: Number(cOnline) || 0,
        })
        .eq('id', editingCombo.id);

      if (error) {
        setSavingCombo(false);
        alert(error.message);
        return;
      }

      const { error: delError } = await supabase
        .from('combo_items')
        .delete()
        .eq('combo_id', editingCombo.id);

      if (delError) {
        setSavingCombo(false);
        alert(delError.message);
        return;
      }
    } else {
      const { data: combo, error } = await supabase
        .from('combos')
        .insert({
          name: cName.trim(),
          presencial_price: Number(cPresencial) || 0,
          online_price: Number(cOnline) || 0,
        })
        .select()
        .single();

      if (error || !combo) {
        setSavingCombo(false);
        alert(error?.message ?? 'Error al crear combo');
        return;
      }
      comboId = combo.id;
    }

    const { error: itemsError } = await supabase.from('combo_items').insert(
      cItems.map((ci) => ({
        combo_id: comboId!,
        product_id: ci.product_id,
        quantity: ci.quantity,
      }))
    );

    setSavingCombo(false);
    if (itemsError) {
      alert(itemsError.message);
      return;
    }
    setShowComboModal(false);
    await loadData();
  }

  async function handleDeleteCombo(c: Combo) {
    if (!confirm(`¿Borrar el combo "${c.name}"?`)) return;
    const supabase = createClient();
    const { error } = await supabase.from('combos').delete().eq('id', c.id);

    if (error) {
      const { error: softErr } = await supabase
        .from('combos')
        .update({ active: false })
        .eq('id', c.id);

      if (softErr) {
        alert(softErr.message);
        return;
      }
    }
    await loadData();
  }

  // Reservas
  function openNewReservation() {
    setRCustomerId(customers[0]?.id ?? '');
    setRChannel('presencial');
    setRExpires('');
    setRNotes('');
    setRItems([]);
    setShowResModal(true);
  }

  function addItemToReservation(type: 'product' | 'combo', id: string) {
    if (!id) return;
    const existing = rItems.find((i) => i.item_type === type && i.id === id);
    if (existing) {
      setRItems(
        rItems.map((i) =>
          i.item_type === type && i.id === id ? { ...i, quantity: i.quantity + 1 } : i
        )
      );
      return;
    }
    if (type === 'product') {
      const p = productsById.get(id);
      if (!p) return;
      setRItems([
        ...rItems,
        {
          item_type: 'product',
          id: p.id,
          name: p.name,
          quantity: 1,
          unit_price: rChannel === 'presencial' ? p.presencial_price : p.online_price,
        },
      ]);
    } else {
      const c = combos.find((cb) => cb.id === id);
      if (!c) return;
      setRItems([
        ...rItems,
        {
          item_type: 'combo',
          id: c.id,
          name: c.name,
          quantity: 1,
          unit_price: rChannel === 'presencial' ? c.presencial_price : c.online_price,
        },
      ]);
    }
  }

  async function handleSaveReservation(e: React.FormEvent) {
    e.preventDefault();
    if (!rCustomerId || rItems.length === 0) {
      alert('Elegí un cliente y al menos un producto o combo.');
      return;
    }
    setSavingRes(true);
    const supabase = createClient();
    const { error } = await supabase.rpc('create_reservation', {
      p_customer_id: rCustomerId,
      p_channel: rChannel,
      p_expires_at: rExpires ? new Date(rExpires).toISOString() : null,
      p_notes: rNotes.trim() || null,
      p_items: rItems.map((i) => ({
        item_type: i.item_type,
        product_id: i.item_type === 'product' ? i.id : null,
        combo_id: i.item_type === 'combo' ? i.id : null,
        quantity: i.quantity,
        unit_price: i.unit_price,
      })),
    });
    setSavingRes(false);
    if (error) {
      alert(error.message);
      return;
    }
    setShowResModal(false);
    await loadData();
  }

  async function handleCancelReservation(resId: string) {
    if (!confirm('¿Cancelar esta reserva y liberar el stock reservado?')) return;
    const supabase = createClient();
    const { error } = await supabase.rpc('cancel_reservation', { p_reservation_id: resId });
    if (error) {
      alert(error.message);
      return;
    }
    await loadData();
  }

  async function handleConvertReservation(e: React.FormEvent) {
    e.preventDefault();
    if (!convertingRes) return;
    const items = convertingRes.reservation_items ?? [];
    const total = items.reduce((acc, i) => acc + Number(i.unit_price) * i.quantity, 0);

    let installments: { due_date: string; amount_due: number }[] = [];
    if (convPayMode === 'inicial_y_cuotas') {
      const rem = total - (Number(convInitial) || 0);
      if (rem <= 0) {
        alert('La entrega inicial debe ser menor al total.');
        return;
      }
      installments = [{ due_date: convDueDate, amount_due: rem }];
    } else if (convPayMode === 'fiado_sin_inicial') {
      installments = [{ due_date: convDueDate, amount_due: total }];
    }

    setSavingConv(true);
    const supabase = createClient();
    const { error } = await supabase.rpc('create_sale', {
      p_customer_id: convertingRes.customer_id,
      p_channel: convertingRes.channel,
      p_payment_mode: convPayMode,
      p_initial_payment: convPayMode === 'inicial_y_cuotas' ? Number(convInitial) : 0,
      p_payment_method: convMethod,
      p_installments: installments,
      p_notes: `Convertida de reserva`,
      p_items: items.map((i) => ({
        item_type: i.item_type,
        product_id: i.product_id,
        combo_id: i.combo_id,
        quantity: i.quantity,
        unit_price: i.unit_price,
      })),
      p_reservation_id: convertingRes.id,
    });
    setSavingConv(false);
    if (error) {
      alert(error.message);
      return;
    }
    setConvertingRes(null);
    await loadData();
  }

  return (
    <AppShell title="Stock, Combos y Reservas">
      <div className="space-y-4">
        {/* Sub-tabs */}
        <div className="grid grid-cols-3 bg-slate-200/70 p-1 rounded-xl gap-1">
          <button
            onClick={() => setTab('productos')}
            className={`flex items-center justify-center gap-1.5 py-2 rounded-lg text-xs sm:text-sm font-semibold transition cursor-pointer ${tab === 'productos' ? 'bg-white text-indigo-700 shadow-xs' : 'text-slate-600'
              }`}
          >
            <Boxes className="w-4 h-4" />
            Productos ({products.length})
          </button>
          <button
            onClick={() => setTab('combos')}
            className={`flex items-center justify-center gap-1.5 py-2 rounded-lg text-xs sm:text-sm font-semibold transition cursor-pointer ${tab === 'combos' ? 'bg-white text-indigo-700 shadow-xs' : 'text-slate-600'
              }`}
          >
            <Layers className="w-4 h-4" />
            Combos ({combos.length})
          </button>
          <button
            onClick={() => setTab('reservas')}
            className={`flex items-center justify-center gap-1.5 py-2 rounded-lg text-xs sm:text-sm font-semibold transition cursor-pointer ${tab === 'reservas' ? 'bg-white text-indigo-700 shadow-xs' : 'text-slate-600'
              }`}
          >
            <BookmarkCheck className="w-4 h-4" />
            Reservas ({reservations.length})
          </button>
        </div>

        {/* TAB PRODUCTOS */}
        {tab === 'productos' && (
          <div className="space-y-3">
            <div className="flex gap-2">
              <div className="relative flex-1">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Buscar juguete o código..."
                  className="w-full pl-9 pr-3 py-2.5 bg-white border border-slate-300 rounded-xl text-sm focus:ring-2 focus:ring-indigo-500 focus:outline-none"
                />
              </div>
              <button
                onClick={openNewProduct}
                className="flex items-center gap-1.5 bg-indigo-600 hover:bg-indigo-700 text-white font-semibold px-3.5 py-2.5 rounded-xl text-sm cursor-pointer shrink-0"
              >
                <PackagePlus className="w-4 h-4" />
                Sumar Producto
              </button>
            </div>

            {loading ? (
              <p className="text-sm text-slate-500 text-center py-6">Cargando stock...</p>
            ) : filteredProducts.length === 0 ? (
              <div className="bg-white rounded-2xl border border-slate-200 p-6 text-center text-sm text-slate-500">
                No hay productos cargados. Tocá &quot;Sumar Producto&quot; para agregar tu primer juguete.
              </div>
            ) : (
              <div className="space-y-2.5">
                {filteredProducts.map((p) => {
                  const available = getProductAvailable(p);
                  const lowStock = available <= p.min_stock_alert;
                  return (
                    <div key={p.id} className="bg-white rounded-xl border border-slate-200 p-3.5 shadow-xs">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <button
                            onClick={() => openEditProduct(p)}
                            className="font-semibold text-slate-900 hover:text-indigo-600 text-left cursor-pointer"
                          >
                            {p.name}
                          </button>
                          <div className="flex flex-wrap gap-x-3 gap-y-0.5 text-xs text-slate-600 mt-1">
                            <span>
                              Presencial: <strong className="text-slate-900">{formatMoney(p.presencial_price)}</strong>
                            </span>
                            <span>
                              Web: <strong className="text-indigo-700">{formatMoney(p.online_price)}</strong>
                            </span>
                            <span className="text-slate-500">
                              Costo real: <strong className="text-slate-700">{formatMoney(getProductRealCost(p))}</strong>
                              {Number(p.freight_cost) > 0 && (
                                <span className="text-slate-400">
                                  {' '}
                                  ({formatMoney(p.cost_price)} + {formatMoney(p.freight_cost)} flete)
                                </span>
                              )}
                            </span>
                          </div>
                        </div>

                        <div className="text-right shrink-0">
                          <span
                            className={`inline-block text-xs font-bold px-2.5 py-1 rounded-full ${available === 0
                                ? 'bg-rose-100 text-rose-700'
                                : lowStock
                                  ? 'bg-amber-100 text-amber-800'
                                  : 'bg-emerald-100 text-emerald-700'
                              }`}
                          >
                            Disp: {available}
                          </span>
                        </div>
                      </div>

                      <div className="mt-2.5 pt-2.5 border-t border-slate-100 flex items-center justify-between text-xs text-slate-500">
                        <div className="flex gap-3">
                          <span>Físico: {p.stock_physical}</span>
                          <span>Reservado: {p.stock_reserved}</span>
                        </div>
                        <div className="flex items-center gap-1.5">
                          <button
                            onClick={() => adjustPhysicalStock(p, -1)}
                            className="w-7 h-7 rounded-lg border border-slate-300 bg-slate-50 hover:bg-slate-100 font-bold text-slate-700 cursor-pointer"
                            title="Restar 1 al stock físico"
                          >
                            -
                          </button>
                          <button
                            onClick={() => adjustPhysicalStock(p, 1)}
                            className="w-7 h-7 rounded-lg border border-slate-300 bg-slate-50 hover:bg-slate-100 font-bold text-slate-700 cursor-pointer"
                            title="Sumar 1 al stock físico"
                          >
                            +
                          </button>
                          <button
                            onClick={() => openEditProduct(p)}
                            className="px-2.5 h-7 rounded-lg border border-slate-300 text-slate-700 hover:bg-slate-50 font-medium cursor-pointer"
                          >
                            Editar
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* TAB COMBOS */}
        {tab === 'combos' && (
          <div className="space-y-3">
            <div className="flex justify-end">
              <button
                onClick={openNewCombo}
                className="flex items-center gap-1.5 bg-indigo-600 hover:bg-indigo-700 text-white font-semibold px-3.5 py-2.5 rounded-xl text-sm cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                Nuevo Combo
              </button>
            </div>

            {combos.length === 0 ? (
              <div className="bg-white rounded-2xl border border-slate-200 p-6 text-center text-sm text-slate-500">
                Todavía no armaste ningún combo.
              </div>
            ) : (
              <div className="space-y-2.5">
                {combos.map((c) => {
                  const avail = getComboAvailable(c, productsById);
                  return (
                    <div key={c.id} className="bg-white rounded-xl border border-slate-200 p-3.5 shadow-xs">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <p className="font-semibold text-slate-900">{c.name}</p>
                          <div className="flex gap-3 text-xs text-slate-600 mt-0.5">
                            <span>
                              Presencial: <strong className="text-slate-900">{formatMoney(c.presencial_price)}</strong>
                            </span>
                            <span>
                              Web: <strong className="text-indigo-700">{formatMoney(c.online_price)}</strong>
                            </span>
                          </div>
                        </div>
                        <span
                          className={`text-xs font-bold px-2.5 py-1 rounded-full ${avail === 0 ? 'bg-rose-100 text-rose-700' : 'bg-emerald-100 text-emerald-700'
                            }`}
                        >
                          Disp: {avail}
                        </span>
                      </div>
                      <ul className="mt-2 pt-2 border-t border-slate-100 text-xs text-slate-600 space-y-0.5">
                        {(c.combo_items ?? []).map((ci) => (
                          <li key={ci.id}>
                            - {ci.quantity}x {ci.product?.name ?? 'Producto'}
                          </li>
                        ))}
                      </ul>
                      <div className="mt-2.5 pt-2.5 border-t border-slate-100 flex justify-end gap-1.5">
                        <button
                          onClick={() => openEditCombo(c)}
                          className="px-2.5 h-7 rounded-lg border border-slate-300 text-xs text-slate-700 hover:bg-slate-50 font-medium cursor-pointer"
                        >
                          Editar
                        </button>
                        <button
                          onClick={() => handleDeleteCombo(c)}
                          className="px-2.5 h-7 rounded-lg border border-rose-200 bg-rose-50 text-xs text-rose-700 hover:bg-rose-100 font-medium cursor-pointer"
                        >
                          Borrar
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* TAB RESERVAS */}
        {tab === 'reservas' && (
          <div className="space-y-3">
            <div className="flex justify-end">
              <button
                onClick={openNewReservation}
                className="flex items-center gap-1.5 bg-indigo-600 hover:bg-indigo-700 text-white font-semibold px-3.5 py-2.5 rounded-xl text-sm cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                Nueva Reserva
              </button>
            </div>

            {reservations.length === 0 ? (
              <div className="bg-white rounded-2xl border border-slate-200 p-6 text-center text-sm text-slate-500">
                No hay reservas activas en este momento.
              </div>
            ) : (
              <div className="space-y-2.5">
                {reservations.map((r) => {
                  const total = (r.reservation_items ?? []).reduce(
                    (acc, i) => acc + Number(i.unit_price) * i.quantity,
                    0
                  );
                  return (
                    <div key={r.id} className="bg-white rounded-xl border border-indigo-200 p-3.5 shadow-xs">
                      <div className="flex items-start justify-between">
                        <div>
                          <p className="font-semibold text-slate-900">{r.customer?.name ?? 'Cliente'}</p>
                          <p className="text-xs text-slate-500">
                            Canal: {r.channel === 'presencial' ? 'Presencial' : 'Online'}
                            {r.expires_at ? ` · Vence: ${r.expires_at.slice(0, 10)}` : ''}
                          </p>
                        </div>
                        <span className="font-bold text-slate-900">{formatMoney(total)}</span>
                      </div>

                      <ul className="mt-2 text-xs text-slate-600 list-disc list-inside">
                        {(r.reservation_items ?? []).map((ri) => (
                          <li key={ri.id}>
                            {ri.quantity}x {ri.product?.name ?? ri.combo?.name} ({formatMoney(ri.unit_price)})
                          </li>
                        ))}
                      </ul>
                      {r.notes && <p className="text-xs text-slate-500 mt-1">Nota: {r.notes}</p>}

                      <div className="mt-3 flex gap-2">
                        <button
                          onClick={() => {
                            setConvertingRes(r);
                            setConvPayMode('contado');
                            setConvMethod('efectivo');
                            setConvInitial('');
                          }}
                          className="flex-1 flex items-center justify-center gap-1.5 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold py-2 rounded-lg cursor-pointer"
                        >
                          <ShoppingBag className="w-3.5 h-3.5" />
                          Convertir a Venta
                        </button>
                        <button
                          onClick={() => handleCancelReservation(r.id)}
                          className="flex items-center justify-center gap-1 bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 text-xs font-semibold px-3 py-2 rounded-lg cursor-pointer"
                        >
                          <XCircle className="w-3.5 h-3.5" />
                          Cancelar
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </div>

      {/* MODAL PRODUCTO */}
      {showProdModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div className="bg-white w-full sm:max-w-md rounded-t-2xl sm:rounded-2xl p-5 shadow-xl max-h-[90vh] overflow-y-auto">
            <h3 className="text-base font-bold text-slate-900">
              {editingProd ? 'Editar Producto' : 'Sumar Producto'}
            </h3>
            <form onSubmit={handleSaveProduct} className="mt-3 space-y-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Nombre del juguete *</label>
                <input
                  type="text"
                  required
                  value={pName}
                  onChange={(e) => setPName(e.target.value)}
                  placeholder="Ej. Muñeca articulada"
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                />
              </div>

              <div className="grid grid-cols-3 gap-2">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    {editingProd ? 'Stock Físico *' : 'Stock Inicial *'}
                  </label>
                  <input
                    type="number"
                    min={editingProd ? editingProd.stock_reserved : 0}
                    required
                    value={pStock}
                    onChange={(e) => setPStock(e.target.value)}
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Costo ($)</label>
                  <input
                    type="number"
                    min="0"
                    step="1"
                    value={pCost}
                    onChange={(e) => setPCost(e.target.value)}
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Flete ($)</label>
                  <input
                    type="number"
                    min="0"
                    step="1"
                    value={pFreight}
                    onChange={(e) => setPFreight(e.target.value)}
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
              </div>

              <div className="rounded-xl bg-slate-100 border border-slate-200 px-3 py-2 flex items-center justify-between text-xs">
                <span className="text-slate-600 font-medium">Costo real (Costo + Flete):</span>
                <span className="font-bold text-slate-900 text-sm">
                  {formatMoney((Number(pCost) || 0) + (Number(pFreight) || 0))}
                </span>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Precio Presencial ($) *</label>
                  <input
                    type="number"
                    min="0"
                    step="1"
                    required
                    value={pPresencial}
                    onChange={(e) => setPPresencial(e.target.value)}
                    placeholder="Costo + ganancia"
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Precio Web / Online ($) *</label>
                  <input
                    type="number"
                    min="0"
                    step="1"
                    required
                    value={pOnline}
                    onChange={(e) => setPOnline(e.target.value)}
                    placeholder="Con MP, envío, tarjeta"
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Código / SKU (opc.)</label>
                  <input
                    type="text"
                    value={pSku}
                    onChange={(e) => setPSku(e.target.value)}
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Alerta stock bajo</label>
                  <input
                    type="number"
                    min="0"
                    value={pMinAlert}
                    onChange={(e) => setPMinAlert(e.target.value)}
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
              </div>

              <div className="flex gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowProdModal(false)}
                  className="flex-1 py-2.5 rounded-xl border border-slate-300 text-sm font-semibold text-slate-700 cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={savingProd}
                  className="flex-1 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-semibold cursor-pointer"
                >
                  {savingProd ? 'Guardando...' : 'Guardar'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL COMBO */}
      {showComboModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div className="bg-white w-full sm:max-w-md rounded-t-2xl sm:rounded-2xl p-5 shadow-xl max-h-[90vh] overflow-y-auto">
            <h3 className="text-base font-bold text-slate-900">
              {editingCombo ? 'Editar Combo' : 'Nuevo Combo'}
            </h3>
            <form onSubmit={handleSaveCombo} className="mt-3 space-y-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Nombre del Combo *</label>
                <input
                  type="text"
                  required
                  value={cName}
                  onChange={(e) => setCName(e.target.value)}
                  placeholder="Ej. Combo Día del Niño"
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                />
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Precio Presencial ($) *</label>
                  <input
                    type="number"
                    min="0"
                    required
                    value={cPresencial}
                    onChange={(e) => setCPresencial(e.target.value)}
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Precio Web ($) *</label>
                  <input
                    type="number"
                    min="0"
                    required
                    value={cOnline}
                    onChange={(e) => setCOnline(e.target.value)}
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-medium text-slate-700">Productos del combo</label>
                  <button
                    type="button"
                    onClick={() =>
                      products.length > 0 &&
                      setCItems([...cItems, { product_id: products[0].id, quantity: 1 }])
                    }
                    className="text-xs font-semibold text-indigo-600 cursor-pointer"
                  >
                    + Agregar producto
                  </button>
                </div>

                {cItems.map((ci, idx) => (
                  <div key={idx} className="flex gap-2 items-center">
                    <select
                      value={ci.product_id}
                      onChange={(e) =>
                        setCItems(
                          cItems.map((item, i) => (i === idx ? { ...item, product_id: e.target.value } : item))
                        )
                      }
                      className="flex-1 rounded-xl border border-slate-300 px-2.5 py-2 text-xs bg-white"
                    >
                      {products.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name} (Disp: {getProductAvailable(p)})
                        </option>
                      ))}
                    </select>
                    <input
                      type="number"
                      min="1"
                      value={ci.quantity}
                      onChange={(e) =>
                        setCItems(
                          cItems.map((item, i) =>
                            i === idx ? { ...item, quantity: Math.max(1, Number(e.target.value)) } : item
                          )
                        )
                      }
                      className="w-16 rounded-xl border border-slate-300 px-2 py-2 text-xs text-center"
                    />
                    <button
                      type="button"
                      onClick={() => setCItems(cItems.filter((_, i) => i !== idx))}
                      className="text-rose-500 p-1 cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                ))}
              </div>

              <div className="flex gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowComboModal(false)}
                  className="flex-1 py-2.5 rounded-xl border border-slate-300 text-sm font-semibold text-slate-700 cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={savingCombo}
                  className="flex-1 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-semibold cursor-pointer"
                >
                  {savingCombo ? 'Guardando...' : editingCombo ? 'Guardar Cambios' : 'Crear Combo'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL NUEVA RESERVA */}
      {showResModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div className="bg-white w-full sm:max-w-md rounded-t-2xl sm:rounded-2xl p-5 shadow-xl max-h-[90vh] overflow-y-auto">
            <h3 className="text-base font-bold text-slate-900">Nueva Reserva de Stock</h3>
            <form onSubmit={handleSaveReservation} className="mt-3 space-y-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Cliente *</label>
                <select
                  required
                  value={rCustomerId}
                  onChange={(e) => setRCustomerId(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm bg-white"
                >
                  <option value="">Elegir cliente...</option>
                  {customers.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Canal</label>
                  <select
                    value={rChannel}
                    onChange={(e) => setRChannel(e.target.value as Channel)}
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm bg-white"
                  >
                    <option value="presencial">Presencial</option>
                    <option value="online">Online / Web</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Vence (opcional)</label>
                  <input
                    type="date"
                    value={rExpires}
                    onChange={(e) => setRExpires(e.target.value)}
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Agregar producto o combo</label>
                <select
                  value=""
                  onChange={(e) => {
                    const [t, id] = e.target.value.split(':');
                    if (t === 'product' || t === 'combo') addItemToReservation(t, id);
                  }}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm bg-white"
                >
                  <option value="">+ Seleccionar juguete o combo...</option>
                  {products
                    .filter((p) => getProductAvailable(p) > 0)
                    .map((p) => (
                      <option key={p.id} value={`product:${p.id}`}>
                        {p.name} (Disp: {getProductAvailable(p)})
                      </option>
                    ))}
                  {combos
                    .filter((c) => getComboAvailable(c, productsById) > 0)
                    .map((c) => (
                      <option key={c.id} value={`combo:${c.id}`}>
                        [Combo] {c.name} (Disp: {getComboAvailable(c, productsById)})
                      </option>
                    ))}
                </select>
              </div>

              {rItems.length > 0 && (
                <div className="space-y-1.5 bg-slate-50 p-2.5 rounded-xl border border-slate-200">
                  {rItems.map((it, idx) => (
                    <div key={idx} className="flex items-center justify-between text-xs">
                      <span className="font-medium text-slate-800">{it.name}</span>
                      <div className="flex items-center gap-2">
                        <input
                          type="number"
                          min="1"
                          value={it.quantity}
                          onChange={(e) =>
                            setRItems(
                              rItems.map((x, i) =>
                                i === idx ? { ...x, quantity: Math.max(1, Number(e.target.value)) } : x
                              )
                            )
                          }
                          className="w-12 rounded border border-slate-300 px-1 py-0.5 text-center"
                        />
                        <button
                          type="button"
                          onClick={() => setRItems(rItems.filter((_, i) => i !== idx))}
                          className="text-rose-500 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Nota (opcional)</label>
                <input
                  type="text"
                  value={rNotes}
                  onChange={(e) => setRNotes(e.target.value)}
                  placeholder="Ej. Pasa a retirar el sábado"
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                />
              </div>

              <div className="flex gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowResModal(false)}
                  className="flex-1 py-2.5 rounded-xl border border-slate-300 text-sm font-semibold text-slate-700 cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={savingRes}
                  className="flex-1 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-semibold cursor-pointer"
                >
                  {savingRes ? 'Reservando...' : 'Reservar Stock'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL CONVERTIR RESERVA A VENTA */}
      {convertingRes && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div className="bg-white w-full sm:max-w-md rounded-t-2xl sm:rounded-2xl p-5 shadow-xl">
            <h3 className="text-base font-bold text-slate-900">
              Convertir Reserva — {convertingRes.customer?.name}
            </h3>
            <form onSubmit={handleConvertReservation} className="mt-3 space-y-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Modalidad de pago</label>
                <select
                  value={convPayMode}
                  onChange={(e) => setConvPayMode(e.target.value as PaymentMode)}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm bg-white"
                >
                  <option value="contado">Contado (100%)</option>
                  <option value="inicial_y_cuotas">Entrega inicial + saldo</option>
                  <option value="fiado_sin_inicial">Sin pago inicial (Fiado)</option>
                </select>
              </div>

              {convPayMode === 'inicial_y_cuotas' && (
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Entrega inicial ($)</label>
                  <input
                    type="number"
                    min="1"
                    required
                    value={convInitial}
                    onChange={(e) => setConvInitial(e.target.value)}
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
              )}

              {convPayMode !== 'contado' && (
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Fecha de cobro del saldo</label>
                  <input
                    type="date"
                    required
                    value={convDueDate}
                    onChange={(e) => setConvDueDate(e.target.value)}
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
              )}

              {convPayMode !== 'fiado_sin_inicial' && (
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Medio de pago</label>
                  <select
                    value={convMethod}
                    onChange={(e) => setConvMethod(e.target.value as PaymentMethod)}
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm bg-white"
                  >
                    <option value="efectivo">Efectivo</option>
                    <option value="transferencia">Transferencia</option>
                    <option value="mercado_pago">Mercado Pago</option>
                    <option value="tarjeta">Tarjeta</option>
                  </select>
                </div>
              )}

              <div className="flex gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setConvertingRes(null)}
                  className="flex-1 py-2.5 rounded-xl border border-slate-300 text-sm font-semibold text-slate-700 cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={savingConv}
                  className="flex-1 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold cursor-pointer"
                >
                  {savingConv ? 'Confirmando...' : 'Confirmar Venta'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </AppShell>
  );
}