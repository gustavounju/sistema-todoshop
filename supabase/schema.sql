-- ============================================================================
-- Sistema TodoShop - Esquema PostgreSQL / Supabase (SDD)
-- Cumple con:
--   - openspec/specs/catalog-and-stock/spec.md
--   - openspec/specs/sales-and-collections/spec.md
--   - openspec/specs/auth-and-mobile/spec.md
-- ============================================================================

create extension if not exists pgcrypto;

-- ----------------------------------------------------------------------------
-- 1. TABLAS DE CATÁLOGO, STOCK Y RESERVAS
-- ----------------------------------------------------------------------------

create table if not exists public.products (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  sku text,
  cost_price numeric(12,2) not null default 0 check (cost_price >= 0),
  freight_cost numeric(12,2) not null default 0 check (freight_cost >= 0),
  presencial_price numeric(12,2) not null check (presencial_price >= 0),
  online_price numeric(12,2) not null check (online_price >= 0),
  stock_physical integer not null default 0 check (stock_physical >= 0),
  stock_reserved integer not null default 0 check (stock_reserved >= 0),
  min_stock_alert integer not null default 2 check (min_stock_alert >= 0),
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint chk_stock_reserved_le_physical check (stock_reserved <= stock_physical)
);

create table if not exists public.combos (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  presencial_price numeric(12,2) not null check (presencial_price >= 0),
  online_price numeric(12,2) not null check (online_price >= 0),
  active boolean not null default true,
  created_at timestamptz not null default now()
);

create table if not exists public.combo_items (
  id uuid primary key default gen_random_uuid(),
  combo_id uuid not null references public.combos(id) on delete cascade,
  product_id uuid not null references public.products(id) on delete restrict,
  quantity integer not null check (quantity >= 1),
  unique (combo_id, product_id)
);

-- ----------------------------------------------------------------------------
-- 2. CLIENTES, RESERVAS, VENTAS, CUOTAS Y PAGOS
-- ----------------------------------------------------------------------------

create table if not exists public.customers (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  phone text,
  notes text,
  created_at timestamptz not null default now()
);

create table if not exists public.reservations (
  id uuid primary key default gen_random_uuid(),
  customer_id uuid not null references public.customers(id) on delete restrict,
  channel text not null check (channel in ('presencial', 'online')),
  status text not null default 'activa' check (status in ('activa', 'convertida', 'cancelada', 'vencida')),
  expires_at timestamptz,
  notes text,
  created_at timestamptz not null default now()
);

create table if not exists public.reservation_items (
  id uuid primary key default gen_random_uuid(),
  reservation_id uuid not null references public.reservations(id) on delete cascade,
  item_type text not null check (item_type in ('product', 'combo')),
  product_id uuid references public.products(id) on delete restrict,
  combo_id uuid references public.combos(id) on delete restrict,
  quantity integer not null check (quantity >= 1),
  unit_price numeric(12,2) not null check (unit_price >= 0),
  constraint chk_res_item_ref check (
    (item_type = 'product' and product_id is not null and combo_id is null) or
    (item_type = 'combo' and combo_id is not null and product_id is null)
  )
);

create table if not exists public.sales (
  id uuid primary key default gen_random_uuid(),
  customer_id uuid not null references public.customers(id) on delete restrict,
  channel text not null check (channel in ('presencial', 'online')),
  payment_mode text not null check (payment_mode in ('contado', 'inicial_y_cuotas', 'fiado_sin_inicial')),
  total_amount numeric(12,2) not null check (total_amount >= 0),
  paid_amount numeric(12,2) not null default 0 check (paid_amount >= 0),
  status text not null default 'pendiente' check (status in ('pagada', 'pendiente', 'parcial', 'anulada')),
  sale_date timestamptz not null default now(),
  notes text,
  reservation_id uuid references public.reservations(id) on delete set null,
  created_at timestamptz not null default now(),
  constraint chk_paid_le_total check (paid_amount <= total_amount)
);

create table if not exists public.sale_items (
  id uuid primary key default gen_random_uuid(),
  sale_id uuid not null references public.sales(id) on delete cascade,
  item_type text not null check (item_type in ('product', 'combo')),
  product_id uuid references public.products(id) on delete restrict,
  combo_id uuid references public.combos(id) on delete restrict,
  quantity integer not null check (quantity >= 1),
  unit_price numeric(12,2) not null check (unit_price >= 0),
  subtotal numeric(12,2) not null check (subtotal >= 0),
  constraint chk_sale_item_ref check (
    (item_type = 'product' and product_id is not null and combo_id is null) or
    (item_type = 'combo' and combo_id is not null and product_id is null)
  )
);

