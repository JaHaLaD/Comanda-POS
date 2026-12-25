import { MonitorSmartphone, Plus } from 'lucide-react'
import { useCallback, useEffect, useState } from 'react'
import { fechaHora } from '../../lib/formato'
import { llamar, SIN_RED } from '../../nube/cliente'
import { usePuerta } from '../../nube/local'
import { SIN_SERVIDOR } from '../../nube/modo'
import { leerToken } from '../../store/almacen'
import { confirmar, resultado } from '../../ui/avisos'
import { Boton, Modal, Panel } from '../../ui/kit'

interface Equipo { id: string; nombre: string; creado: number; visto: number; este: boolean }
const pedir = async <T extends object>(f: string, datos: object = {}): Promise<T | string> => {
  const r = await llamar<T>(f, { p_token: leerToken() ?? '', ...datos })
  return r === SIN_RED ? SIN_SERVIDOR : 'error' in r ? (r.error as string) : (r as T)
}

/** Qué equipos pueden entrar al servidor del local. */
export function Servidor() {
  const [equipos, setEquipos] = useState<Equipo[]>()
  const [error, setError] = useState<string>()
  const [codigo, setCodigo] = useState<{ codigo: string; vence: number }>()
  const direcciones = usePuerta((p) => p.direcciones)
  const cargar = useCallback(async () => {
    const r = await pedir<{ equipos: Equipo[] }>('equipos_listar')
    if (typeof r === 'string') setError(r)
    else { setError(undefined); setEquipos(r.equipos) }
  }, [])
  useEffect(() => { void cargar() }, [cargar])
  const crear = async () => {
    const r = await pedir<{ codigo: string; vence: number }>('equipos_codigo')
    if (typeof r === 'string') resultado(r)
    else setCodigo(r)
  }
  const anular = async (e: Equipo) => {
    if (!(await confirmar({ titulo: `¿Quitar el acceso a ${e.nombre}?`, detalle: 'Deja de conectarse de inmediato y se borran los datos que guarda. Lo que tenga sin enviar se pierde.', accion: 'Quitar acceso', peligro: true }))) return
    const r = await pedir('equipos_anular', { p_id: e.id })
    resultado(typeof r === 'string' ? r : undefined, 'Acceso quitado')
    void cargar()
  }
  return (
    <Panel titulo="Equipos autorizados" bajada="Solo estos equipos pueden entrar, aunque otras personas usen el mismo wifi.">
      <p role="alert" className="mb-2 font-semibold text-peligro empty:hidden">{error}</p>
      <ul className="mb-3 divide-y divide-linea">
        {equipos?.map((e) => (
          <li key={e.id} className="flex items-center gap-3 py-3">
            <MonitorSmartphone size={22} className="shrink-0" />
            <div className="min-w-0 flex-1">
              <strong className="block break-words">{e.nombre}</strong>
              <span className="block text-sm text-tinta2">{e.este ? 'Este equipo' : `Visto: ${fechaHora(new Date(e.visto).toISOString())}`}</span>
            </div>
            {!e.este && <Boton variante="peligro" tam="sm" aria-label={`Quitar acceso a ${e.nombre}`} onClick={() => void anular(e)}>Quitar</Boton>}
          </li>
        ))}
      </ul>
      <Boton className="w-full" onClick={() => void crear()}><Plus size={20} /> Autorizar otro equipo</Boton>
      {codigo && (
        <Modal titulo="Autorizar otro equipo" ancho="max-w-md" onCerrar={() => { setCodigo(undefined); void cargar() }} bajada="El código sirve para un solo equipo y vence en 10 minutos.">
          <ol className="list-decimal space-y-3 pl-5">
            <li>Conecta el otro equipo al wifi del local.</li>
            <li>
              {direcciones.length ? <>Abre en su navegador <strong className="block break-all">{direcciones.join(' o ')}</strong></> : 'El servidor todavía atiende solo a este PC. Ábrelo a la red para sumar otros equipos.'}
            </li>
            <li>Escribe este código: <strong className="cifra mt-2 block rounded-2xl bg-suave py-4 text-center text-3xl tracking-widest">{codigo.codigo.slice(0, 4)}-{codigo.codigo.slice(4)}</strong></li>
          </ol>
        </Modal>
      )}
    </Panel>
  )
}
