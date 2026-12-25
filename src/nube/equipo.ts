import type { Autorizacion, Perfil, PermisoAutorizacion, Turno } from '../domain/types'
import { puede } from '../domain/permisos'
import { uid } from '../lib/id'
import { useStore } from '../store'
import { guardarToken, leerToken, marcarVinculado, vinculado } from '../store/almacen'
import { ahoraIso, type Fallo } from '../store/base'
import { conLimite, llamar, nube, SIN_RED } from './cliente'
import { personasDe, type Personas } from './local'
import { conRed, LOCAL, SIN_SERVIDOR } from './modo'
import { olvidarPin, probarSinConexion, recordarPin } from './sinConexion'

/** Toda verificación de PIN pasa por aquí: con el equipo vinculado decide el servidor; si no, el store local. */

const S = () => useStore.getState()

export async function entrar(usuarioId: string, pin: string): Promise<Fallo> {
  if (!vinculado()) return S().iniciarTurno(usuarioId, pin)
  const r = await llamar<{ token: string; turno: Turno }>('iniciar_turno', { p_usuario: usuarioId, p_pin: pin, p_equipo: navigator.userAgent.slice(0, 80) })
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
  if (terminar) S().terminarTurno()
  else S().bloquear()
}

async function leerPersonas(): Promise<Personas | undefined> {
  if (LOCAL) {
    const r = await llamar<Personas>('leer_equipo')
    return r === SIN_RED || 'error' in r ? undefined : r
  }
  const c = await nube()
  const r = await conLimite(Promise.all([
    c.from('usuarios').select('datos,borrado,tiene_pin').order('id'), c.from('perfiles').select('datos,borrado').order('rev'),
  ]))
  if (r === SIN_RED || !r[0].data || !r[1].data) return
  return { usuarios: r[0].data, perfiles: r[1].data } as Personas
}
/** Trae personas y perfiles del servidor. Sin red se queda con los que ya tiene. */
export async function refrescarEquipo(): Promise<void> {
  if (!vinculado() || !conRed()) return
  try {
    const r = await leerPersonas()
    if (!r?.usuarios.length || !r.perfiles.length || !vinculado()) return
    const [usuarios, perfiles] = personasDe(r)
    for (const x of usuarios) if (!x.activo) olvidarPin(x.id)
    const orden = S().perfiles.map((x) => x.id)
    const lugar = (id: string) => (orden.includes(id) ? orden.indexOf(id) : orden.length)
    S().aplicarEquipo(usuarios, perfiles.sort((a, b) => lugar(a.id) - lugar(b.id)))
  } catch { /* sin red */ }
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

/** Inicia sesión con la cuenta de los equipos. «nuevo» = el local aún no existe en el servidor. */
export async function conectar(correo: string, clave: string): Promise<{ error: string } | { nuevo: boolean }> {
  if (!navigator.onLine) return { error: SIN_SERVIDOR }
  try {
    const c = await nube()
    const r = await conLimite(c.auth.signInWithPassword({ email: correo.trim(), password: clave }))
    if (r === SIN_RED) return { error: SIN_SERVIDOR }
    if (r.error) return { error: r.error.code === 'invalid_credentials' ? 'Correo o contraseña incorrectos.' : r.error.status ? `No se pudo entrar: ${r.error.message}` : SIN_SERVIDOR }
  } catch { return { error: SIN_SERVIDOR } }
  const e = await llamar<{ miembro: boolean; listo: boolean }>('equipo_estado')
  if (e === SIN_RED) return { error: SIN_SERVIDOR }
  if ('error' in e) return { error: e.error }
  if (!e.miembro) return { error: 'Esa cuenta no está autorizada para este local.' }
  return { nuevo: !e.listo }
}
export async function crearLocal(adminId: string, pin: string): Promise<Fallo> {
  const { perfiles, usuarios } = S()
  const r = await llamar('iniciar_local', {
    p_perfiles: perfiles, p_usuarios: usuarios.map(({ pinHash: _p, sal: _s, ...u }) => u), p_admin: adminId, p_pin: pin,
  })
  if (r === SIN_RED) return SIN_SERVIDOR
  if ('error' in r) return r.error as string
}
/** Desde aquí el servidor manda en personas, perfiles y PIN. Pide entrar de nuevo. */
export async function terminarVinculo(): Promise<Fallo> {
  S().prepararVinculo()
  marcarVinculado(true)
  const antes = S().usuarios
  await refrescarEquipo()
  if (S().usuarios === antes) {
    marcarVinculado(false)
    return SIN_SERVIDOR
  }
  S().bloquear()
}
export async function desvincular(): Promise<void> {
  S().sincApagar()
  salir(false)
  marcarVinculado(false)
  olvidarPin()
  S().restaurarEquipoLocal()
  try { await (await nube()).auth.signOut({ scope: 'local' }) } catch { /* sin red: la sesión local igual se borra */ }
}
