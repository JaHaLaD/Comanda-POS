import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { textoTicket, ticketsDe, type Ticket } from '../../domain/ticket'
import { useStore } from '../../store'
import { marcarImpresas, porImprimir, usePreferencias } from './impresion'

/** En el equipo con impresora: saca en papel las comandas que llegan de los demás, aunque la pantalla esté bloqueada. */
export function ColaImpresion() {
  const activa = usePreferencias((p) => p.recibir)
  // Dos ventanas abiertas en el mismo PC no deben imprimir lo mismo dos veces.
  const [mia, setMia] = useState(false)
  useEffect(() => {
    if (!activa) return
    if (!navigator.locks) { setMia(true); return }
    const corte = new AbortController()
    let soltar = () => {}
    navigator.locks.request('comanda-impresora', { signal: corte.signal }, () => { setMia(true); return new Promise<void>((ok) => { soltar = ok }) }).catch(() => {})
    return () => { corte.abort(); soltar(); setMia(false) }
  }, [activa])
  return activa && mia ? <Imprimir /> : null
}

function Imprimir() {
  const comandas = useStore((s) => s.comandas)
  const [turno, setTurno] = useState<{ id: string; tickets: Ticket[] }>()
  useEffect(() => {
    if (turno) return
    const k = porImprimir(comandas)[0]
    if (!k) return
    const s = useStore.getState()
    const sin = usePreferencias.getState().sinEstaciones
    const tickets = ticketsDe(k, s.estaciones.filter((e) => !sin.includes(e.id)), s.usuarios)
    if (tickets.length) setTurno({ id: k.id, tickets })
    else { marcarImpresas([k.id]); setTurno(undefined) }
  }, [comandas, turno])
  useEffect(() => {
    if (!turno) return
    const t = setTimeout(() => {
      window.print()
      // Se anota después: si el PC se apaga justo ahora, es mejor un papel repetido que uno perdido.
      marcarImpresas([turno.id])
      setTurno(undefined)
    }, 50)
    return () => clearTimeout(t)
  }, [turno])
  return turno ? createPortal(<div className="hoja-comandas de-la-cola" aria-hidden>{turno.tickets.map((t) => <pre key={t.id}>{textoTicket(t)}</pre>)}</div>, document.body) : null
}
