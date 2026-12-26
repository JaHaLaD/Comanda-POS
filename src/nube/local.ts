import { create } from 'zustand'
import { cargaInicial } from '../domain/movimientos'
import { puede } from '../domain/permisos'
import { conPlantilla, type IdPlantilla } from '../domain/plantillas'
import type { Traspaso } from '../domain/traspaso'
import type { Perfil, Usuario } from '../domain/types'
import { useStore } from '../store'
import { enPractica, guardarLocal, leerLocal, leerToken, marcarPractica, marcarVinculado, olvidarTodo, vinculado } from '../store/almacen'
import type { Fallo } from '../store/base'
import { olvidarPin } from './sinConexion'
import { LOCAL, SIN_SERVIDOR } from './modo'

/** Conversación con Comanda Servidor. La llave del equipo va en una cookie que ni esta app puede leer. */

const ESPERA_MS = 8000
const S = () => useStore.getState()

/** «instalar» entrega el certificado; «app» es la dirección cifrada. */
export interface Direccion { instalar: string; app: string }
type Estado = 'revisando' | 'sin_servidor' | 'sin_permiso' | 'crear' | 'otro' | 'listo'
/** Qué ve este equipo antes de la pantalla de ingreso. Uno que ya entró antes abre aunque el PC esté apagado. */
export const usePuerta = create<{ estado: Estado; anulado?: boolean; primero?: boolean; direcciones: Direccion[]; huella?: string; app?: boolean; alertas: number; practica: boolean; otroPractica?: boolean }>(() => ({ practica: LOCAL && enPractica(), estado: !LOCAL || vinculado() ? 'listo' : 'revisando', direcciones: [], alertas: 0 }))

/** undefined = el servidor no respondió como se esperaba. */
export async function pedir(funcion: string, datos?: object): Promise<{ estado: number; datos: any } | undefined> {
  try {
    const r = await fetch(`/api/${funcion}`, {
      ...(datos && { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(datos) }),
      cache: 'no-store', signal: AbortSignal.timeout(ESPERA_MS),
    })
    return r.status >= 500 ? undefined : { estado: r.status, datos: await r.json() }
  } catch { return undefined }
}

export interface EstadoServidor { aprobado: boolean; anulado?: boolean; primero?: boolean; local?: string; listo?: boolean; practica?: boolean; direcciones?: Direccion[]; huella?: string; app?: boolean }
export async function revisarPuerta(): Promise<void> {
  const r = await pedir('estado')
  if (!r || r.estado !== 200) return usePuerta.setState({ estado: vinculado() ? 'listo' : 'sin_servidor' })
  const e = r.datos as EstadoServidor
  if (!e.aprobado) {
    // Un administrador sacó este equipo: no debe quedar nada del local en él.
    if (e.anulado && vinculado()) { olvidarTodo(); location.reload(); return }
    return usePuerta.setState({ estado: 'sin_permiso', anulado: e.anulado, primero: e.primero })
  }
  usePuerta.setState({ direcciones: e.direcciones ?? [], huella: e.huella, app: e.app })
  if (vinculado()) {
    if (leerLocal() === e.local && e.listo) return usePuerta.setState({ estado: 'listo' })
    // Lo que quedó sin enviar de una práctica no le sirve a nadie; lo de verdad espera a que la práctica termine.
    if (S().sinc.cola.length && !enPractica()) return usePuerta.setState({ estado: 'otro', otroPractica: !!e.practica })
    soltar()
  }
  if (!e.listo) return usePuerta.setState({ estado: 'crear' })
  await tomarLocal(e.local!, !!e.practica)
}
function soltar(): void {
  S().sincApagar()
  S().bloquear()
  olvidarPin()
  marcarVinculado(false)
}
/** El PC ahora tiene otros datos: lo que este equipo no alcanzó a enviar ya no tiene dónde ir. */
export async function usarEsteServidor(): Promise<void> {
  soltar()
  await revisarPuerta()
}

async function tomarLocal(local: string, practica: boolean): Promise<void> {
  const r = await pedir('leer_equipo', {})
  if (r?.estado !== 200) return usePuerta.setState({ estado: 'sin_servidor' })
  marcarVinculado(true)
  guardarLocal(local)
  marcarPractica(practica)
  S().bloquear()
  S().aplicarEquipo(...personasDe(r.datos))
  S().sincActivar('bajar')
  usePuerta.setState({ estado: 'listo', practica })
}
export type Personas = { usuarios: { datos: Usuario; borrado: boolean; tiene_pin?: boolean }[]; perfiles: { datos: Perfil; borrado: boolean }[] }
export const personasDe = (r: Personas): [Usuario[], Perfil[]] => [
  r.usuarios.filter((x) => !x.borrado).map((x) => ({ ...x.datos, pinHash: '', sal: '', sinPin: !x.tiene_pin })),
  r.perfiles.filter((x) => !x.borrado).map((x) => x.datos),
]

export async function aprobarEquipo(codigo: string, nombre: string): Promise<Fallo> {
  const r = await pedir('aprobar', { codigo, nombre })
  if (!r) return SIN_SERVIDOR
  if (r.datos.error) return r.datos.error as string
  await revisarPuerta()
}

/** Recupera un respaldo en un servidor recién instalado. */
export async function restaurarRespaldo(archivo: Blob, clave: string): Promise<Fallo> {
  try {
    const r = await fetch('/api/restaurar', { method: 'POST', headers: { 'Content-Type': 'application/octet-stream', 'X-Clave': clave.toUpperCase().replace(/[^A-Z0-9]/g, '') }, body: archivo })
    const x = await r.json() as { error?: string }
    if (x.error) return x.error
  } catch { return SIN_SERVIDOR }
  await revisarPuerta()
}

/** Quien instala: el primer administrador. */
export const adminInicial = (): Usuario => S().usuarios.find((u) => puede(u, S().perfiles, 'equipo') && puede(u, S().perfiles, 'configurar'))!
export async function crearEnServidor(nombre: string, pin: string, plantilla: IdPlantilla): Promise<Fallo> {
  const s = S()
  const admin = adminInicial().id
  const r = await pedir('crear_local', {
    p_perfiles: s.perfiles, p_usuarios: s.usuarios.map((u) => (u.id === admin ? { ...u, nombre: nombre.trim() } : u)),
    p_admin: admin, p_pin: pin, p_cambios: cargaInicial({ ...conPlantilla(s, plantilla), turnos: [] }).flat(),
  })
  if (!r) return SIN_SERVIDOR
  if (r.datos.error) return r.datos.error as string
  await revisarPuerta()
}

/** Con muchas ventas el PC puede tardar: espera más que en las consultas normales. */
export async function traspasar(t: Traspaso, descartar: boolean): Promise<{ sinPin: string[]; copia: string } | { error: string; codigo?: string }> {
  try {
    const r = await fetch('/api/traspasar', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ p_local: leerLocal() ?? '', p_token: leerToken() ?? '', p_descartar: descartar, ...t }), signal: AbortSignal.timeout(180_000),
    })
    return await r.json()
  } catch { return { error: SIN_SERVIDOR } }
}
