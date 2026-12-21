'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { ChevronDown, ChevronUp, Pencil, Plus, Search, Trash2, User } from 'lucide-react';
import { AppShell } from '@/components/AppShell';
import { createClient } from '@/lib/supabase/client';
import { Customer, formatMoney, Sale } from '@/lib/types';

export default function ClientesPage() {
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [sales, setSales] = useState<Sale[]>([]);
  const [search, setSearch] = useState('');
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const [showModal, setShowModal] = useState(false);
  const [editingCustomer, setEditingCustomer] = useState<Customer | null>(null);
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const refreshData = useCallback(async () => {
    const supabase = createClient();
    const [custRes, salesRes] = await Promise.all([
      supabase.from('customers').select('*').order('name'),
      supabase
        .from('sales')
        .select('*, sale_items(*, product:products(name), combo:combos(name)), installments(*)')
        .order('sale_date', { ascending: false }),
    ]);
    setCustomers((custRes.data as Customer[]) ?? []);
    setSales((salesRes.data as Sale[]) ?? []);
  }, []);

  useEffect(() => {
    let active = true;
    const supabase = createClient();

    Promise.all([
      supabase.from('customers').select('*').order('name'),
      supabase
        .from('sales')
        .select('*, sale_items(*, product:products(name), combo:combos(name)), installments(*)')
        .order('sale_date', { ascending: false }),
    ]).then(([custRes, salesRes]) => {
      if (!active) return;
      setCustomers((custRes.data as Customer[]) ?? []);
      setSales((salesRes.data as Sale[]) ?? []);
      setLoading(false);
    });

    return () => {
      active = false;
    };
  }, []);

  const salesByCustomer = useMemo(() => {
    const map = new Map<string, Sale[]>();
    for (const sale of sales) {
      const arr = map.get(sale.customer_id) ?? [];
      arr.push(sale);
      map.set(sale.customer_id, arr);
    }
    return map;
  }, [sales]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return customers;
    return customers.filter(
      (c) =>
        c.name.toLowerCase().includes(q) ||
        (c.phone ?? '').toLowerCase().includes(q) ||
        (c.notes ?? '').toLowerCase().includes(q)
    );
  }, [customers, search]);

  function openNewCustomer() {
    setEditingCustomer(null);
    setName('');
    setPhone('');
    setNotes('');
    setShowModal(true);
  }

  function openEditCustomer(c: Customer) {
    setEditingCustomer(c);
    setName(c.name);
    setPhone(c.phone ?? '');
    setNotes(c.notes ?? '');
    setShowModal(true);
  }

  async function handleSaveCustomer(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim()) return;
    setSaving(true);
    const supabase = createClient();

    const payload = {
      name: name.trim(),
      phone: phone.trim() || null,
      notes: notes.trim() || null,
    };

    const { error } = editingCustomer
      ? await supabase.from('customers').update(payload).eq('id', editingCustomer.id)
      : await supabase.from('customers').insert(payload);

    setSaving(false);
    if (error) {
      alert(error.message);
      return;
    }
    setEditingCustomer(null);
    setName('');
    setPhone('');
    setNotes('');
    setShowModal(false);
    await refreshData();
  }

  async function handleDeleteCustomer(c: Customer, salesCount: number) {
    if (salesCount > 0) {
      alert(
        `No se puede eliminar a "${c.name}" porque tiene ${salesCount} compra(s) registrada(s).`
      );
      return;
    }
    if (!confirm(`¿Eliminar al cliente "${c.name}"? Esta acción no se puede deshacer.`)) {
      return;
    }

    setDeletingId(c.id);
    const supabase = createClient();
    const { error } = await supabase.from('customers').delete().eq('id', c.id);
    setDeletingId(null);

    if (error) {
      if (error.code === '23503') {
        alert(
          `No se puede eliminar a "${c.name}" porque tiene ventas o reservas asociadas.`
        );
      } else {
        alert(error.message);
      }
      return;
    }

    if (expandedId === c.id) {
      setExpandedId(null);
    }
    await refreshData();
  }

  return (
    <AppShell title="Clientes">
      <div className="space-y-4">
        <div className="flex gap-2">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Buscar cliente por nombre o teléfono..."
              className="w-full pl-9 pr-3 py-2.5 bg-white border border-slate-300 rounded-xl text-sm focus:ring-2 focus:ring-indigo-500 focus:outline-none"
            />
          </div>
          <button
            onClick={openNewCustomer}
            className="flex items-center gap-1.5 bg-indigo-600 hover:bg-indigo-700 text-white font-semibold px-3.5 py-2.5 rounded-xl text-sm cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            Nuevo
          </button>
        </div>

        {loading ? (
          <p className="text-sm text-slate-500 text-center py-6">Cargando clientes...</p>
        ) : filtered.length === 0 ? (
          <div className="bg-white rounded-2xl border border-slate-200 p-6 text-center text-sm text-slate-500">
            No hay clientes cargados todavía.
          </div>
        ) : (
          <div className="space-y-2.5">
            {filtered.map((c) => {
              const custSales = salesByCustomer.get(c.id) ?? [];
              const debt = custSales.reduce(
                (acc, s) => acc + Math.max(0, Number(s.total_amount) - Number(s.paid_amount)),
                0
              );
              const isExpanded = expandedId === c.id;

              return (
                <div key={c.id} className="bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden">
                  <div className="p-3.5 flex items-center justify-between gap-2 hover:bg-slate-50 transition">
                    <button
                      type="button"
                      onClick={() => setExpandedId(isExpanded ? null : c.id)}
                      className="flex items-center gap-3 text-left flex-1 min-w-0 cursor-pointer"
                    >
                      <div className="w-9 h-9 rounded-full bg-indigo-50 text-indigo-600 flex items-center justify-center shrink-0">
                        <User className="w-4 h-4" />
                      </div>
                      <div className="min-w-0">
                        <p className="font-semibold text-slate-900 truncate">{c.name}</p>
                        <p className="text-xs text-slate-500 truncate">
                          {c.phone || 'Sin teléfono'} · {custSales.length} compra(s)
                        </p>
                      </div>
                    </button>

                    <div className="flex items-center gap-1.5 shrink-0">
                      {debt > 0 ? (
                        <span className="text-xs font-bold text-rose-700 bg-rose-50 border border-rose-200 px-2 py-0.5 rounded-full">
                          Debe {formatMoney(debt)}
                        </span>
                      ) : (
                        <span className="text-xs font-medium text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-full">
                          Al día
                        </span>
                      )}

                      <button
                        type="button"
                        onClick={() => openEditCustomer(c)}
                        title="Editar cliente"
                        aria-label={`Editar a ${c.name}`}
                        className="p-1.5 rounded-lg text-slate-500 hover:text-indigo-600 hover:bg-indigo-50 transition cursor-pointer"
                      >
                        <Pencil className="w-4 h-4" />
                      </button>

                      <button
                        type="button"
                        onClick={() => handleDeleteCustomer(c, custSales.length)}
                        disabled={deletingId === c.id}
                        title="Eliminar cliente"
                        aria-label={`Eliminar a ${c.name}`}
                        className="p-1.5 rounded-lg text-slate-500 hover:text-rose-600 hover:bg-rose-50 disabled:opacity-50 transition cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>

                      <button
                        type="button"
                        onClick={() => setExpandedId(isExpanded ? null : c.id)}
                        aria-label={isExpanded ? 'Contraer detalle' : 'Ver detalle'}
                        className="p-1 rounded-lg text-slate-400 hover:text-slate-600 cursor-pointer"
                      >
                        {isExpanded ? (
                          <ChevronUp className="w-4 h-4" />
                        ) : (
                          <ChevronDown className="w-4 h-4" />
                        )}
                      </button>
                    </div>
                  </div>

                  {isExpanded && (
                    <div className="border-t border-slate-100 bg-slate-50 p-3.5 space-y-2.5">
                      {c.notes && <p className="text-xs text-slate-600">Nota: {c.notes}</p>}
                      {custSales.length === 0 ? (
                        <p className="text-xs text-slate-500">Sin compras registradas.</p>
                      ) : (
                        custSales.map((s) => {
                          const rem = Math.max(0, Number(s.total_amount) - Number(s.paid_amount));
                          return (
                            <div key={s.id} className="bg-white rounded-lg border border-slate-200 p-2.5 text-xs space-y-1">
                              <div className="flex justify-between font-semibold text-slate-800">
                                <span>
                                  {s.sale_date.slice(0, 10)} · {s.channel === 'presencial' ? 'Presencial' : 'Online'}
                                </span>
                                <span>{formatMoney(s.total_amount)}</span>
                              </div>
                              <ul className="text-slate-600 list-disc list-inside">
                                {(s.sale_items ?? []).map((it) => (
                                  <li key={it.id}>
                                    {it.quantity}x {it.product?.name ?? it.combo?.name ?? 'Ítem'} (
                                    {formatMoney(it.unit_price)})
                                  </li>
                                ))}
                              </ul>
                              <div className="flex justify-between text-slate-500 pt-1 border-t border-slate-100">
                                <span>Pagado: {formatMoney(s.paid_amount)}</span>
                                <span className={rem > 0 ? 'text-rose-600 font-semibold' : 'text-emerald-600'}>
                                  {rem > 0 ? `Saldo: ${formatMoney(rem)}` : 'Pagada'}
                                </span>
                              </div>
                            </div>
                          );
                        })
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {showModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div className="bg-white w-full sm:max-w-md rounded-t-2xl sm:rounded-2xl p-5 shadow-xl">
            <h3 className="text-base font-bold text-slate-900">
              {editingCustomer ? 'Editar Cliente' : 'Nuevo Cliente'}
            </h3>
            <form onSubmit={handleSaveCustomer} className="mt-4 space-y-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Nombre y Apellido *</label>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Ej. María Pérez"
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Teléfono / WhatsApp</label>
                <input
                  type="tel"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="Ej. 3884123456"
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Referencia / Notas</label>
                <input
                  type="text"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Ej. Compañera de trabajo"
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div className="flex gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => {
                    setShowModal(false);
                    setEditingCustomer(null);
                  }}
                  className="flex-1 py-2.5 rounded-xl border border-slate-300 text-sm font-semibold text-slate-700 cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="flex-1 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-semibold cursor-pointer"
                >
                  {saving ? 'Guardando...' : editingCustomer ? 'Guardar cambios' : 'Guardar'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </AppShell>
  );
}