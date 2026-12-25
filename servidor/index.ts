import { mkdirSync } from 'node:fs'
import { homedir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseArgs } from 'node:util'
import { abrirCertificados } from './certificados'
import { crearServidor, direcciones } from './http'
import { abrirLocal } from './nucleo'

const { values: o } = parseArgs({ options: {
  datos: { type: 'string' }, puerto: { type: 'string', default: '8080' }, 'puerto-cifrado': { type: 'string', default: '8443' }, 'solo-este-pc': { type: 'boolean', default: false },
} })
const datos = o.datos ?? join(homedir(), 'ComandaServidor')
const [puerto, cifrado] = [Number(o.puerto), Number(o['puerto-cifrado'])]
const donde = o['solo-este-pc'] ? '127.0.0.1' : '0.0.0.0'
mkdirSync(datos, { recursive: true, mode: 0o700 })
const local = abrirLocal(join(datos, 'comanda.db'))
const certificados = await abrirCertificados(datos)
const servidor = crearServidor(local, join(dirname(fileURLToPath(import.meta.url)), 'app'), certificados)

const mostrarCodigo = () => {
  const { codigo } = local.nuevoCodigo()
  console.log(`\nCódigo para autorizar un equipo: ${codigo.slice(0, 4)}-${codigo.slice(4)}  (sirve una vez, vence en 10 minutos)`)
}
const abrir = (s: typeof servidor.http, p: number) => new Promise<void>((ok) => {
  s.once('error', (e: NodeJS.ErrnoException) => {
    console.error(e.code === 'EADDRINUSE' ? `El puerto ${p} está ocupado. ¿Comanda ya está abierta?` : e)
    process.exit(1)
  })
  s.listen(p, donde, ok)
})
await Promise.all([abrir(servidor.http, puerto), abrir(servidor.https, cifrado)])
console.log(`Comanda Servidor está funcionando.\nEn este PC: http://localhost:${puerto}`)
for (const d of direcciones(servidor.http, servidor.https)) console.log(`En la red del local: ${d.app}  (primera vez: ${d.instalar})`)
console.log(`Huella del certificado: ${certificados.huella}\nDatos en: ${datos}\nPresiona Enter para crear un código nuevo, o Ctrl+C para cerrar.`)
if (!local.hayEquipos()) mostrarCodigo()
process.stdin.on('data', mostrarCodigo)

/** Si el router le cambia la dirección al PC, el certificado se rehace solo. */
setInterval(() => void certificados.revisar().then((cambio) => { if (cambio) servidor.renovar() }).catch((e: unknown) => console.error('No se pudo renovar el certificado:', e)), 60_000).unref()

let cerrando = false
const cerrar = async () => {
  if (cerrando) return
  cerrando = true
  await servidor.cerrarTodo()
  local.cerrar()
  process.exit(0)
}
process.on('SIGINT', cerrar)
process.on('SIGTERM', cerrar)
