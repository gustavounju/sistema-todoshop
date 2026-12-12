# Proyecto: Sistema TodoShop (`sistema-todoshop`)

Sistema web de **gestión interna** para la venta de juguetes (presencial y online), con control de stock en vivo, reservas, armado de combos, doble lista de precios y seguimiento de cobranzas/cuotas.

## Metodología: Spec-Driven Development (SDD)
Todo desarrollo parte de las especificaciones en `openspec/specs/`. Ninguna funcionalidad se implementa sin su especificación y criterios de aceptación definidos.

## Stack Tecnológico (100% Gratuito)
- **Frontend & Backend (Full-stack):** Next.js (App Router, TypeScript, Tailwind CSS) — Mobile-first + PWA.
- **Base de Datos y Autenticación:** Supabase (PostgreSQL Free Tier hasta 500 MB + Supabase Auth).
- **Hosting / Deploy:** Vercel (Plan Hobby gratuito, HTTPS automático, accesible desde cualquier lugar).

## Módulos del Sistema
1. [`catalog-and-stock`](specs/catalog-and-stock/spec.md): Productos, combos, precios (presencial y online manual), stock en vivo y reservas.
2. [`sales-and-collections`](specs/sales-and-collections/spec.md): Clientes, ventas (presencial/online), modalidades de pago (contado, entrega inicial + cuotas, fiado sin pago inicial) y recordatorios de cobro.
3. [`auth-and-mobile`](specs/auth-and-mobile/spec.md): Acceso seguro para el dueño, diseño móvil para usar en la calle o trabajo, y soporte PWA.
