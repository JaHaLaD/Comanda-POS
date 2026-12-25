import { mkdirSync } from 'node:fs'
import { homedir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseArgs } from 'node:util'
import { crearServidor, direcciones } from './http'
import { abrirLocal } from './nucleo'

const { values: o } = parseArgs({ options: { datos: { type: 'string' }, puerto: { type: 'string', default: '8080' }, red: { type: 'boolean', default: false } } })
const datos = o.datos ?? join(homedir(), 'ComandaServidor')
const puerto = Number(o.puerto)
mkdirSync(datos, { recursive: true, mode: 0o700 })
const local = abrirLocal(join(datos, 'comanda.db'))
const servidor = crearServidor(local, join(dirname(fileURLToPath(import.meta.url)), 'app'))

const mostrarCodigo = () => {
  const { codigo } = local.nuevoCodigo()
  console.log(`\nCódigo para autorizar un equipo: ${codigo.slice(0, 4)}-${codigo.slice(4)}  (sirve una vez, vence en 10 minutos)`)
}
servidor.on('error', (e: NodeJS.ErrnoException) => {
  console.error(e.code === 'EADDRINUSE' ? `El puerto ${puerto} está ocupado. ¿Comanda ya está abierta?` : e)
  process.exit(1)
})
// Mientras no haya cifrado (etapa 2), por defecto solo atiende a este mismo PC.
servidor.listen(puerto, o.red ? '0.0.0.0' : '127.0.0.1', () => {
  console.log(`Comanda Servidor está funcionando.\nEn este PC: http://localhost:${puerto}`)
  if (o.red) {
    for (const d of direcciones(servidor)) console.log(`En la red del local: ${d}`)
    console.log('AVISO: la conexión todavía no va cifrada. Úsala así solo para pruebas.')
  }
  console.log(`Datos en: ${datos}\nPresiona Enter para crear un código nuevo, o Ctrl+C para cerrar.`)
  if (!local.hayEquipos()) mostrarCodigo()
})
process.stdin.on('data', mostrarCodigo)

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
