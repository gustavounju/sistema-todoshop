# Especificación: Catálogo, Precios, Stock en Vivo y Reservas (`catalog-and-stock`)

## 1. Productos (Juguetes)
Cada producto individual representa un artículo físico en inventario.

### Entidad `Product`
- `id`: UUID
- `name`: string (obligatorio, ej. "Auto a control remoto")
- `sku` / `barcode`: string (opcional)
- `cost_price`: decimal >= 0 (costo base de compra)
- `freight_cost`: decimal >= 0 (costo de flete por unidad, default `0`)
- `real_cost`: decimal calculado = `cost_price + freight_cost` (costo real total)
- `presencial_price`: decimal >= 0 (precio presencial: basado en costo real + ganancia, sin impuestos ni comisiones)
- `online_price`: decimal >= 0 (precio online cargado **manualmente** contemplando retenciones de Mercado Pago, tarjeta y envío)
- `stock_physical`: integer >= 0 (cantidad física real en mano/depósito)
- `stock_reserved`: integer >= 0 (cantidad comprometida en reservas activas)
- `stock_available`: integer calculado = `stock_physical - stock_reserved` (stock libre para vender o reservar)
- `min_stock_alert`: integer >= 0 (umbral opcional para alerta de reposición)
- `active`: boolean (default `true`)

### Requisitos e Invariantes
- **REQ-CAT-01 (Doble precio):** Todo producto debe almacenar `presencial_price` y `online_price` de forma independiente. El precio online (web) se ingresa manualmente.
- **REQ-CAT-02 (Alta y carga inicial de producto):** El sistema debe permitir crear un producto cargando en el mismo flujo su nombre, costo base, **flete** (opcional, default `0`), **stock inicial** (`stock_physical`), **precio presencial** (`presencial_price`) y **precio web/online** (`online_price`).
- **REQ-CAT-03 (Costo real con flete):** El costo real de cada producto se calcula como `cost_price + freight_cost` y se muestra en vivo al crear/editar el producto y en el listado de stock como referencia para definir los precios de venta.
- **REQ-CAT-04 (Ingreso de mercadería / ajuste de stock):** Debe permitir sumar unidades al `stock_physical` de un producto existente (reposición de compra) o realizar ajustes manuales de inventario.
- **REQ-CAT-05 (Stock en vivo):** `stock_available` siempre debe reflejar `stock_physical - stock_reserved` en tiempo real tras cada alta, reposición, venta, reserva, cancelación o ajuste manual de inventario.
- **INV-CAT-01:** `stock_reserved` nunca puede ser negativo ni mayor que `stock_physical` (`0 <= stock_reserved <= stock_physical`).
- **INV-CAT-02:** No se permite vender ni reservar más unidades que `stock_available`.

---

## 2. Combos
Un combo agrupa 2 o más productos individuales bajo un precio propio (presencial y online manual).

### Entidad `Combo` y `ComboItem`
- `Combo`: `id`, `name`, `presencial_price`, `online_price` (manual), `active`.
- `ComboItem`: `combo_id`, `product_id`, `quantity` (integer >= 1).

### Requisitos e Invariantes
- **REQ-CMB-01 (Stock dinámico de combo):** El stock disponible de un combo no se guarda manualmente ni descuenta stock al definirlo; se calcula en vivo como el mínimo de `floor(product.stock_available / item.quantity)` entre todos sus componentes, permitiendo seguir vendiendo los productos por separado.
- **REQ-CMB-02 (Descuento de componentes):** Al vender o reservar un combo (cantidad `N`), se descuenta o reserva `N * item.quantity` de cada producto componente de forma atómica.
- **REQ-CMB-03 (Edición y baja de combos):** El sistema debe permitir editar un combo (nombre, precios presencial/web y productos componentes) y eliminarlo. Si el combo ya fue utilizado en ventas o reservas históricas, se realiza baja lógica (`active = false`) para preservar el historial.

---

## 3. Reservas de Stock
Permite apartar juguetes o combos para un cliente antes de concretar la venta definitiva.

### Entidad `Reservation`
- `id`: UUID
- `customer_id`: UUID (obligatorio, vinculado a `Customer`)
- `channel`: `'presencial' | 'online'`
- `status`: `'activa' | 'convertida' | 'cancelada' | 'vencida'`
- `expires_at`: timestamp (opcional, fecha límite de la reserva)
- `notes`: string (opcional)
- `items`: lista de productos o combos reservados (`product_id` o `combo_id`, `quantity`, `unit_price_snapshot`).

### Flujos y Transiciones
- **Crear reserva (`activa`):** Valida que haya `stock_available` suficiente para cada ítem (incluyendo componentes de combos) e incrementa `stock_reserved` de forma atómica.
- **Convertir a venta (`activa -> convertida`):** Crea la venta correspondiente, decrementa `stock_reserved` y decrementa `stock_physical` en la misma transacción (el stock físico sale y deja de estar reservado).
- **Cancelar o vencer (`activa -> cancelada | vencida`):** Decrementa `stock_reserved`, liberando automáticamente `stock_available`.
- **INV-RES-01:** Todas las operaciones de stock (venta, reserva, conversión, cancelación) deben ejecutarse en transacciones atómicas en PostgreSQL para evitar condiciones de carrera si se opera desde más de un dispositivo.
