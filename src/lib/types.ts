export type Channel = 'presencial' | 'online';
export type PaymentMode = 'contado' | 'inicial_y_cuotas' | 'fiado_sin_inicial';
export type PaymentMethod = 'efectivo' | 'transferencia' | 'mercado_pago' | 'tarjeta';

export interface Product {
  id: string;
  name: string;
  sku: string | null;
  cost_price: number;
  freight_cost: number;
  presencial_price: number;
  online_price: number;
  stock_physical: number;
  stock_reserved: number;
  min_stock_alert: number;
  active: boolean;
  created_at: string;
  updated_at: string;
}

export interface ComboItem {
  id: string;
  combo_id: string;
  product_id: string;
  quantity: number;
  product?: Product;
}

export interface Combo {
  id: string;
  name: string;
  presencial_price: number;
  online_price: number;
  active: boolean;
  created_at: string;
  combo_items?: ComboItem[];
}

export interface Customer {
  id: string;
  name: string;
  phone: string | null;
  notes: string | null;
  created_at: string;
}

export interface ReservationItem {
  id: string;
  reservation_id: string;
  item_type: 'product' | 'combo';
  product_id: string | null;
  combo_id: string | null;
  quantity: number;
  unit_price: number;
  product?: { name: string } | null;
  combo?: { name: string } | null;
}

export interface Reservation {
  id: string;
  customer_id: string;
  channel: Channel;
  status: 'activa' | 'convertida' | 'cancelada' | 'vencida';
  expires_at: string | null;
  notes: string | null;
  created_at: string;
  customer?: Customer;
  reservation_items?: ReservationItem[];
}

export interface Installment {
  id: string;
  sale_id: string;
  installment_number: number;
  due_date: string;
  amount_due: number;
  amount_paid: number;
  status: 'pendiente' | 'parcial' | 'pagada';
}

export interface SaleItem {
  id: string;
  sale_id: string;
  item_type: 'product' | 'combo';
  product_id: string | null;
  combo_id: string | null;
  quantity: number;
  unit_price: number;
  subtotal: number;
  product?: { name: string } | null;
  combo?: { name: string } | null;
}

export interface Payment {
  id: string;
  sale_id: string;
  installment_id: string | null;
  amount: number;
  payment_method: PaymentMethod;
  paid_at: string;
  notes: string | null;
}

export interface Sale {
  id: string;
  customer_id: string;
  channel: Channel;
  payment_mode: PaymentMode;
  total_amount: number;
  paid_amount: number;
  status: 'pagada' | 'pendiente' | 'parcial' | 'anulada';
  sale_date: string;
  notes: string | null;
  customer?: Customer;
  sale_items?: SaleItem[];
  installments?: Installment[];
  payments?: Payment[];
}

export function formatMoney(value: number): string {
  return new Intl.NumberFormat('es-AR', {
    style: 'currency',
    currency: 'ARS',
    maximumFractionDigits: 0,
  }).format(value || 0);
}

export function getProductRealCost(product: Pick<Product, 'cost_price' | 'freight_cost'>): number {
  return Number(product.cost_price || 0) + Number(product.freight_cost || 0);
}

export function getProductAvailable(product: Pick<Product, 'stock_physical' | 'stock_reserved'>): number {
  return Math.max(0, product.stock_physical - product.stock_reserved);
}

export function getComboAvailable(combo: Combo, productsById: Map<string, Product>): number {
  const items = combo.combo_items ?? [];
  if (items.length === 0) return 0;
  let minAvail = Infinity;
  for (const item of items) {
    const prod = productsById.get(item.product_id) ?? item.product;
    if (!prod) return 0;
    const avail = getProductAvailable(prod);
    minAvail = Math.min(minAvail, Math.floor(avail / item.quantity));
  }
  return minAvail === Infinity ? 0 : Math.max(0, minAvail);
}

export function buildWhatsappUrl(phone: string | null | undefined, message: string): string | null {
  if (!phone) return null;
  const digits = phone.replace(/\D/g, '');
  if (!digits) return null;
  const normalized = digits.startsWith('54') ? digits : `549${digits}`;
  return `https://wa.me/${normalized}?text=${encodeURIComponent(message)}`;
}
