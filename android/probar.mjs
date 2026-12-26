// Instala la app en un Android de verdad (emulado), entra como garzón, bloquea la pantalla y comprueba que el aviso llega.
import { execFileSync, spawn } from 'node:child_process'
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
import { networkInterfaces, tmpdir } from 'node:os'
import { join } from 'node:path'

const PC = 'http://localhost:7080'
const fotos = process.argv[2]
mkdirSync(fotos, { recursive: true })
const adb = (...x) => execFileSync('adb', x, { encoding: 'utf8', maxBuffer: 64e6 })
const sh = (x) => adb('shell', x)
const espera = (ms) => new Promise((ok) => setTimeout(ok, ms))
let n = 0
const foto = (nombre) => writeFileSync(join(fotos, `${++n}-${nombre}.png`), execFileSync('adb', ['exec-out', 'screencap', '-p'], { maxBuffer: 64e6 }))
const ok = (v, que) => { if (!v) { try { foto('falla') } catch {} ; console.error(`FALLA · ${que}`); process.exit(1) } console.log(`ok · ${que}`) }
const hasta = async (f, que, seg = 40) => { for (let i = 0; i < seg; i++) { let v; try { v = await f() } catch {} if (v) { console.log(`ok · ${que}`); return v } await espera(1000) } try { console.error('En pantalla:', [...pantalla().matchAll(/text="([^"]+)"/g)].map((m) => m[1]).join(' | '), '\nNotificaciones:', sh('dumpsys notification --noredact').split('\n').filter((l) => /android.t(itle|ext)=/.test(l)).join('\n')) } catch {} porQue(); ok(false, que) }
/** Si Android cerró la app, aquí dice por qué. */
function porQue() {
  for (const [titulo, f] of [
    ['Cierres de la app', () => sh('dumpsys activity exit-info cl.comanda.app').split('\n').filter((l) => /timestamp|reason|description/.test(l)).slice(0, 12).join('\n')],
    ['Caídas', () => adb('logcat', '-d', '-b', 'crash').split('\n').slice(-60).join('\n')],
    ['Sistema', () => adb('logcat', '-d').split('\n').filter((l) => /cl\.comanda|lowmemorykiller|sandboxed_process|chromium|cr_/.test(l)).slice(-50).join('\n')],
  ]) try { console.error(`--- ${titulo}\n${f()}`) } catch {}
}
const pantalla = () => { sh('uiautomator dump /sdcard/v.xml >/dev/null 2>&1'); return sh('cat /sdcard/v.xml') }
/** Toca lo que diga ese texto, como lo haría una persona. */
const tocarAhora = (texto, exacto = false, ver = pantalla()) => {
  const x = [...ver.matchAll(/text="([^"]*)"[^>]*?content-desc="([^"]*)"[^>]*?bounds="\[(\d+),(\d+)\]\[(\d+),(\d+)\]"/g)].findLast((m) => [m[1], m[2]].some((t) => (exacto ? t === texto : t.includes(texto))))
  if (!x) return false
  const [a, b, c, d] = x.slice(3).map(Number)
  if (c <= a || d <= b) return false
  sh(`input tap ${(a + c) >> 1} ${(b + d) >> 1}`)
  return true
}
const tocar = (texto, exacto = false) => hasta(() => tocarAhora(texto, exacto), `toca «${texto}»`)

const datos = mkdtempSync(join(tmpdir(), 'comanda-'))
const servidor = spawn(process.execPath, ['--disable-warning=ExperimentalWarning', 'dist-local/servidor.mjs', '--datos', datos], { stdio: ['pipe', 'inherit', 'inherit'] })
process.on('exit', () => servidor.kill())
let cookie = ''
const pedir = async (f, x) => {
  const r = await fetch(`${PC}/api/${f}`, x ? { method: 'POST', headers: { 'Content-Type': 'application/json', Origin: PC, Cookie: cookie }, body: JSON.stringify(x) } : { headers: { Cookie: cookie } })
  cookie = r.headers.get('set-cookie')?.split(';')[0] ?? cookie
  return r.json()
}
const deEste = async (x) => ({ p_local: (await pedir('estado')).local, ...x })
await hasta(async () => (await pedir('estado')).primero, 'el servidor parte')
await pedir('aprobar', { codigo: '', nombre: 'PC' })
const admin = ['mesas', 'pedidos', 'produccion', 'cobrar', 'equipo', 'configurar', 'carta', 'inventario']
ok((await pedir('crear_local', {
  p_perfiles: [{ id: 'admin', nombre: 'Administrador', vistaSimple: false, permisos: admin }, { id: 'garzon', nombre: 'Garzón', vistaSimple: true, permisos: ['mesas'] }],
  p_usuarios: [{ id: '#01', nombre: 'Rosa', perfilId: 'admin', activo: true }, { id: '#02', nombre: 'Diego', perfilId: 'garzon', activo: true }],
  p_admin: '#01', p_pin: '739182',
  p_cambios: [
    { t: 'config', id: 'config', op: 'alta', v: { nombreLocal: 'La Esquina', tipo: 'restaurante', aforoMaximo: 40, canales: { mesa: true, mostrador: false, delivery: false, retiro: false, habitacion: false }, bodega: 'unica', stockCero: 'advertir', apertura: 'directa', propinas: 'comun', comprobantes: 'interno', horaCorte: '05:00', minutosAlerta: 20, reservaAntelacionMin: 30, reservaToleranciaMin: 15, propinaPct: 10, modoPruebas: false } },
    { t: 'estaciones', id: 'cocina', op: 'alta', v: { id: 'cocina', nombre: 'Cocina' } }, { t: 'zonas', id: 'z', op: 'alta', v: { id: 'z', nombre: 'Salón' } },
    { t: 'mesas', id: 'm4', op: 'alta', v: { id: 'm4', nombre: 'Mesa 4', zonaId: 'z', capacidad: 4, x: 20, y: 20, forma: 'cuadrada' } },
  ],
})).ok, 'crea el local')
const { token } = await pedir('iniciar_turno', await deEste({ p_usuario: '#01', p_pin: '739182' }))
await pedir('guardar_usuario', await deEste({ p_token: token, p_usuario: { id: '#02', nombre: 'Diego', perfilId: 'garzon', activo: true }, p_pin: '482915' }))
const { codigo } = await pedir('equipos_codigo', await deEste({ p_token: token }))
const apk = Buffer.from(await (await fetch(`${PC}/api/comanda.apk`, { headers: { Cookie: cookie } })).arrayBuffer())
writeFileSync(join(datos, 'Comanda.apk'), apk)
adb('install', '-r', join(datos, 'Comanda.apk'))
ok(sh('pm list packages cl.comanda.app').includes('cl.comanda.app'), `Android acepta la app firmada por el PC (${Math.round(apk.length / 1024)} KB)`)
sh('pm grant cl.comanda.app android.permission.POST_NOTIFICATIONS')
sh('dumpsys deviceidle whitelist +cl.comanda.app')

sh('am start -W -n cl.comanda.app/.Principal')
await hasta(() => /autoriz|código/i.test(pantalla()), 'abre Comanda sin instalar el certificado en el teléfono', 90)
foto('sin-autorizar')
sh(`am start -S -n cl.comanda.app/.Principal -e ruta autorizar/${codigo.slice(0, 4)}-${codigo.slice(4)}`)
await espera(2000)
foto('codigo')
await tocar('Nombre de este equipo')
sh('input text Celular')
sh('input keyevent 66')
const vivo = () => { try { return sh('pidof cl.comanda.app').trim() } catch { return '' } }
const pin = async () => { for (const x of '482915') await tocar(x, true) }
// En un Android recién encendido, los servicios de Google se reinician y se llevan las apps abiertas. Se abre de nuevo, como haría una persona; cualquier otro cierre es una falla.
const googleLaCerro = () => !vivo() && /DEPENDENCY DIED/.test(sh('dumpsys activity exit-info cl.comanda.app').split('timestamp=').find((x) => /process=cl\.comanda\.app /.test(x)) ?? '')
const abrirSiGoogleLaCerro = () => {
  if (!googleLaCerro()) return false
  console.log('   Android cerró la app al reiniciarse los servicios de Google: se abre de nuevo')
  sh('am start -W -n cl.comanda.app/.Principal')
  return true
}
let paso = 0
await hasta(() => {
  if (abrirSiGoogleLaCerro()) { paso = 0; return false }
  const x = pantalla()
  if (x.includes('Mesa 4')) return true
  if (paso === 0) { if (tocarAhora('Diego', false, x)) paso = 1 } else if (paso <= 6 && tocarAhora('482915'[paso - 1], true, x)) paso++
  return false
}, 'Diego entra con su PIN', 90)
foto('mesas')
await hasta(() => /Avisando a Diego/.test(sh('dumpsys notification --noredact')), 'la app escucha los avisos de Diego')

sh('input keyevent 223')
await espera(3000)
ok(/mWakefulness=(Asleep|Dozing)/.test(sh('dumpsys power')), 'la pantalla está apagada')
sh('dumpsys battery unplug')
sh('dumpsys deviceidle force-idle')
const ahora = new Date().toISOString()
const cuenta = { id: 'c1', folio: 1, canal: 'mesa', mesaId: 'm4', garzonId: '#02', estado: 'abierta', comensales: [{ id: 'x', nombre: 'Comensal 1' }], lineas: [], pagos: [], padrinos: {}, subgrupos: [], abiertaEn: ahora }
const item = (estado, mas) => ({ id: 'i1', lineaId: 'l1', estacionId: 'cocina', nombre: 'Lomo a lo pobre', cantidad: 2, mods: [], comensal: 'Comensal 1', estado, ...mas })
const enviar = async (id, cambios) => { const r = await pedir('sincronizar', await deEste({ p_movimientos: [{ id, fecha: new Date().toISOString(), usuarioId: '#01', cambios }], p_cursor: 0, p_token: token })); ok(!r.error && !r.rechazos.length, `el PC envía: ${id} ${JSON.stringify(r.rechazos ?? r)}`) }
await enviar('comanda', [
  { t: 'cuentas', id: 'c1', op: 'alta', v: cuenta },
  { t: 'comandas', id: 'k1', op: 'alta', v: { id: 'k1', numero: 1, cuentaId: 'c1', canal: 'mesa', destino: 'Mesa 4', garzonId: '#02', creadaEn: ahora, notas: {}, items: [item('pendiente')] } },
])
await espera(60_000)
const listo = Date.now()
await enviar('listo', [{ t: 'comandas', id: 'k1', ruta: ['items', { id: 'i1' }, 'estado'], op: 'poner', v: 'listo' }, { t: 'comandas', id: 'k1', ruta: ['items', { id: 'i1' }, 'listoEn'], op: 'poner', v: new Date().toISOString() }])
await hasta(() => /Mesa 4: listo para servir/.test(sh('dumpsys notification --noredact')), 'con la pantalla bloqueada y en reposo profundo, avisa «Mesa 4: listo para servir»')
console.log(`   tardó ${((Date.now() - listo) / 1000).toFixed(1)} s`)
ok(/aviso_campana_v/.test(sh('dumpsys notification --noredact')), 'usa el sonido elegido y vibra')
sh('input keyevent 224')
await espera(2500)
foto('bloqueado')
await enviar('entregado', [{ t: 'comandas', id: 'k1', ruta: ['items', { id: 'i1' }, 'estado'], op: 'poner', v: 'entregado' }])
await hasta(() => !/android.title=String \(Mesa 4: listo/.test(sh('dumpsys notification --noredact').split('mArchive')[0]), 'al entregarlo, el aviso se borra solo')
// Lo que en un turno pasa a ratos, aquí a propósito: Android cierra la página, y se entra y se sale muchas veces.
const escuchando = () => /Avisando a Diego/.test(sh('dumpsys notification --noredact').split('mArchive')[0])
sh('dumpsys battery reset; dumpsys deviceidle unforce; wm dismiss-keyguard')
sh('am start -W -n cl.comanda.app/.Principal')
adb('root')
adb('wait-for-device')
const matarPagina = () => {
  const ps = sh('ps -A -o PID,NAME').split('\n').filter((l) => /webview.*sandboxed/.test(l)).map((l) => l.trim().split(/\s+/)[0])
  if (!ps.length) throw new Error('no hay página que cerrar')
  sh(`kill -9 ${ps.join(' ')}`)
}
await hasta(() => /Mesa 4|Diego/.test(pantalla()), 'Comanda vuelve a la vista')
const antes = vivo()
matarPagina()
await espera(2000)
if (vivo() !== antes) porQue()
ok(antes && vivo() === antes, 'si Android cierra la página, la app sigue')
await hasta(() => /Mesa 4|Diego/.test(pantalla()), 'y la abre de nuevo')
ok(escuchando(), 'sin dejar de escuchar')
sh('input keyevent 3')
await espera(11_000)
matarPagina()
await espera(2000)
if (vivo() !== antes) porQue()
ok(vivo() === antes && escuchando(), 'también si la cierra con Comanda en segundo plano')
sh('am start -W -n cl.comanda.app/.Principal')
await hasta(() => /Mesa 4|Diego/.test(pantalla()), 'al volver se abre de nuevo')
sh('input keyevent 223')
await espera(2000)
sh(`kill -9 ${vivo()}`)
await hasta(() => vivo() && vivo() !== antes && escuchando(), 'si Android cierra la app entera con la pantalla bloqueada, vuelve sola y escucha', 90)
await enviar('listo2', [{ t: 'comandas', id: 'k1', ruta: ['items', { id: 'i1' }, 'estado'], op: 'poner', v: 'listo' }, { t: 'comandas', id: 'k1', ruta: ['items', { id: 'i1' }, 'listoEn'], op: 'poner', v: new Date().toISOString() }])
await hasta(() => /android.title=String \(Mesa 4: listo/.test(sh('dumpsys notification --noredact').split('mArchive')[0]), 'y vuelve a avisar')
await enviar('entregado2', [{ t: 'comandas', id: 'k1', ruta: ['items', { id: 'i1' }, 'estado'], op: 'poner', v: 'entregado' }])
sh('input keyevent 224')
sh('wm dismiss-keyguard')
sh('am start -W -n cl.comanda.app/.Principal')
await hasta(() => /Mesa 4|Diego/.test(pantalla()), 'y al desbloquear se abre')

const estaDentro = () => pantalla().includes('Mesa 4')
if (!estaDentro()) { await tocar('Diego'); await pin(); await hasta(estaDentro, 'Diego entra otra vez') }
for (let i = 1; i <= 4; i++) {
  const p = vivo()
  await tocar('Cambiar de perfil')
  await tocar('Terminar turno')
  await espera(1000)
  await tocar('Terminar turno')
  await hasta(() => !escuchando(), `vuelta ${i}: al terminar el turno deja de escuchar`)
  await tocar('Diego')
  await pin()
  await hasta(estaDentro, `vuelta ${i}: Diego entra`)
  await hasta(escuchando, `vuelta ${i}: escucha de nuevo`)
  if (vivo() !== p) porQue()
  ok(vivo() === p, `vuelta ${i}: la app no se cerró`)
}
console.log('Todo bien.')
process.exit(0)
