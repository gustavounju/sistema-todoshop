# Especificación: Caja, Cobros Realizados y Ganancias (`finance-and-profit`)

## 1. Objetivo
Permitir al dueño consultar en cualquier momento **cuánto dinero ya cobró efectivamente** y **cuál fue su ganancia real** considerando el costo base + flete de cada producto (individual o en combo).

## 2. Requisitos

### REQ-FIN-01 (Dinero ya cobrado / Caja)
- El sistema debe calcular el total de dinero efectivamente cobrado sumando los registros de `payments.amount` (ventas al contado, entregas iniciales y cuotas cobradas).
- Debe permitir filtrar por período: **Hoy**, **Últimos 7 días**, **Este mes** y **Todo**.
- Debe mostrar el desglose del dinero cobrado por medio de pago (`efectivo`, `transferencia`, `mercado_pago`, `tarjeta`) y el detalle de los cobros recibidos.

### REQ-FIN-02 (Costo real y Ganancia)
- El costo real de cada ítem vendido se calcula usando `cost_price + freight_cost` de cada producto:
  - **Producto individual:** `(product.cost_price + product.freight_cost) * sale_item.quantity`.
  - **Combo:** `sum((comp.cost_price + comp.freight_cost) * comp.quantity) * sale_item.quantity`.
- Para el período seleccionado, el sistema debe mostrar:
  - **Total Vendido:** suma de `sales.total_amount` (excluyendo ventas anuladas).
  - **Costo Real de Mercadería:** suma del costo real de todos los ítems vendidos.
  - **Ganancia:** `Total Vendido - Costo Real` (con porcentaje de margen sobre lo vendido).
  - **Detalle por venta:** cliente, canal (`presencial` / `online`), vendido, costo real, ganancia y saldo cobrado/pendiente.

### REQ-FIN-03 (Acceso rápido)
- La vista debe estar accesible desde la barra de navegación principal bajo la pestaña **Caja** (`/caja`).