create table if not exists public.installments (
  id uuid primary key default gen_random_uuid(),
  sale_id uuid not null references public.sales(id) on delete cascade,
  installment_number integer not null check (installment_number >= 1),
  due_date date not null,
  amount_due numeric(12,2) not null check (amount_due > 0),
  amount_paid numeric(12,2) not null default 0 check (amount_paid >= 0),
  status text not null default 'pendiente' check (status in ('pendiente', 'parcial', 'pagada')),
  constraint chk_inst_paid_le_due check (amount_paid <= amount_due)
);

create table if not exists public.payments (
  id uuid primary key default gen_random_uuid(),
  sale_id uuid not null references public.sales(id) on delete cascade,
  installment_id uuid references public.installments(id) on delete set null,
  amount numeric(12,2) not null check (amount > 0),
  payment_method text not null default 'efectivo' check (payment_method in ('efectivo', 'transferencia', 'mercado_pago', 'tarjeta')),
  paid_at timestamptz not null default now(),
  notes text
);

-- Índices útiles para consultas de cobranzas y stock
create index if not exists idx_installments_due_status on public.installments(due_date, status);
create index if not exists idx_sales_customer on public.sales(customer_id);
create index if not exists idx_reservations_status on public.reservations(status);

-- Trigger de updated_at en products
create or replace function public.set_updated_at()
returns trigger language plpgsql as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists trg_products_updated_at on public.products;
create trigger trg_products_updated_at
before update on public.products
for each row execute function public.set_updated_at();

-- ----------------------------------------------------------------------------
-- 3. PERMISOS DE API Y ROW LEVEL SECURITY (RLS) - SOLO USUARIO AUTENTICADO
-- ----------------------------------------------------------------------------

grant usage on schema public to authenticated;
grant select, insert, update, delete on all tables in schema public to authenticated;
grant usage, select on all sequences in schema public to authenticated;
grant execute on all functions in schema public to authenticated;

alter table public.products enable row level security;
alter table public.combos enable row level security;
alter table public.combo_items enable row level security;
alter table public.customers enable row level security;
alter table public.reservations enable row level security;
alter table public.reservation_items enable row level security;
alter table public.sales enable row level security;
alter table public.sale_items enable row level security;
alter table public.installments enable row level security;
alter table public.payments enable row level security;

do $$
declare
  tbl text;
begin
  foreach tbl in array array[
    'products', 'combos', 'combo_items', 'customers',
    'reservations', 'reservation_items', 'sales', 'sale_items',
    'installments', 'payments'
  ]
  loop
    execute format('drop policy if exists "auth_all_%s" on public.%I;', tbl, tbl);
    execute format(
      'create policy "auth_all_%s" on public.%I for all using (auth.role() = ''authenticated'') with check (auth.role() = ''authenticated'');',
      tbl, tbl
    );
  end loop;
end $$;

-- ----------------------------------------------------------------------------
-- 4. FUNCIONES TRANSACCIONALES (RPC) PARA STOCK EN VIVO, RESERVAS Y VENTAS
-- ----------------------------------------------------------------------------

-- 4.1 Crear Reserva (bloquea stock disponible -> suma a stock_reserved)
create or replace function public.create_reservation(
  p_customer_id uuid,
  p_channel text,
  p_expires_at timestamptz,
  p_notes text,
  p_items jsonb
) returns uuid
language plpgsql
security invoker
as $$
declare
  v_res_id uuid;
  v_item jsonb;
  v_item_type text;
  v_product_id uuid;
  v_combo_id uuid;
  v_qty integer;
  v_unit_price numeric(12,2);
  v_comp record;
  v_prod record;
