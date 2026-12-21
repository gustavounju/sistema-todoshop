# Especificación: Ventas, Cuotas y Recordatorios de Cobranza (`sales-and-collections`)

## 1. Clientes
Toda venta o reserva debe identificar a quién se le vendió.

### Entidad `Customer`
- `id`: UUID
- `name`: string (obligatorio)
- `phone`: string (opcional pero recomendado, ej. WhatsApp para recordatorios)
- `notes`: string (opcional, ej. referencia de trabajo/barrio)

### Requisitos e Invariantes de Clientes
- **REQ-CUS-01 (ABM de clientes):** Se debe poder crear, buscar, editar (`name`, `phone`, `notes`) y eliminar clientes desde la sección de Clientes.
- **INV-CUS-01 (Integridad al eliminar):** No se puede eliminar un cliente que tenga ventas o reservas asociadas (`ON DELETE RESTRICT`). La UI debe solicitar confirmación previa y mostrar un mensaje descriptivo si el cliente tiene historial asociado.

---

## 2. Ventas (`Sale`)
Una venta puede incluir productos individuales, combos o una mezcla de ambos.

### Entidad `Sale` y `SaleItem`
- `Sale`:
  - `id`: UUID
  - `customer_id`: UUID (obligatorio)
  - `channel`: `'presencial' | 'online'`
  - `payment_mode`: `'contado' | 'inicial_y_cuotas' | 'fiado_sin_inicial'`
  - `total_amount`: decimal >= 0 (calculado a partir de los ítems según el `channel`)
  - `paid_amount`: decimal >= 0 (suma de todos los pagos registrados)
  - `balance_due`: decimal calculado = `total_amount - paid_amount`
  - `status`: `'pagada' | 'pendiente' | 'parcial' | 'anulada'`
  - `sale_date`: timestamp
  - `notes`: string (opcional)
- `SaleItem`:
  - `id`: UUID
  - `sale_id`: UUID
  - `item_type`: `'product' | 'combo'`
  - `product_id` (nullable) / `combo_id` (nullable)
  - `quantity`: integer >= 1
  - `unit_price`: decimal >= 0 (snapshot del precio presencial u online al momento de vender)
  - `subtotal`: decimal = `quantity * unit_price`

### Requisitos por Canal y Modalidad de Pago
- **REQ-SAL-01 (Precio según canal):**
  - Si `channel == 'presencial'`, los ítems toman por defecto `presencial_price`.
  - Si `channel == 'online'`, los ítems toman por defecto `online_price` (manual).
- **REQ-SAL-02 (Precios editables y descuentos variables en cascada):**
  - Cada ítem en el carrito de venta permite editar su `unit_price` manualmente (para acuerdos o descuentos puntuales a un cliente sin modificar el precio de lista del catálogo).
  - La venta permite ingresar un **descuento general variable (%)** libre (con accesos rápidos opcionales como `0%`, `10%`, `15%`).
  - En canal `online` (o al cobrar por `transferencia`), permite ingresar un **descuento adicional por transferencia (%)** variable.
  - Los descuentos se aplican **en cascada**: primero se aplica el descuento general sobre el subtotal y sobre ese resultado se aplica el descuento adicional por transferencia (`total = subtotal * (1 - d1/100) * (1 - d2/100)`).
- **REQ-SAL-03 (Descuento de stock):** Al confirmar una venta directa, se descuenta `stock_physical` de los productos (y de los componentes si es combo) de forma atómica.
- **REQ-SAL-04 (Modalidades de pago):**
  1. `contado`: Se registra un pago por el `total_amount`. La venta nace `pagada` (`balance_due = 0`).
  2. `inicial_y_cuotas` (típico presencial): Se registra un pago inicial (`initial_payment > 0`) y el saldo restante (`total_amount - initial_payment`) se divide en `N` cuotas (`Installment`, por defecto `2`) con sus fechas de vencimiento.
  3. `fiado_sin_inicial` (sin pago inicial): `paid_amount = 0`, `balance_due = total_amount`. Arranca por defecto en **1 cuota** (un solo compromiso de pago por el total), editable si el cliente pacta varias cuotas.

---

## 3. Cuotas y Pagos (`Installment` y `Payment`)
- `Installment`:
  - `id`, `sale_id`, `installment_number` (1..N), `due_date` (fecha de vencimiento), `amount_due`, `amount_paid`, `status` (`'pendiente' | 'parcial' | 'pagada' | 'vencida'`).
