import { claveTelefono, fichaDe, type FichaCliente } from '../domain/reparto'
import { useStore } from '../store'
import { leerToken } from '../store/almacen'
import { llamar, SIN_RED } from './cliente'
import { LOCAL } from './modo'

/** El historial completo está en el PC; sin conexión se busca en lo que este equipo recuerda. */
export async function buscarCliente(telefono: string): Promise<FichaCliente | undefined> {
  const clave = claveTelefono(telefono)
  if (!clave) return
  if (LOCAL) {
    const r = await llamar<{ ficha?: FichaCliente }>('buscar_cliente', { p_clave: clave, p_token: leerToken() })
    if (r !== SIN_RED && !('error' in r)) return r.ficha
  }
  return fichaDe(useStore.getState().cuentas.filter((c) => c.cliente?.clave === clave))
}
export async function borrarCliente(telefono: string): Promise<string | undefined> {
  const clave = claveTelefono(telefono)
  if (!clave) return 'Escribe el teléfono completo.'
  if (!LOCAL) return useStore.getState().olvidarCliente(clave)
  const r = await llamar<{ ok: true }>('borrar_cliente', { p_clave: clave, p_token: leerToken() })
  return r === SIN_RED ? 'No hay conexión con el PC del local.' : 'error' in r ? r.error : undefined
}
