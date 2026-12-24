import { CircleAlert, CircleCheck } from 'lucide-react'
import { useEffect, useRef } from 'react'
import { create } from 'zustand'
import { Boton, Modal } from './kit'

interface Aviso { id: number; texto: string; tipo: 'ok' | 'error' }
interface Confirmacion { titulo: string; detalle?: string; accion: string; peligro?: boolean; resolver: (v: boolean) => void }

const useAvisos = create<{ aviso: Aviso | null; confirmacion: Confirmacion | null }>(() => ({ aviso: null, confirmacion: null }))
let n = 0

export const avisar = (texto: string, tipo: Aviso['tipo'] = 'ok') => useAvisos.setState({ aviso: { id: ++n, texto, tipo } })

/** Muestra el error si existe; devuelve true cuando la acción salió bien. */
export function resultado(error: string | undefined, exito?: string): boolean {
  if (error) avisar(error, 'error')
  else if (exito) avisar(exito)
  return !error
}

export const confirmar = (c: Omit<Confirmacion, 'resolver'>) =>
  new Promise<boolean>((resolver) => useAvisos.setState({ confirmacion: { ...c, resolver } }))

export function CapaAvisos() {
  const { aviso, confirmacion } = useAvisos()
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const el = ref.current
    if (!aviso || !el) return
    // Reabrir el popover lo pone por encima de cualquier diálogo.
    el.showPopover?.()
    const t = setTimeout(() => useAvisos.setState({ aviso: null }), aviso.tipo === 'error' ? 5000 : 2600)
    return () => { clearTimeout(t); if (el.matches(':popover-open')) el.hidePopover() }
  }, [aviso])
  const responder = (v: boolean) => {
    confirmacion?.resolver(v)
    useAvisos.setState({ confirmacion: null })
  }
  return (
    <>
      <div ref={ref} popover="manual" role="status" className="pointer-events-none fixed inset-x-0 top-3 bottom-auto m-0 w-full justify-center px-4 open:flex">
        {aviso && (
          <div key={aviso.id} className={`anim-subir flex max-w-md items-center gap-3 rounded-2xl px-4 py-3 font-semibold shadow-xl ${aviso.tipo === 'error' ? 'bg-[#8f1d16] text-white' : 'bg-[#0d5527] text-white'}`}>
            {aviso.tipo === 'error' ? <CircleAlert className="shrink-0" /> : <CircleCheck className="shrink-0" />}
            {aviso.texto}
          </div>
        )}
      </div>
      {confirmacion && (
        <Modal titulo={confirmacion.titulo} bajada={confirmacion.detalle} onCerrar={() => responder(false)} ancho="max-w-md">
          <div className="flex gap-3">
            <Boton variante="borde" className="flex-1" onClick={() => responder(false)}>Cancelar</Boton>
            <Boton variante={confirmacion.peligro ? 'peligro' : 'primario'} className="flex-1" onClick={() => responder(true)}>{confirmacion.accion}</Boton>
          </div>
        </Modal>
      )}
    </>
  )
}
