import { permisosDe, puede } from '../domain/permisos'
import type { Autorizacion, Datos, Perfil, Permiso, PermisoAutorizacion, Turno, Usuario } from '../domain/types'
import { uid } from '../lib/id'
import { hashPin } from '../lib/sha256'
import { vinculado } from './almacen'
import { ahoraIso, type Fallo, type Get, type Set } from './base'
import { datosDePrueba } from './seed'

const MAX_FALLOS = 5
const BLOQUEO_SEG = 30
export const PIN_VALIDO = /^\d{6}$/

/** Siempre debe quedar alguien capaz de configurar y de administrar el equipo. */
const quedaAdmin = (d: Pick<Datos, 'usuarios' | 'perfiles'>) =>
  d.usuarios.some((u) => puede(u, d.perfiles, 'configurar') && puede(u, d.perfiles, 'equipo'))
const SIN_ADMIN = 'Debe quedar al menos una persona activa que pueda configurar y gestionar el equipo.'

export const sliceSesion = (set: Set, get: Get) => {
  const verificarPin = (usuarioId: string, pin: string): Fallo => {
    const u = get().usuarios.find((x) => x.id === usuarioId)
    if (!u || !u.activo) return 'Perfil inactivo.'
    const b = get().bloqueos[usuarioId]
    const espera = b?.hasta ? Math.ceil((new Date(b.hasta).getTime() - Date.now()) / 1000) : 0
    if (espera > 0) return `Demasiados intentos. Espera ${espera} s.`
    if (PIN_VALIDO.test(pin) && hashPin(pin, u.sal) === u.pinHash) {
      set((s) => void delete s.bloqueos[usuarioId])
      return
    }
    const fallos = (b?.hasta ? 0 : (b?.fallos ?? 0)) + 1
    set((s) => {
      s.bloqueos[usuarioId] = {
        fallos,
        hasta: fallos >= MAX_FALLOS ? new Date(Date.now() + BLOQUEO_SEG * 1000).toISOString() : undefined,
      }
    })
    return fallos >= MAX_FALLOS
      ? `Demasiados intentos. Espera ${BLOQUEO_SEG} s.`
      : `PIN incorrecto. ${MAX_FALLOS - fallos === 1 ? 'Queda 1 intento' : `Quedan ${MAX_FALLOS - fallos} intentos`}.`
  }

  const entrar = (usuarioId: string) =>
    set((s) => {
      s.usuarioId = usuarioId
      s.edicionPlano = null
      if (!s.turnos.some((t) => t.usuarioId === usuarioId && !t.fin))
        s.turnos.unshift({ id: uid(), usuarioId, inicio: ahoraIso() })
    })

  return {
    iniciarTurno(usuarioId: string, pin: string): Fallo {
      const e = verificarPin(usuarioId, pin)
      if (e) return e
      entrar(usuarioId)
    },
    /** El PIN ya fue validado por el servidor. Con turno del servidor, reemplaza al local. */
    entrarVerificado(usuarioId: string, turno?: Turno): void {
      if (turno && !get().turnos.some((t) => t.id === turno.id))
        set((s) => {
          for (const t of s.turnos) if (t.usuarioId === usuarioId && !t.fin) t.fin = turno.inicio
          s.turnos.unshift(turno)
          // Firma el cambio quien entra: antes de esto no hay nadie en el equipo.
          s.usuarioId = usuarioId
        })
      entrar(usuarioId)
    },
    registrarAutorizacion: (a: Autorizacion) => set((s) => void s.autorizaciones.unshift(a)),
    marcarRevisada: (id: string) =>
      set((s) => {
        const a = s.autorizaciones.find((x) => x.id === id)
        if (a) a.revisadaPor = s.usuarioId ?? undefined
      }),
    aplicarEquipo: (usuarios: Usuario[], perfiles: Perfil[]) =>
      set((s) => {
        s.usuarios = usuarios
        s.perfiles = perfiles
        s.config.modoPruebas = false
      }),
    /** Este equipo estuvo vinculado a la nube que ya no existe: sigue solo, con las mismas personas y los PIN de antes de vincularlo. */
    volverAEquipoSolo(previo: Usuario[]) {
      const conPin = get().usuarios.map((u) => {
        const { sinPin: _, ...x } = u
        const p = previo.find((y) => y.id === u.id && y.pinHash)
        return p ? { ...x, pinHash: p.pinHash, sal: p.sal } : { ...x, sinPin: true }
      })
      set((s) => {
        if (quedaAdmin({ usuarios: conPin.filter((u) => u.pinHash), perfiles: s.perfiles })) s.usuarios = conPin
        else Object.assign(s, (({ usuarios, perfiles }) => ({ usuarios, perfiles }))(datosDePrueba()))
        s.usuarioId = null
      })
    },
    /** Cambio directo de perfil, solo disponible con el modo de pruebas activo. */
    cambiarPerfilPrueba(usuarioId: string): Fallo {
      if (!get().config.modoPruebas || vinculado()) return 'El modo de pruebas está desactivado.'
      entrar(usuarioId)
    },
    bloquear: () => set((s) => { s.usuarioId = null; s.edicionPlano = null }),
    terminarTurno: () =>
      set((s) => {
        const t = s.turnos.find((x) => x.usuarioId === s.usuarioId && !x.fin)
        if (t) t.fin = ahoraIso()
        s.usuarioId = null
        s.edicionPlano = null
      }),

    /** Registra la solicitud y devuelve el id de autorización, que se puede usar una sola vez. */
    autorizar(
      sol: { permiso: PermisoAutorizacion; detalle: string; monto?: number }, apruebaId: string, pin: string,
    ): { id: string } | { error: string } {
      const s = get()
      if (!s.usuarioId) return { error: 'No hay un turno activo.' }
      if (!puede(s.usuarios.find((u) => u.id === apruebaId), s.perfiles, sol.permiso))
        return { error: 'Esa persona no puede aprobar esta acción.' }
      const error = verificarPin(apruebaId, pin)
      const id = uid()
      set((d) => {
        d.autorizaciones.unshift({
          id, fecha: ahoraIso(), ...sol, solicitaId: d.usuarioId!, apruebaId, resultado: error ? 'rechazada' : 'aprobada', usada: false,
        })
      })
      return error ? { error } : { id }
    },

    guardarUsuario(u: { id?: string; nombre: string; perfilId: string; pin?: string; activo: boolean; permisosPropios?: Permiso[] }): Fallo {
      if (!u.nombre.trim()) return 'Escribe un nombre.'
      if (u.pin && !PIN_VALIDO.test(u.pin)) return 'El PIN debe tener exactamente 6 dígitos.'
      if (!u.id && !u.pin) return 'Asigna un PIN de 6 dígitos.'
      const s = get()
      if (u.id === s.usuarioId && !u.activo) return 'No puedes desactivar tu propio perfil.'
      const previo = s.usuarios.find((x) => x.id === u.id)
      const mayor = Math.max(0, ...s.usuarios.map((x) => Number(x.id.slice(1))))
      const sal = u.pin ? uid() : previo!.sal
      const nuevo: Usuario = {
        id: previo?.id ?? `#${String(mayor + 1).padStart(2, '0')}`,
        nombre: u.nombre.trim(), perfilId: u.perfilId, activo: u.activo, permisosPropios: u.permisosPropios,
        sal, pinHash: u.pin ? hashPin(u.pin, sal) : previo!.pinHash,
      }
      const usuarios = previo ? s.usuarios.map((x) => (x.id === nuevo.id ? nuevo : x)) : [...s.usuarios, nuevo]
      if (!quedaAdmin({ usuarios, perfiles: s.perfiles })) return SIN_ADMIN
      set((d) => void (d.usuarios = usuarios))
    },
    guardarPerfil(p: Perfil): Fallo {
      if (!p.nombre.trim()) return 'Escribe un nombre para el perfil.'
      const s = get()
      const perfiles = s.perfiles.map((x) => (x.id === p.id ? { ...p, nombre: p.nombre.trim() } : x))
      if (!quedaAdmin({ usuarios: s.usuarios, perfiles })) return SIN_ADMIN
      set((d) => void (d.perfiles = perfiles))
    },
    permisosActuales(): Permiso[] {
      const s = get()
      const u = s.usuarios.find((x) => x.id === s.usuarioId)
      return u ? permisosDe(u, s.perfiles) : []
    },
  }
}