- `Payment`:
  - `id`, `sale_id`, `installment_id` (nullable), `amount` (> 0), `payment_method` (`'efectivo' | 'transferencia' | 'mercado_pago' | 'tarjeta'`), `paid_at`, `notes`.

### Requisitos e Invariantes
- **REQ-PAY-01 (Registro de cobro):** Al registrar un pago contra una venta o cuota, se actualiza `amount_paid` de la cuota (o se imputa a la cuota pendiente más antigua si se paga a nivel venta) y se recalcula `paid_amount` y `status` de la venta.
- **INV-PAY-01:** La suma de pagos de una venta no puede superar `total_amount`.
- **INV-PAY-02:** Una venta pasa automáticamente a `pagada` cuando `balance_due == 0`.

---

## 4. Panel de Recordatorios ("Acordarse de cobrar")
- **REQ-COL-01 (Priorización de cobros):** El tablero principal debe mostrar de forma inmediata:
  - **Vencidos:** Cuotas o compromisos con `due_date < hoy` y saldo > 0 (destacados en rojo).
  - **Para cobrar hoy / esta semana:** Cuotas con `due_date` entre hoy y +7 días.
  - **Deuda total por cobrar:** Suma de `balance_due` de todas las ventas activas.
- **REQ-COL-02 (Acción rápida):** Desde cada tarjeta de cobro pendiente se debe poder:
  1. Registrar el cobro en 1-2 toques.
  2. Abrir WhatsApp (`wa.me/...`) con un mensaje prearmado amable recordando el saldo/cuota (si el cliente tiene teléfono cargado).
- **REQ-COL-03 (Unificación de deudas por cliente):** Todas las ventas pendientes o parciales (`balance_due > 0`) de un mismo `customer_id` deben agruparse en una **única tarjeta por persona** en el panel de recordatorios:
  - Muestra la **deuda total unificada** (`sum(balance_due)`) y se ordena por el vencimiento más próximo del cliente.
  - Si alguna de sus deudas está vencida, la tarjeta se marca como `Vencido`; si no, y alguna vence dentro de los próximos 7 días, se marca como `Esta semana`.
  - Cuando el cliente posee más de una venta pendiente, la tarjeta muestra un desglose con el vencimiento y saldo de cada venta y genera un mensaje de WhatsApp unificado con el saldo total.
  - Si una venta tiene al menos un pago registrado, se muestra visiblemente en la tarjeta el **monto y la fecha** del último pago realizado (`Último pago: $ X el YYYY-MM-DD`), junto con el total de la compra y lo pagado hasta el momento (`Total compra`, `Pagado` y `Falta`).
- **REQ-COL-04 (Cobro unificado por cliente):** Desde el modal de cobro de un cliente con múltiples ventas pendientes se debe poder:
  1. Aplicar el pago **automáticamente** imputando primero las deudas con vencimiento más próximo (con accesos rápidos para la próxima cuota o el total unificado).
  2. O elegir una **venta puntual** a la cual imputar el pago.
- **INV-COL-01:** En el cobro unificado, el monto ingresado no puede superar la deuda total pendiente del cliente, y cada imputación individual debe respetar `INV-PAY-01`.
- **REQ-COL-05 (Historial de pagos por registro):** Cada tarjeta de recordatorio de cobro debe incluir un botón **Historial** que abra un modal con el detalle cronológico (del más reciente al más antiguo) de todos los pagos registrados para las ventas pendientes de ese cliente: fecha, monto, medio de pago, nota (si existe) y referencia a la venta asociada, junto con el resumen de total pagado y saldo pendiente. Si aún no hay pagos registrados, debe mostrarse un estado vacío claro.
- **REQ-COL-06 (Edición de cuotas y vencimiento en ventas pendientes):** Desde cada tarjeta de recordatorio se debe poder editar el plan de cuotas pendientes de una venta (cantidad de cuotas y próxima fecha de vencimiento) para corregir acuerdos o reprogramar cobros, sin modificar el total de la venta ni los pagos ya registrados.
- **INV-COL-02:** Al reprogramar cuotas pendientes de una venta, se conservan intactas las cuotas ya pagadas (`status = 'pagada'`) y la suma de las nuevas cuotas pendientes debe ser exactamente igual al saldo restante (`balance_due`) de la venta.