begin
  if p_items is null or jsonb_array_length(p_items) = 0 then
    raise exception 'La reserva debe tener al menos un producto o combo.';
  end if;

  insert into public.reservations (customer_id, channel, status, expires_at, notes)
  values (p_customer_id, p_channel, 'activa', p_expires_at, p_notes)
  returning id into v_res_id;

  for v_item in select * from jsonb_array_elements(p_items)
  loop
    v_item_type := v_item->>'item_type';
    v_qty := (v_item->>'quantity')::integer;
    v_unit_price := (v_item->>'unit_price')::numeric(12,2);

    if v_qty <= 0 then
      raise exception 'La cantidad debe ser mayor a 0.';
    end if;

    if v_item_type = 'product' then
      v_product_id := (v_item->>'product_id')::uuid;
      v_combo_id := null;

      select id, name, stock_physical, stock_reserved
      into v_prod
      from public.products
      where id = v_product_id
      for update;

      if not found then
        raise exception 'Producto no encontrado.';
      end if;

      if (v_prod.stock_physical - v_prod.stock_reserved) < v_qty then
        raise exception 'Stock disponible insuficiente para % (disponible: %, solicitado: %).',
          v_prod.name, (v_prod.stock_physical - v_prod.stock_reserved), v_qty;
      end if;

      update public.products
      set stock_reserved = stock_reserved + v_qty
      where id = v_product_id;

    elsif v_item_type = 'combo' then
      v_combo_id := (v_item->>'combo_id')::uuid;
      v_product_id := null;

      for v_comp in
        select ci.product_id, ci.quantity as comp_qty, p.name, p.stock_physical, p.stock_reserved
        from public.combo_items ci
        join public.products p on p.id = ci.product_id
        where ci.combo_id = v_combo_id
        for update of p
      loop
        if (v_comp.stock_physical - v_comp.stock_reserved) < (v_comp.comp_qty * v_qty) then
          raise exception 'Stock disponible insuficiente del componente % para el combo.', v_comp.name;
        end if;

        update public.products
        set stock_reserved = stock_reserved + (v_comp.comp_qty * v_qty)
        where id = v_comp.product_id;
      end loop;
    else
      raise exception 'Tipo de ítem inválido: %', v_item_type;
    end if;

    insert into public.reservation_items (reservation_id, item_type, product_id, combo_id, quantity, unit_price)
    values (v_res_id, v_item_type, v_product_id, v_combo_id, v_qty, v_unit_price);
  end loop;

  return v_res_id;
end;
$$;

-- 4.2 Cancelar Reserva (libera stock_reserved)
create or replace function public.cancel_reservation(
  p_reservation_id uuid
) returns void
language plpgsql
security invoker
as $$
declare
  v_res record;
  v_item record;
  v_comp record;
begin
  select * into v_res
  from public.reservations
  where id = p_reservation_id
  for update;

  if not found then
    raise exception 'Reserva no encontrada.';
  end if;

  if v_res.status <> 'activa' then
    raise exception 'Solo se pueden cancelar reservas activas.';
  end if;

  for v_item in
    select * from public.reservation_items where reservation_id = p_reservation_id
  loop
    if v_item.item_type = 'product' then
      update public.products
      set stock_reserved = greatest(0, stock_reserved - v_item.quantity)
      where id = v_item.product_id;
    elsif v_item.item_type = 'combo' then
      for v_comp in
        select product_id, quantity as comp_qty
        from public.combo_items
        where combo_id = v_item.combo_id
      loop
        update public.products
        set stock_reserved = greatest(0, stock_reserved - (v_comp.comp_qty * v_item.quantity))
        where id = v_comp.product_id;
      end loop;
    end if;
  end loop;

  update public.reservations
  set status = 'cancelada'
  where id = p_reservation_id;
end;
$$;

-- 4.3 Crear Venta (directa o convirtiendo una reserva activa)
create or replace function public.create_sale(
  p_customer_id uuid,
  p_channel text,
  p_payment_mode text,
  p_initial_payment numeric,
  p_payment_method text,
  p_installments jsonb,
  p_notes text,
  p_items jsonb,
  p_reservation_id uuid default null
) returns uuid
language plpgsql
security invoker
as $$
declare
  v_sale_id uuid;
  v_total numeric(12,2) := 0;
  v_paid numeric(12,2) := 0;
  v_status text;
  v_item jsonb;
  v_item_type text;
  v_product_id uuid;
  v_combo_id uuid;
  v_qty integer;
  v_unit_price numeric(12,2);
  v_subtotal numeric(12,2);
  v_prod record;
  v_comp record;
  v_inst jsonb;
  v_inst_idx integer := 0;
  v_res record;
  v_res_item record;
