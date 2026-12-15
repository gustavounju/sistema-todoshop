# Especificación: Autenticación y Acceso Móvil (`auth-and-mobile`)

## 1. Seguridad y Autenticación (Acceso único del dueño)
- **REQ-AUTH-01:** Toda ruta del sistema (excepto `/login`) debe requerir sesión autenticada mediante Supabase Auth (email + contraseña).
- **REQ-AUTH-02:** La base de datos en Supabase debe tener **Row Level Security (RLS)** habilitado en todas las tablas, permitiendo lectura/escritura únicamente a usuarios autenticados.
- **REQ-AUTH-03:** El registro público de nuevos usuarios debe estar deshabilitado en Supabase para que terceros no puedan crearse cuentas.

## 2. Experiencia Móvil y PWA (Uso en la calle o trabajo)
- **REQ-MOB-01 (Mobile-First):** Todas las pantallas (stock en vivo, nueva venta, reservas, cobranzas) deben funcionar cómodamente en pantallas de 360px de ancho sin scroll horizontal.
- **REQ-MOB-02 (Navegación rápida):** Barra de navegación inferior fija en móvil con accesos directos a:
  1. **Inicio / Cobros** (recordatorios y resumen del día)
  2. **Vender** (venta rápida presencial u online)
  3. **Stock / Combos** (ver disponible en vivo y reservas)
  4. **Clientes** (historial de compras y cuenta corriente)
  5. **Caja** (dinero ya cobrado y ganancia real)
- **REQ-MOB-03 (PWA):** Incluir `manifest.json` e íconos para poder instalar la web en la pantalla de inicio del celular (Android / iOS).
- **REQ-MOB-04 (Identidad de marca):** El encabezado principal y la pantalla de inicio de sesión (`/login`) deben mostrar el logo oficial de la marca (`public/logo.png`) sobre fondo negro (`bg-black`) para asegurar el contraste.
