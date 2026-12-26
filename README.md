# Comanda

POS y ERP gastronómico como aplicación web progresiva: mesas, comandas por estación, cobro dividido, caja, inventario, compras y reservas.

Vite · React · TypeScript · Tailwind CSS · Lucide · Zustand. Hay dos versiones: la de un solo equipo, que guarda todo en el dispositivo, y Comanda Servidor, que une a los equipos del local por su propia red. Ninguna necesita internet para trabajar ni servicios de terceros.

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
- **Para quién es cada producto.** En una mesa con dos o más personas, tocar un producto pregunta «¿Para quién?»: una persona, para compartir o para varios (una línea por persona, todas o ninguna según el stock). Fijar a alguien arriba evita la pregunta hasta soltarlo o enviar.
- **Rendimiento.** El stock y el costo siempre se guardan en producto limpio: 10 kg de palta al 65% entran como 6,5 kg. Las recetas pueden usar medidas propias del insumo (cucharada, shot); si cambia lo que pesa una, cambian las recetas (`domain/insumos.ts`).
- **Costo.** Cada compra lo promedia con lo que queda en bodega, sin IVA salvo en boletas.
- **Compras.** Nada entra a bodega hasta que una persona marca cada línea como contada y confirma (`confirmarCompra` lo exige, no solo la pantalla). Si llega menos de lo facturado entra lo real y la compra queda por reclamar. El id sale del proveedor y número, así la misma factura no suma dos veces aunque se ingrese en dos equipos.
- **Leer facturas.** XML y PDF digital se leen en el equipo (`nube/lector.ts`, `domain/factura.ts`). Las fotos se limpian en el equipo (`lib/foto.ts`) y las lee el PC con Tesseract, sin internet (`servidor/lector.ts`); no se guardan. En la versión de un equipo las fotos se ingresan a mano.
- **Alertas de inventario.** Campana fija para quien gestiona inventario. Lo que queda de cada lote es una estimación: supone que se usa primero lo que vence antes.
- **Conteos.** Una diferencia sobre la tolerancia exige motivo y queda marcada.
- **Efectivo.** Aplica la ley de redondeo a la decena.
- **Jornada.** Lo cobrado antes de la hora de corte suma al día anterior.

- **Comandas.** Un ticket por estación, en 40 columnas (80 mm). `src/domain/ticket.ts` define el formato; la pantalla de Producción y el papel usan los mismos datos.
- **Mensajes a estación.** Solo se habilitan las estaciones con productos nuevos en el pedido. Se guardan en la cuenta hasta enviar o cobrar.
- **Venta rápida.** No abre mesa: la comanda sale al pagar, dividida por estación.
- **Colores por espera.** Cada estación define desde qué minuto su comanda pasa a naranjo y a rojo (`domain/tiempos.ts`, Configuración → Estaciones).
- **Imprimir al enviar.** Es una preferencia de cada equipo (Configuración → Impresión), no del local.

## Comanda Servidor (red del local)

Un PC del local guarda los datos y sirve la app a los demás equipos, sin internet.

```bash
npm run build:local
npm run servidor -- --datos C:\Comanda   # agrega --solo-este-pc para no atender a la red
```

