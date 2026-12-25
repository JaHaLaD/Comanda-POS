import { Printer } from 'lucide-react'
import { createPortal } from 'react-dom'
import { direccionMapa, enlaceMapa, repartoDe, textoEtiqueta } from '../../domain/reparto'
import type { Cuenta } from '../../domain/types'
import { plural } from '../../lib/formato'
import { useStore } from '../../store'
import { Boton, Modal } from '../../ui/kit'
import { Qr } from '../../ui/Qr'

/** Para pegar en la bolsa, en papel de 80 mm. */
export function Etiquetas({ cuentas, onCerrar }: { cuentas: Cuenta[]; onCerrar: () => void }) {
  const hojas = cuentas.map((c) => <Hoja key={c.id} cuenta={c} />)
  return (
    <>
      <Modal
        titulo={cuentas.length === 1 ? 'Etiqueta para la bolsa' : 'Etiquetas para las bolsas'} bajada={plural(cuentas.length, 'etiqueta', 'etiquetas')} onCerrar={onCerrar} ancho="max-w-md"
        pie={<div className="flex gap-2"><Boton variante="borde" className="flex-1" onClick={() => window.print()}><Printer size={20} /> Imprimir</Boton><Boton className="flex-1" onClick={onCerrar}>Listo</Boton></div>}
      >
        <div className="space-y-4">{hojas}</div>
      </Modal>
      {createPortal(<div className="hoja-comandas" aria-hidden>{hojas}</div>, document.body)}
    </>
  )
}
const TIPO = { delivery: 'DELIVERY', retiro: 'RETIRO', habitacion: 'HABITACIÓN' }
function Hoja({ cuenta: c }: { cuenta: Cuenta }) {
  const config = useStore((s) => s.config)
  const r = repartoDe(config)
  const direccion = direccionMapa(c, r)
  return (
    <div className="etiqueta @container bg-suave py-3">
      <p className="text-center text-sm font-bold break-words">{config.nombreLocal}</p>
      <p className="cifra text-center text-5xl leading-tight font-extrabold break-all">{c.app?.codigo || `#${c.folio}`}</p>
      <p className="mb-2 text-center text-xl font-extrabold">{c.app ? c.app.nombre.toUpperCase() : TIPO[c.canal as keyof typeof TIPO]}</p>
      <pre className="ticket papel">{textoEtiqueta(c)}</pre>
      {c.canal === 'delivery' && r.qr && c.cliente?.direccion && (
        <div className="mt-2 text-center">
          <Qr texto={enlaceMapa(direccion)} nombre={`Mapa a ${direccion}`} className="mx-auto w-36 bg-white" />
          <p className="text-sm font-bold">Escanea para ver la ruta</p>
        </div>
      )}
    </div>
  )
}
