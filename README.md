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
- **Descuentos.** Se aplican a lo pedido hasta ese momento, no a lo que se agregue después. La pre-cuenta muestra cada rebaja bajo su producto; las de toda la cuenta van al final (`descuentoCuenta` en la línea).
- **Unir mesas por capacidad.** Cada mesa del plano define sus sillas y cuántas mesas la forman. Al superar la capacidad se ofrecen vecinas libres de la misma zona (`domain/union.ts`). El préstamo se guarda en la cuenta y termina al cerrarla. Caben las sillas propias, las prestadas y los puestos extra de las cabeceras (2, configurable).
- **Ver pedido.** Agrupa por estado (por enviar, listo, en preparación, entregado) o por persona. Lo entregado se pliega mientras hay algo nuevo (`features/pedido/Carrito.tsx`).
- **Mover unidades.** Se elige cuántas pasan a otra persona, también si ya se enviaron. La comanda no cambia: las líneas separadas recuerdan su origen (`separadaDe`), y el servidor exige que unidades, precio, rebajas y stock sumen lo mismo que antes.
- **Colores de comensales.** Se asignan al azar, sin repetir mientras alcancen los 12, y viajan con la cuenta (`domain/colores.ts`).
- **Efectivo.** Aplica la ley de redondeo a la decena.
- **Jornada.** Lo cobrado antes de la hora de corte suma al día anterior.

- **Comandas.** Un ticket por estación, en 40 columnas (80 mm). `src/domain/ticket.ts` define el formato; la pantalla de Producción y el papel usan los mismos datos.
- **Mensajes a estación.** Solo se habilitan las estaciones con productos nuevos en el pedido. Se guardan en la cuenta hasta enviar o cobrar.
- **Venta rápida.** No abre mesa: la comanda sale al pagar, dividida por estación.
- **Imprimir al enviar.** Es una preferencia de cada equipo (Configuración → Impresión), no del local.

## Comanda Servidor (red del local)

Reemplazará a Supabase: un PC del local guarda los datos y sirve la app a los demás equipos, sin internet.

```bash
npm run build:local
npm run servidor -- --datos C:\Comanda   # agrega --solo-este-pc para no atender a la red
```

- **Código.** `servidor/nucleo.ts` tiene los datos y las reglas (SQLite incluido en Node, cada venta se fuerza al disco); `servidor/http.ts`, la entrada por la red; `src/nube/local.ts`, el lado de la app. Compilada así, la app no contiene Supabase.
- **Equipos.** Sin la llave de un equipo aprobado solo se puede descargar la app y probar un código (8 caracteres, un uso, 10 minutos). La llave va en una cookie `HttpOnly`; el servidor guarda su huella. Quitar un equipo lo corta al momento y borra sus datos cuando se conecta.
- **Firmas.** Un equipo solo puede enviar cambios a nombre de quien escribió su PIN en él.
- **Cifrado.** `servidor/certificados.ts` crea la autoridad del local (`autoridad.pem`, secreta), que solo puede firmar direcciones de redes privadas. Los demás equipos la instalan una vez y entran por `https://IP:7443`. Por `http://IP:7080` otro equipo solo recibe el certificado, y solo mientras haya un código vigente; el propio PC usa `http://localhost:7080`.
- **Reglas de dinero.** `servidor/reglas.ts` exige otra vez permisos y aprobaciones: cobrar, descontar, anular, retirar, editar el plano y cerrar con saldo.
- **Dirección fija.** El navegador guarda datos y llave por dirección: si cambia la IP del PC, hay que autorizar los equipos de nuevo. Conviene reservarla en el router.
- **Registro.** Ingresos, equipos e intentos rechazados, en Configuración → Registro de accesos.
- **Instalador de Windows.** `npm run build:local && instalador/armar.sh` crea `dist-instalador/ComandaInstalador.exe` (requiere `makensis`). El flujo «Instalador de Windows» lo arma y lo prueba en un Windows real con `instalador/probar.ps1`. Instala el programa en `Program Files\Comanda` y los datos en `ProgramData\Comanda`; el servidor corre desde el arranque como tarea programada con la cuenta sin privilegios LOCAL SERVICE, y vuelve solo en menos de un minuto si se cae. Desinstalar conserva los datos. El archivo no está firmado: Windows advierte al abrirlo.
- **Respaldos.** Uno al día, cifrado (AES-256-GCM), en `ProgramData\Comanda\respaldos` y en cada unidad que tenga una carpeta `ComandaRespaldos`. Se abren solo con la clave de recuperación (Configuración → Respaldos) y se cargan en un servidor recién instalado.
- **Impresión.** El equipo con «Imprimir las comandas de todos los equipos» saca en papel lo que llega de los demás. `Comanda.exe` abre Edge con `--kiosk-printing`: imprime en la impresora predeterminada, sin preguntar.
- **Sin acceso.** «Código de emergencia», en el menú Inicio, crea un código si ningún equipo puede entrar.
- **Pendiente.** Traspaso de datos desde Supabase.
- **Misma regla en dos lugares.** Mientras exista Supabase, `servidor/nucleo.ts` y `supabase/*.sql` deben cambiar juntos.

