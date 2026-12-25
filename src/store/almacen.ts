import type { StateStorage } from 'zustand/middleware'

/** Único punto de contacto con el almacenamiento del equipo. */
export const eventoSinEspacio = 'comanda:sin-espacio'

const almacenLocal: StateStorage = {
  getItem: (k) => localStorage.getItem(k),
  setItem: (k, v) => {
    try {
      localStorage.setItem(k, v)
    } catch {
      window.dispatchEvent(new Event(eventoSinEspacio))
    }
  },
  removeItem: (k) => localStorage.removeItem(k),
}

export const almacen: StateStorage = almacenLocal
export const CLAVE = 'comanda-pos'
const CLAVE_SESION = 'comanda-sesion'

export const leerSesion = () => sessionStorage.getItem(CLAVE_SESION)
export const guardarSesion = (id: string | null) =>
  id ? sessionStorage.setItem(CLAVE_SESION, id) : sessionStorage.removeItem(CLAVE_SESION)

/** El equipo trabaja con Comanda Servidor: personas y PIN los valida el PC del local. */
const CLAVE_VINCULO = 'comanda-vinculado'
const CLAVE_TOKEN = 'comanda-token'
export const vinculado = () => localStorage.getItem(CLAVE_VINCULO) === 'si'
export const marcarVinculado = (v: boolean) => (v ? localStorage.setItem(CLAVE_VINCULO, 'si') : localStorage.removeItem(CLAVE_VINCULO))

/** A qué local pertenecen los datos de este equipo (solo con Comanda Servidor). */
const CLAVE_LOCAL = 'comanda-local'
export const leerLocal = () => localStorage.getItem(CLAVE_LOCAL)
export const guardarLocal = (id: string) => localStorage.setItem(CLAVE_LOCAL, id)
/** Los datos de este equipo son del modo práctica. */
const CLAVE_PRACTICA = 'comanda-practica'
export const enPractica = () => localStorage.getItem(CLAVE_PRACTICA) === 'si'
export const marcarPractica = (v: boolean) => (v ? localStorage.setItem(CLAVE_PRACTICA, 'si') : localStorage.removeItem(CLAVE_PRACTICA))
/** Pre-ingreso de una compra a medio revisar: sacar una foto puede hacer que el celular cierre la página. Solo de este equipo. */
const CLAVE_COMPRA = 'comanda-compra'
export const leerBorradorCompra = (): string | null => localStorage.getItem(CLAVE_COMPRA + (enPractica() ? '-practica' : ''))
export const guardarBorradorCompra = (t: string | null) => {
  const k = CLAVE_COMPRA + (enPractica() ? '-practica' : '')
  try { if (t) localStorage.setItem(k, t); else localStorage.removeItem(k) } catch { /* sin espacio: sigue en pantalla */ }
}
/** Borra de este equipo todo lo de Comanda. */
export function olvidarTodo(): void {
  for (const c of [localStorage, sessionStorage]) for (const k of Object.keys(c)) if (k.startsWith('comanda')) c.removeItem(k)
}

/** Prueba de que el servidor aceptó el PIN de quien usa esta pestaña. */
export const leerToken = () => sessionStorage.getItem(CLAVE_TOKEN)
export const guardarToken = (t: string | null) =>
  t ? sessionStorage.setItem(CLAVE_TOKEN, t) : sessionStorage.removeItem(CLAVE_TOKEN)

/** Lo que guardaba la versión con Supabase: se lee una vez y se borra. */
export function quitarVinculoViejo(): string | null {
  const previo = localStorage.getItem('comanda-equipo-previo')
  for (const k of ['comanda-equipo-previo', 'comanda-equipo', 'comanda-pin-temporal']) localStorage.removeItem(k)
  marcarVinculado(false)
  guardarToken(null)
  return previo
}