- **Código.** `servidor/nucleo.ts` tiene los datos y las reglas (SQLite incluido en Node, cada venta se fuerza al disco); `servidor/http.ts`, la entrada por la red; `src/nube/local.ts`, el lado de la app. Compilada así, la app no usa ningún servicio externo.
- **Equipos.** Sin la llave de un equipo aprobado solo se puede descargar la app y probar un código (8 caracteres, un uso, 10 minutos). La llave va en una cookie `HttpOnly`; el servidor guarda su huella. Quitar un equipo lo corta al momento y borra sus datos cuando se conecta.
- **Firmas.** Un equipo solo puede enviar cambios a nombre de quien escribió su PIN en él.
- **Cifrado.** `servidor/certificados.ts` crea la autoridad del local (`autoridad.pem`, secreta), que solo puede firmar direcciones de redes privadas. Los demás equipos la instalan una vez y entran por `https://IP:7443`. Por `http://IP:7080` otro equipo solo recibe el certificado, y solo mientras haya un código vigente; el propio PC usa `http://localhost:7080`.
- **Reglas de dinero.** `servidor/reglas.ts` exige otra vez permisos y aprobaciones: cobrar, descontar, anular, retirar, editar el plano y cerrar con saldo.
- **Dirección fija.** El navegador guarda datos y llave por dirección: si cambia la IP del PC, hay que autorizar los equipos de nuevo. Conviene reservarla en el router.
- **Registro.** Ingresos, equipos e intentos rechazados, en Configuración → Registro de accesos.
- **Instalador de Windows.** `npm run build:local && instalador/armar.sh` crea `dist-instalador/ComandaInstalador.exe` (requiere `makensis`). El flujo «Instalador de Windows» lo arma y lo prueba en un Windows real con `instalador/probar.ps1`. Instala el programa en `Program Files\Comanda` y los datos en `ProgramData\Comanda`; el servidor corre desde el arranque como tarea programada con la cuenta sin privilegios LOCAL SERVICE, y vuelve solo en menos de un minuto si se cae. Desinstalar conserva los datos. El archivo no está firmado: Windows advierte al abrirlo.
- **Respaldos.** Uno al día, cifrado (AES-256-GCM), en `ProgramData\Comanda\respaldos` y en cada unidad que tenga una carpeta `ComandaRespaldos`. Se abren solo con la clave de recuperación (Configuración → Respaldos) y se cargan en un servidor recién instalado.
- **Impresión.** El equipo con «Imprimir las comandas de todos los equipos» saca en papel lo que llega de los demás. `Comanda.exe` abre Edge con `--kiosk-printing`: imprime en la impresora predeterminada, sin preguntar.
- **Notificaciones.** `src/domain/avisos.ts` decide qué se avisa, cuándo y a quién; las reglas están en Configuración → Notificaciones y cada equipo elige su sonido (`src/avisos`). En el navegador avisa con la página abierta y la pantalla encendida. El servidor calcula lo mismo y lo manda por `/api/avisos` a la app de Android, que sigue escuchando con la pantalla bloqueada hasta que termina el turno.
- **App de Android.** `android/` es una ventana de Comanda más un servicio que escucha; se arma sin Gradle con `android/armar.sh` y viaja sin firmar en el instalador. Al descargarla desde Configuración → Notificaciones, `servidor/apk.ts` le pone el certificado y la dirección del local y la firma con la llave de ese PC (`firma-app.pem`): solo confía en ese servidor y no hay que instalar el certificado en el teléfono. `android/probar.sh` la prueba en un Android emulado. Si se pierde la llave, hay que desinstalarla y descargarla de nuevo.
- **Sin acceso.** «Código de emergencia», en el menú Inicio, crea un código si ningún equipo puede entrar.
- **Modo práctica.** `servidor/practica.ts` copia el local a `practica.db`, con otra identidad, y todos los equipos trabajan ahí hasta terminarla (24 h como máximo). Cada envío lleva `p_local`: si no es el del momento, el servidor responde 409 y el equipo guarda lo suyo. Así nada real entra en la práctica ni al revés.
- **Empezar de cero.** Borra ventas y conserva lo demás. Cambia la identidad del local, para que ningún equipo reenvíe lo borrado.
- **Con qué carta parte un local.** `domain/plantillas` ofrece local vacío, carta de ejemplo y Vía Veneto Shopería (extraída de su carta digital pública). Se elige al crear el local o después en Configuración → Cargar carta y datos, que reemplaza todo con una copia previa.
- **Horario de venta.** Un producto puede venderse solo ciertos días y horas (`horario`). Fuera de eso no se agrega; lo anotado a tiempo se puede enviar hasta 15 minutos después. Las ventas de apps no se bloquean.
- **Planilla de Excel.** En el mismo lugar se descarga la carta, el inventario y las mesas, y se vuelven a cargar editadas. `domain/planilla.ts` compara por nombre, muestra qué cambia y qué filas tienen errores, y nunca borra. Las recetas y costos van en otro archivo (`domain/recetas.ts`): un producto se carga solo si su receta está completa y con precios, para no mostrar márgenes falsos; `plantillas/viaVenetoRecetas.ts` trae los ingredientes de la carta de Vía Veneto. `lib/xlsx.ts` lee y escribe el archivo dentro del equipo.
- **Traspaso.** Configuración → Respaldos → «Traer datos de la versión anterior» carga el archivo de «Descargar respaldo» (`domain/traspaso.ts`, `traspasar` en `servidor/nucleo.ts`). Guarda antes una copia cifrada, avisa si hay cuentas abiertas y no toca los PIN: si el número de una persona ya es de otra con PIN, recibe uno nuevo y sus ventas la siguen.

