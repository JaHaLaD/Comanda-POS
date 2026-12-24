# Comanda

POS y ERP gastronómico como aplicación web progresiva: mesas, comandas por estación, cobro dividido, caja, inventario y reservas. Fase 1.

Vite · React · TypeScript · Tailwind CSS · Lucide · Zustand. Funciona sin conexión y guarda todo en el dispositivo.

## Empezar

```bash
npm install
npm run dev        # http://localhost:5173/Comanda-POS/, también visible desde la red local
npm test           # reglas de negocio
npm run build      # compila a dist/
npm run preview    # sirve dist/ con la PWA activa
```

La instalación como app y el uso sin conexión requieren HTTPS (o `localhost`).

## Publicación

Cada cambio en `main` corre las pruebas, compila y publica en https://jahalad.github.io/Comanda-POS/ (`.github/workflows/pages.yml`). Requiere Settings → Pages → Source: **GitHub Actions**.

Si cambia el nombre del repositorio o se usa un dominio propio, hay que ajustar `base` en `vite.config.ts`.

## Datos de prueba

Todos los PIN son `123456`.

| ID | Persona | Perfil |
|---|---|---|
| #01 | Rosa Fuentes | Administrador/Dueño |
| #02 | Marcelo Díaz | Encargado/Supervisor |
| #03 | Carolina Soto | Cajero |
| #04 | Diego Muñoz | Garzón |
| #05 | Valentina Rojas | Garzón |
| #06 | Ignacio Pérez | Barra/Cocina |

El primer arranque deja mesas en los cuatro estados. Para volver a ese punto: Configuración → Restablecer datos de prueba.

## Estructura

```
src/domain/     Reglas puras y probadas: cuentas, dinero, promociones, stock, mesas, permisos
src/store/      Estado persistente y acciones; seed.ts tiene los datos de prueba
src/ui/         Componentes base, PIN, autorizaciones y avisos
src/layout/     Encabezado, navegación y lista de módulos
src/features/   Una carpeta por módulo
```

Las acciones sensibles piden una autorización de un solo uso (`pedirAutorizacion`) y el store la valida antes de aplicar el cambio, no solo la interfaz.

## Reglas que conviene conocer

- **Compartidos.** Se dividen entre quienes están en la mesa. Con el primer pago ese reparto queda fijo, para que nadie que ya pagó vuelva a deber.
- **Anulaciones.** Si la estación no ha empezado el plato, los insumos vuelven a bodega. Si ya lo empezó, quedan como merma.
- **2x1.** Se cuenta por comanda enviada y sumando comensales. Los extras no se regalan.
- **Descuentos.** Se aplican a lo pedido hasta ese momento, no a lo que se agregue después.
- **Efectivo.** Aplica la ley de redondeo a la decena.
- **Jornada.** Lo cobrado antes de la hora de corte suma al día anterior.

- **Comandas.** Un ticket por estación, en 40 columnas (80 mm). `src/domain/ticket.ts` define el formato; la pantalla de Producción y el papel usan los mismos datos.
- **Mensajes a estación.** Solo se habilitan las estaciones con productos nuevos en el pedido. Se guardan en la cuenta hasta enviar o cobrar.
- **Venta rápida.** No abre mesa: la comanda sale al pagar, dividida por estación.
- **Imprimir al enviar.** Es una preferencia de cada equipo (Configuración → Este equipo), no del local.

## Pasar a Supabase

`src/store/almacen.ts` es el único punto que toca `localStorage`. Los arreglos de `Datos` (`src/domain/types.ts`) ya están normalizados por `id` y con fechas ISO, uno por futura tabla.

Reemplazar `almacen` basta para respaldar el estado en la nube. Para que varios dispositivos trabajen a la vez, las acciones del store deben escribir por fila y escuchar Realtime.

## Límites de esta fase

- **Un dispositivo, una base de datos.** Las pestañas del mismo navegador se sincronizan; dos tablets distintas, no.
- **SII.** La opción deja las boletas en cola, pero no se emite nada hasta conectar un proveedor certificado.
- **PIN.** Se guardan con hash y sal, y se bloquean 30 s tras cinco fallos. Aun así, quien tenga acceso al navegador puede leer o alterar los datos: la seguridad real llega con el servidor.
- **Impresión.** Usa el diálogo del navegador, que pide confirmar cada vez; no hay conexión directa con impresoras térmicas.