begin
  if p_items is null or jsonb_array_length(p_items) = 0 then
    raise exception 'La venta debe tener al menos un producto o combo.';
  end if;

  -- Si viene de una reserva, liberamos lo reservado y descontamos físico
  if p_reservation_id is not null then
    select * into v_res
    from public.reservations
    where id = p_reservation_id
    for update;

    if not found or v_res.status <> 'activa' then
      raise exception 'La reserva no existe o no está activa.';
    end if;

    for v_res_item in
      select * from public.reservation_items where reservation_id = p_reservation_id
    loop
      if v_res_item.item_type = 'product' then
        update public.products
        set stock_reserved = stock_reserved - v_res_item.quantity,
            stock_physical = stock_physical - v_res_item.quantity
        where id = v_res_item.product_id;
      elsif v_res_item.item_type = 'combo' then
        for v_comp in
          select product_id, quantity as comp_qty
          from public.combo_items
          where combo_id = v_res_item.combo_id
        loop
          update public.products
          set stock_reserved = stock_reserved - (v_comp.comp_qty * v_res_item.quantity),
              stock_physical = stock_physical - (v_comp.comp_qty * v_res_item.quantity)
          where id = v_comp.product_id;
        end loop;
      end if;
    end loop;

    update public.reservations set status = 'convertida' where id = p_reservation_id;
  end if;

  -- Calcular total y validar/descontar stock si no vino de reserva
  for v_item in select * from jsonb_array_elements(p_items)
  loop
    v_item_type := v_item->>'item_type';
    v_qty := (v_item->>'quantity')::integer;
    v_unit_price := (v_item->>'unit_price')::numeric(12,2);
    v_subtotal := round(v_qty * v_unit_price, 2);
    v_total := v_total + v_subtotal;

    if p_reservation_id is null then
      if v_item_type = 'product' then
        v_product_id := (v_item->>'product_id')::uuid;
        select id, name, stock_physical, stock_reserved
        into v_prod
        from public.products
        where id = v_product_id
        for update;

        if not found then
          raise exception 'Producto no encontrado.';
        end if;

        if (v_prod.stock_physical - v_prod.stock_reserved) < v_qty then
          raise exception 'Stock disponible insuficiente para % (disponible: %, solicitado: %).',
            v_prod.name, (v_prod.stock_physical - v_prod.stock_reserved), v_qty;
        end if;

        update public.products
        set stock_physical = stock_physical - v_qty
        where id = v_product_id;

      elsif v_item_type = 'combo' then
        v_combo_id := (v_item->>'combo_id')::uuid;
        for v_comp in
          select ci.product_id, ci.quantity as comp_qty, p.name, p.stock_physical, p.stock_reserved
          from public.combo_items ci
          join public.products p on p.id = ci.product_id
          where ci.combo_id = v_combo_id
          for update of p
        loop
          if (v_comp.stock_physical - v_comp.stock_reserved) < (v_comp.comp_qty * v_qty) then
            raise exception 'Stock disponible insuficiente del componente % para el combo.', v_comp.name;
          end if;

          update public.products
          set stock_physical = stock_physical - (v_comp.comp_qty * v_qty)
          where id = v_comp.product_id;
        end loop;
      end if;
    end if;
  end loop;

  -- Determinar pago inicial y estado
  if p_payment_mode = 'contado' then
    v_paid := v_total;
    v_status := 'pagada';
  elsif p_payment_mode = 'inicial_y_cuotas' then
    v_paid := coalesce(p_initial_payment, 0);
    if v_paid <= 0 or v_paid >= v_total then
      raise exception 'En pago inicial + cuotas, la entrega inicial debe ser mayor a 0 y menor al total.';
    end if;
    v_status := 'parcial';
  elsif p_payment_mode = 'fiado_sin_inicial' then
    v_paid := 0;
    v_status := 'pendiente';
  else
    raise exception 'Modalidad de pago inválida: %', p_payment_mode;
  end if;

  insert into public.sales (
    customer_id, channel, payment_mode, total_amount, paid_amount, status, notes, reservation_id
  )
  values (
    p_customer_id, p_channel, p_payment_mode, v_total, v_paid, v_status, p_notes, p_reservation_id
  )
  returning id into v_sale_id;

  -- Insertar ítems de la venta
  for v_item in select * from jsonb_array_elements(p_items)
  loop
    v_item_type := v_item->>'item_type';
    v_qty := (v_item->>'quantity')::integer;
    v_unit_price := (v_item->>'unit_price')::numeric(12,2);
    v_subtotal := round(v_qty * v_unit_price, 2);

    insert into public.sale_items (sale_id, item_type, product_id, combo_id, quantity, unit_price, subtotal)
    values (
      v_sale_id,
      v_item_type,
      case when v_item_type = 'product' then (v_item->>'product_id')::uuid else null end,
      case when v_item_type = 'combo' then (v_item->>'combo_id')::uuid else null end,
      v_qty,
      v_unit_price,
      v_subtotal
    );
  end loop;

  -- Registrar pago inicial si corresponde
  if v_paid > 0 then
    insert into public.payments (sale_id, amount, payment_method, notes)
    values (
      v_sale_id,
      v_paid,
      coalesce(nullif(p_payment_method, ''), 'efectivo'),
      case when p_payment_mode = 'contado' then 'Pago contado' else 'Entrega inicial' end
    );
  end if;

  -- Registrar cuotas / compromisos de cobro
  if p_installments is not null and jsonb_array_length(p_installments) > 0 then
    for v_inst in select * from jsonb_array_elements(p_installments)
    loop
      v_inst_idx := v_inst_idx + 1;
      insert into public.installments (sale_id, installment_number, due_date, amount_due)
      values (
        v_sale_id,
        v_inst_idx,
        (v_inst->>'due_date')::date,
        (v_inst->>'amount_due')::numeric(12,2)
      );
    end loop;
  end if;

  return v_sale_id;