### Datos compartidos

- **Movimientos.** Toda acción pasa por `set` en `src/store/index.ts`, que anota qué cambió (`src/domain/movimientos.ts`) en la misma escritura que los datos. `src/nube/sincronizar.ts` los envía en orden; el servidor reconoce cada uno por su id y no lo aplica dos veces. El stock viaja como sumas y restas.
- **En vivo.** Cada equipo escucha `/api/vivo`, que avisa cuando hay novedades, y las pide al momento. Sin esa señal revisa cada 20 s; con ella, cada 60 s como seguro.
- **Sin el PC.** Entra o aprueba quien ya usó su PIN en ese equipo durante el turno (máximo 12 h). Lo aprobado queda «por revisar» en Autorizaciones.
- **Choques.** Se conservan ambos pagos y Caja avisa; dos cuentas en una mesa se muestran y se pueden juntar; un pedido tardío reabre la cuenta; enviar o anular dos veces lo mismo vale una. Lo rechazado queda a la vista en Configuración → Servidor y equipos.
- **Operación 100% Local.** Es de cada equipo: anota todo sin enviar ni recibir, y al apagarla lo envía. El PIN se sigue validando en el servidor si responde.
- **Cierre.** Al cerrar la caja se guarda un reporte que ya no cambia: arqueo, medios de pago, propinas, productos vendidos e inventario por reponer. Sale uno por jornada o por caja, según Configuración. El servidor rechaza modificarlo o cerrar dos veces la misma caja.
- **Reparto.** La columna de cada pedido sale de lo que marca cocina. Al despachar se crea una salida con el vuelto que lleva el repartidor; al rendir se cobran los pedidos entregados y el servidor comprueba que lo pagado calce. El envío va aparte del consumo.
- **Apps externas.** Se anotan a mano. Suman a la venta con el medio «App externa» y nunca al efectivo.
- **Clientes.** No hay agenda: la ficha sale de sus pedidos, se pide al servidor de a un teléfono y exige permiso. Se puede borrar en Configuración → Delivery, retiro y apps; los respaldos anteriores la conservan hasta reemplazarse.
- **Estadísticas.** Las suma el servidor cuenta por cuenta (`src/domain/estadisticas.ts`) y solo las recibe quien puede configurar. El contexto de cada jornada (`dias`: clima, temperatura, eventos) se anota al cerrar la caja o después; feriados de Chile y quincena salen de la fecha. El margen es sin IVA, con el costo guardado en cada venta y la comisión de la app descontada.
- **Historial.** Los equipos guardan 8 días de cuentas cerradas y 31 de cajas, reportes de cierre y autorizaciones; el resto queda en el servidor.

## Límites de esta fase

- **Versión de un solo equipo.** Las pestañas del mismo navegador se sincronizan; dos tablets distintas, no. Para eso está Comanda Servidor.
- **SII.** La opción deja las boletas en cola, pero no se emite nada hasta conectar un proveedor certificado.
- **Datos en el navegador.** Cada equipo guarda una copia de lo reciente: quien tenga acceso al celular desbloqueado puede leerla.
- **Impresión.** Usa el diálogo del navegador, que pide confirmar cada vez; no hay conexión directa con impresoras térmicas.
