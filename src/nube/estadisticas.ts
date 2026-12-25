import { acumular, type Estadisticas } from '../domain/estadisticas'
import { useStore } from '../store'
import { leerToken } from '../store/almacen'
import { llamar, SIN_RED } from './cliente'
import { LOCAL } from './modo'
import { sincronizarAhora } from './sincronizar'

/** Los equipos guardan solo los últimos días: el historial completo lo suma el PC. */
export async function pedirEstadisticas(desde: string, hasta: string): Promise<Estadisticas | { error: string }> {
  if (LOCAL) {
    const r = await llamar<{ datos: Estadisticas }>('estadisticas', { p_desde: desde, p_hasta: hasta, p_token: leerToken() })
    return r === SIN_RED ? { error: 'No hay conexión con el PC del local. Las estadísticas se calculan ahí.' } : 'error' in r ? r : r.datos
  }
  const s = useStore.getState()
  const a = acumular(s, desde, hasta)
  s.cuentas.forEach(a.sumar)
  return a.resultado()
}

/** Espera a que lo pendiente llegue al PC, sin quedarse pegado si no hay conexión. */
export async function enviarYa(): Promise<void> {
  for (let i = 0; i < 15 && useStore.getState().sinc.cola.length; i++) {
    await sincronizarAhora()
    if (useStore.getState().sinc.cola.length) await new Promise((r) => setTimeout(r, 200))
  }
}
