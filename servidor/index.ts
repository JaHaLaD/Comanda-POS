import { appendFileSync, mkdirSync, renameSync, statSync } from 'node:fs'
import { createServer as crearTcp } from 'node:net'
import { homedir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { format, parseArgs } from 'node:util'
import { abrirApp } from './apk'
import { abrirCertificados } from './certificados'
import { crearServidor, direcciones } from './http'
import { abrirLector } from './lector'
import { abrirLocal } from './nucleo'
import { abrirPractica } from './practica'
import { abrirRespaldos } from './respaldos'

const { values: o } = parseArgs({ options: {
  datos: { type: 'string' }, puerto: { type: 'string', default: '7080' }, 'puerto-cifrado': { type: 'string', default: '7443' }, 'solo-este-pc': { type: 'boolean', default: false },
  /** Lo usa Windows al iniciarlo solo: escribe en un archivo en vez de una ventana. */
  servicio: { type: 'boolean', default: false },
  codigo: { type: 'boolean', default: false },
  respaldar: { type: 'boolean', default: false },
} })
const datos = o.datos ?? (process.env.ProgramData ? join(process.env.ProgramData, 'Comanda') : join(homedir(), 'ComandaServidor'))
const [puerto, cifrado] = [Number(o.puerto), Number(o['puerto-cifrado'])]
const donde = o['solo-este-pc'] ? '127.0.0.1' : '0.0.0.0'
const respaldosEn = join(datos, 'respaldos')
mkdirSync(respaldosEn, { recursive: true, mode: 0o700 })

if (o.servicio) {
  const archivo = join(datos, 'servidor.log')
  const escribir = (...x: unknown[]) => {
    try {
      if ((statSync(archivo, { throwIfNoEntry: false })?.size ?? 0) > 2_000_000) renameSync(archivo, `${archivo}.anterior`)
      appendFileSync(archivo, `${new Date().toISOString()} ${format(...x)}\n`)
    } catch { /* un disco lleno no puede botar el servidor */ }
  }
  console.log = console.error = console.warn = escribir
}
const morir = (e: unknown) => { console.error('Se detuvo:', e); process.exit(1) }
process.on('uncaughtException', morir)
process.on('unhandledRejection', morir)

const local = abrirLocal(join(datos, 'comanda.db'))
const mostrarCodigo = () => {
  const { codigo } = local.nuevoCodigo()
  console.log(`\nCódigo para autorizar un equipo: ${codigo.slice(0, 4)}-${codigo.slice(4)}  (sirve una vez, vence en 10 minutos)`)
}
if (o.codigo) {
  mostrarCodigo()
  local.cerrar()
  process.exit(0)
}

if (o.respaldar) {
  const e = local.estado().listo ? await abrirRespaldos(local, respaldosEn).hacer() : {}
  local.cerrar()
  process.exit(e.error ? 1 : 0)
}

const certificados = await abrirCertificados(datos)
const respaldos = abrirRespaldos(local, respaldosEn)
const practica = abrirPractica(local, join(datos, 'practica.db'))
const aqui = dirname(fileURLToPath(import.meta.url))
const lector = abrirLector(join(aqui, 'lector'))
const servidor = crearServidor(local, join(aqui, 'app'), certificados, respaldos, practica, lector, abrirApp(join(aqui, 'comanda-android.apk'), join(datos, 'firma-app.pem'), certificados.autoridad))
const abrir = (s: typeof servidor.http, p: number) => new Promise<void>((ok) => {
  s.once('error', (e: NodeJS.ErrnoException) => {
    console.error(e.code === 'EADDRINUSE' ? `El puerto ${p} está ocupado. ¿Comanda ya está abierta?` : e)
    process.exit(1)
  })
  s.listen(p, donde, ok)
})
await Promise.all([abrir(servidor.http, puerto), abrir(servidor.https, cifrado)])
// Windows busca «localhost» primero por IPv6: sin esto, cada conexión del propio PC tarda 2 segundos.
crearTcp((s) => servidor.http.emit('connection', s)).on('error', () => { /* PC sin IPv6 */ }).listen(puerto, '::1').unref()
console.log(`Comanda Servidor está funcionando.\nEn este PC: http://localhost:${puerto}`)
for (const d of direcciones(servidor.http, servidor.https)) console.log(`En la red del local: ${d.app}  (primera vez: ${d.instalar})`)
console.log(`Huella del certificado: ${certificados.huella}\nDatos en: ${datos}`)
if (!o.servicio) {
  console.log('Presiona Enter para crear un código nuevo, o Ctrl+C para cerrar.')
  process.stdin.on('data', mostrarCodigo)
}

/** Si el router le cambia la dirección al PC, el certificado se rehace solo. */
const cadaMinuto = async () => {
  try { if (await certificados.revisar()) servidor.renovar() } catch (e) { console.error('No se pudo renovar el certificado:', e) }
  try { if (practica.revisar()) servidor.cambioLocal() } catch (e) { console.error('Práctica:', e) }
  try { await respaldos.revisar() } catch (e) { console.error('Respaldo:', e) }
}
setInterval(() => void cadaMinuto(), 60_000).unref()
void cadaMinuto()

let cerrando = false
const cerrar = async () => {
  if (cerrando) return
  cerrando = true
  await servidor.cerrarTodo()
  await lector.cerrar()
  practica.cerrar()
  local.cerrar()
  process.exit(0)
}
process.on('SIGINT', cerrar)
process.on('SIGTERM', cerrar)