## Nube (Supabase)

`supabase/01_base.sql` crea las tablas, la seguridad y las funciones. Se pega completo en el SQL Editor, después de crear la cuenta de los equipos en Authentication → Users, y se puede ejecutar más de una vez. Después se ejecuta igual `supabase/02_sincronizar.sql`, que comparte mesas, pedidos, carta y caja.

- **Vincular.** Configuración → Nube, con la cuenta de los equipos. La primera vez crea el local; el resto del equipo queda sin PIN hasta que se le asigne.
- **PIN.** Con el equipo vinculado los valida el servidor (bcrypt, bloqueo creciente cada cinco fallos). Los hash viven en el esquema `privado`, que la API no publica.
- **Escritura.** Nadie escribe directo en las tablas: solo las funciones, que revisan la sesión y los permisos.
- **Sin internet.** Entra o aprueba quien ya usó su PIN en ese equipo durante el turno (máximo 12 h). Lo aprobado queda «por revisar» en Autorizaciones.
- **Código.** `src/nube/equipo.ts` es la única puerta para verificar un PIN; sin vincular, usa el store local.

### Datos compartidos

- **Movimientos.** Toda acción pasa por `set` en `src/store/index.ts`, que anota qué cambió (`src/domain/movimientos.ts`) en la misma escritura que los datos. `src/nube/sincronizar.ts` los envía en orden; el servidor reconoce cada uno por su id y no lo aplica dos veces. El stock viaja como sumas y restas.
- **En vivo.** Cada equipo escucha por Supabase Realtime la tabla `pulso`, una sola fila que cambia cuando hay novedades, y las pide al momento. Sin esa señal revisa cada 20 s; con ella, cada 60 s como seguro.
- **Misma regla en dos lugares.** `aplicarEn` (TypeScript) y `privado.aplicar_en` (SQL) deben cambiar juntas.
- **Choques.** Se conservan ambos pagos y Caja avisa; dos cuentas en una mesa se muestran y se pueden juntar; un pedido tardío reabre la cuenta; enviar o anular dos veces lo mismo vale una. Lo rechazado queda a la vista en Configuración → Nube.
- **Operación 100% Local.** Es de cada equipo: anota todo sin enviar ni recibir, y al apagarla lo envía. El PIN se sigue validando en el servidor si hay internet.
- **Historial.** Los equipos guardan 8 días de cuentas cerradas y 31 de cajas y autorizaciones; el resto queda en el servidor.
- **Confianza.** El servidor revisa los permisos de quien figura en cada movimiento, pero lo hecho sin internet depende de la cuenta de los equipos: si se pierde un celular, cambia su contraseña.

`supabase/pruebas/correr.sh` prueba todo en un PostgreSQL temporal.

## Límites de esta fase

- **Un dispositivo, una base de datos.** Las pestañas del mismo navegador se sincronizan; dos tablets distintas, no.
- **SII.** La opción deja las boletas en cola, pero no se emite nada hasta conectar un proveedor certificado.
- **Datos locales.** Mesas, pedidos, carta y caja siguen en el navegador, aunque el equipo esté vinculado: quien tenga acceso al navegador puede leerlos o alterarlos.
- **Impresión.** Usa el diálogo del navegador, que pide confirmar cada vez; no hay conexión directa con impresoras térmicas.