end;
$$;

-- 4.4 Registrar Cobro / Pago de Cuota
create or replace function public.register_payment(
  p_sale_id uuid,
  p_amount numeric,
  p_payment_method text default 'efectivo',
  p_installment_id uuid default null,
  p_notes text default null
) returns void
language plpgsql
security invoker
as $$
declare
  v_sale record;
  v_remaining numeric(12,2);
  v_inst record;
  v_apply numeric(12,2);
begin
  if p_amount <= 0 then
    raise exception 'El monto del pago debe ser mayor a 0.';
  end if;

  select * into v_sale
  from public.sales
  where id = p_sale_id
  for update;

  if not found then
    raise exception 'Venta no encontrada.';
  end if;

  if v_sale.paid_amount + p_amount > v_sale.total_amount then
    raise exception 'El pago supera el saldo pendiente de la venta.';
  end if;

  insert into public.payments (sale_id, installment_id, amount, payment_method, notes)
  values (p_sale_id, p_installment_id, p_amount, coalesce(nullif(p_payment_method, ''), 'efectivo'), p_notes);

  v_remaining := p_amount;

  if p_installment_id is not null then
    select * into v_inst
    from public.installments
    where id = p_installment_id and sale_id = p_sale_id
    for update;

    if found then
      v_apply := least(v_remaining, v_inst.amount_due - v_inst.amount_paid);
      if v_apply > 0 then
        update public.installments
        set amount_paid = amount_paid + v_apply,
            status = case when (amount_paid + v_apply) >= amount_due then 'pagada' else 'parcial' end
        where id = v_inst.id;
        v_remaining := v_remaining - v_apply;
      end if;
    end if;
  end if;

  -- Si queda remanente (o no se especificó cuota), imputar a cuotas pendientes por vencimiento
  if v_remaining > 0 then
    for v_inst in
      select * from public.installments
      where sale_id = p_sale_id and status <> 'pagada'
      order by due_date asc, installment_number asc
      for update
    loop
      exit when v_remaining <= 0;
      v_apply := least(v_remaining, v_inst.amount_due - v_inst.amount_paid);
      if v_apply > 0 then
        update public.installments
        set amount_paid = amount_paid + v_apply,
            status = case when (amount_paid + v_apply) >= amount_due then 'pagada' else 'parcial' end
        where id = v_inst.id;
        v_remaining := v_remaining - v_apply;
      end if;
    end loop;
  end if;

  update public.sales
  set paid_amount = paid_amount + p_amount,
      status = case when (paid_amount + p_amount) >= total_amount then 'pagada' else 'parcial' end
  where id = p_sale_id;
end;
$$;
