import type { Autorizacion, Perfil, PermisoAutorizacion, Turno } from '../domain/types'
import { puente } from '../avisos/equipo'
import { puede } from '../domain/permisos'
import { uid } from '../lib/id'
import { useStore } from '../store'
import { guardarToken, leerToken, vinculado } from '../store/almacen'
import { ahoraIso, type Fallo } from '../store/base'
import { llamar, SIN_RED } from './cliente'
import { personasDe, type Personas } from './local'
import { SIN_SERVIDOR } from './modo'
import { olvidarPin, probarSinConexion, recordarPin } from './sinConexion'

/** Toda verificación de PIN pasa por aquí: con el equipo vinculado decide el servidor; si no, el store local. */

const S = () => useStore.getState()

export async function entrar(usuarioId: string, pin: string): Promise<Fallo> {
  if (!vinculado()) return S().iniciarTurno(usuarioId, pin)
  const r = await llamar<{ token: string; turno: Turno }>('iniciar_turno', { p_usuario: usuarioId, p_pin: pin })
  if (r === SIN_RED) {
    const e = await probarSinConexion(usuarioId, pin)
    if (e) return e
    guardarToken(null)
    S().entrarVerificado(usuarioId)
    return
  }
  if ('error' in r) return r.error
  guardarToken(r.token)
  S().entrarVerificado(usuarioId, r.turno)
  void recordarPin(usuarioId, pin)
}

export type Solicitud = { permiso: PermisoAutorizacion; detalle: string; monto?: number }
export async function autorizar(sol: Solicitud, apruebaId: string, pin: string): Promise<{ id: string } | { error: string }> {
  if (!vinculado()) return S().autorizar(sol, apruebaId, pin)
  const solicitaId = S().usuarioId
  if (!solicitaId) return { error: 'No hay un turno activo.' }
  const token = leerToken()
  const r = await llamar<{ error?: string; autorizacion?: Autorizacion }>('autorizar_accion', {
    p_token: token ?? '', p_aprueba: apruebaId, p_pin: pin, p_permiso: sol.permiso, p_detalle: sol.detalle, p_monto: sol.monto ?? null,
  })
  if (r === SIN_RED) {
    if (!puede(S().usuarios.find((u) => u.id === apruebaId), S().perfiles, sol.permiso)) return { error: 'Esa persona no puede aprobar esta acción.' }
    const error = await probarSinConexion(apruebaId, pin)
    const a: Autorizacion = { id: uid(), fecha: ahoraIso(), ...sol, solicitaId, apruebaId, resultado: error ? 'rechazada' : 'aprobada', usada: false, sinConexion: true }
    S().registrarAutorizacion(a)
    return error ? { error } : { id: a.id }
  }
  if ('autorizacion' in r && r.autorizacion) S().registrarAutorizacion(r.autorizacion)
  if (r.error || !('autorizacion' in r) || !r.autorizacion) return { error: r.error ?? 'No se pudo autorizar.' }
  void recordarPin(apruebaId, pin)
  return { id: r.autorizacion.id }
}

/** Bloquear deja el turno abierto; terminar lo cierra y olvida el PIN temporal de este equipo. */
export function salir(terminar: boolean): void {
  const token = leerToken()
  const id = S().usuarioId
  if (vinculado()) {
    guardarToken(null)
    if (terminar && id) olvidarPin(id)
    if (token) void llamar('cerrar_sesion', { p_token: token, p_terminar: terminar })
  }
  if (terminar) puente?.turno(false)
  if (terminar) S().terminarTurno()
  else S().bloquear()
}

/** Trae personas y perfiles del servidor. Sin red se queda con los que ya tiene. */
export async function refrescarEquipo(): Promise<void> {
  if (!vinculado()) return
  const r = await llamar<Personas>('leer_equipo')
  if (r === SIN_RED || 'error' in r || !r.usuarios.length || !r.perfiles.length || !vinculado()) return
  const [usuarios, perfiles] = personasDe(r)
  for (const x of usuarios) if (!x.activo) olvidarPin(x.id)
  const orden = S().perfiles.map((x) => x.id)
  const lugar = (id: string) => (orden.includes(id) ? orden.indexOf(id) : orden.length)
  S().aplicarEquipo(usuarios, perfiles.sort((a, b) => lugar(a.id) - lugar(b.id)))
}

export async function guardarPersona(u: Parameters<ReturnType<typeof S>['guardarUsuario']>[0]): Promise<Fallo> {
  if (!vinculado()) return S().guardarUsuario(u)
  const { pin, ...datos } = u
  const r = await llamar<{ id: string }>('guardar_usuario', { p_token: leerToken() ?? '', p_usuario: datos, p_pin: pin ?? null })
  if (r === SIN_RED) return SIN_SERVIDOR
  if ('error' in r) return r.error
  if (pin) olvidarPin(r.id)
  await refrescarEquipo()
}
export async function guardarPerfil(p: Perfil): Promise<Fallo> {
  if (!vinculado()) return S().guardarPerfil(p)
  const r = await llamar('guardar_perfil', { p_token: leerToken() ?? '', p_perfil: p })
  if (r === SIN_RED) return SIN_SERVIDOR
  if ('error' in r) return r.error as string
  await refrescarEquipo()
}
