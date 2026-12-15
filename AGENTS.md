# Regla Obligatoria del Proyecto: Spec-Driven Development (SDD)

**SIEMPRE** aplicá la metodología **SDD (Spec-Driven Development)** en cada instrucción, cambio o pedido en este proyecto, sin esperar a que el usuario lo recuerde:

1. **Especificar primero:** Antes de modificar base de datos, lógica o interfaz, creá o actualizá la especificación correspondiente en `openspec/specs/<modulo>/spec.md` (y `openspec/project.md` si aplica) con los requisitos (`REQ-...`) e invariantes (`INV-...`).
2. **Alinear diseño y datos:** Actualizá `supabase/schema.sql` (y entregá el SQL incremental si la tabla ya existe) y los tipos en `src/lib/types.ts` según la especificación.
3. **Implementar:** Escribí o ajustá los componentes/páginas cumpliendo exactamente la especificación.
4. **Verificar:** Ejecutá `npx tsc --noEmit` y `npm run build` tras el cambio final y confirmá que pasen con código 0.

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->
