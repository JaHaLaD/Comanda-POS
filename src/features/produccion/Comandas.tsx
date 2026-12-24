import { Printer } from 'lucide-react'
import { useEffect, useRef } from 'react'
import { createPortal } from 'react-dom'
import { textoTicket, type Ticket } from '../../domain/ticket'
import { plural } from '../../lib/formato'
import { Boton, Modal } from '../../ui/kit'

const CLAVE_IMPRIMIR = 'comanda-imprimir-al-enviar'
/** Preferencia de este equipo, no del local: solo sirve donde hay impresora. */
export const imprimeAlEnviar = () => localStorage.getItem(CLAVE_IMPRIMIR) === 'si'
export const guardarImprimeAlEnviar = (v: boolean) => localStorage.setItem(CLAVE_IMPRIMIR, v ? 'si' : 'no')

/** Vista previa e impresión de 80 mm, una hoja por estación. */
export function Comandas({ tickets, titulo, auto = false, onCerrar }: { tickets: Ticket[]; titulo: string; auto?: boolean; onCerrar: () => void }) {
  const lanzada = useRef(false)
  useEffect(() => {
    if (!auto || lanzada.current) return
    lanzada.current = true
    window.print()
  }, [auto])
  return (
    <>
      <Modal
        titulo={tickets.length === 1 ? 'Comanda' : 'Comandas por estación'} bajada={`${titulo} · ${plural(tickets.length, 'comanda', 'comandas')}`} onCerrar={onCerrar} ancho="max-w-md"
        pie={<div className="flex gap-2"><Boton variante="borde" className="flex-1" onClick={() => window.print()}><Printer size={20} /> Imprimir</Boton><Boton className="flex-1" onClick={onCerrar}>Listo</Boton></div>}
      >
        <div className="@container space-y-4">
          {tickets.map((t) => <pre key={t.id} aria-label={t.area} className="ticket papel bg-suave py-3">{textoTicket(t)}</pre>)}
        </div>
      </Modal>
      {createPortal(<div className="hoja-comandas" aria-hidden>{tickets.map((t) => <pre key={t.id}>{textoTicket(t)}</pre>)}</div>, document.body)}
    </>
  )
}
