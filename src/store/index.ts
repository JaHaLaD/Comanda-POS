import { produce } from 'immer'
import { create } from 'zustand'
import { createJSONStorage, persist } from 'zustand/middleware'
import { permisosDe } from '../domain/permisos'
import type { Datos, Permiso, Usuario } from '../domain/types'
import { sliceAdmin } from './admin'
import { almacen, CLAVE, guardarSesion, leerSesion } from './almacen'
import { diferencias } from '../domain/movimientos'
import { uid } from '../lib/id'
import { ahoraIso, SINC_INICIAL, type Base, type Get, type Set } from './base'
import { sliceCompras } from './compras'
import { sliceDias } from './dias'
import { sliceCuentas } from './cuentas'
import { sliceSalon } from './salon'
import { sliceReparto } from './reparto'
import { datosDePrueba } from './seed'
import { sliceSesion } from './sesion'
import { sliceSinc } from './sinc'

type Acciones = ReturnType<typeof sliceSesion> & ReturnType<typeof sliceSalon> & ReturnType<typeof sliceCuentas> & ReturnType<typeof sliceAdmin> & ReturnType<typeof sliceCompras> & ReturnType<typeof sliceReparto> & ReturnType<typeof sliceDias> & ReturnType<typeof sliceSinc>
export type Estado = Base & Acciones

const inicial = datosDePrueba()
const CAMPOS = Object.keys(inicial) as (keyof Datos)[]
export const soloDatos = (s: Base) => Object.fromEntries(CAMPOS.map((k) => [k, s[k]])) as unknown as Datos

export const useStore = create<Estado>()(
  persist<Estado, [], [], Datos & Pick<Base, 'sinc'>>(
    (setZ, getZ) => {
      /** Toda acción pasa por aquí: además de aplicarla, anota qué cambió para enviarlo al servidor. */
      const set: Set = (fn) => setZ((antes) => {
        const ahora = produce(antes, (s) => void fn(s as Base))
        if (!antes.sinc.activa || ahora === antes) return ahora
        const cambios = diferencias(antes, ahora)
        if (!cambios.length) return ahora
        const mov = { id: uid(), fecha: ahoraIso(), usuarioId: antes.usuarioId ?? ahora.usuarioId ?? '—', cambios }
        return { ...ahora, sinc: { ...ahora.sinc, cola: [...ahora.sinc.cola, mov] } }
      })
      const get: Get = getZ
      return {
        ...inicial,
        usuarioId: leerSesion(),
        edicionPlano: null,
        sinc: SINC_INICIAL,
        ...sliceSesion(set, get),
        ...sliceSalon(set, get),
        ...sliceCuentas(set, get),
        ...sliceAdmin(set, get),
        ...sliceCompras(set, get),
        ...sliceReparto(set, get),
        ...sliceDias(set, get),
        ...sliceSinc((p) => setZ(p), get),
      }
    },
    { name: CLAVE, version: 1, storage: createJSONStorage(() => almacen), partialize: (s) => ({ ...soloDatos(s), sinc: s.sinc }) },
  ),
)

useStore.subscribe((s, previo) => {
  if (s.usuarioId !== previo.usuarioId) guardarSesion(s.usuarioId)
})

/** Mantiene en sintonía las pestañas del mismo equipo (p. ej. caja en una y cocina en otra). */
if (typeof window !== 'undefined')
  window.addEventListener('storage', (e) => {
    if (e.key === CLAVE) void useStore.persist.rehydrate()
  })

export const useUsuario = (): Usuario | undefined => useStore((s) => s.usuarios.find((u) => u.id === s.usuarioId))

export function usePuede(): (p: Permiso) => boolean {
  const usuario = useUsuario()
  const perfiles = useStore((s) => s.perfiles)
  const permisos = usuario ? permisosDe(usuario, perfiles) : []
  return (p) => permisos.includes(p)
}

export const nombreUsuario = (s: Datos, id: string) => {
  const u = s.usuarios.find((x) => x.id === id)
  return u ? `${u.nombre} ${u.id}` : id
}

/** Guarda los datos de prueba en el primer arranque, para que todas las pestañas partan iguales. */
if (typeof window !== 'undefined' && !localStorage.getItem(CLAVE)) useStore.setState({})
