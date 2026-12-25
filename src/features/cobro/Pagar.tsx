import { useState } from 'react'
import { redondeoEfectivo } from '../../domain/dinero'
import { NOMBRE_METODO } from '../../domain/cierre'
import type { MetodoPago } from '../../domain/types'
import { clp } from '../../lib/formato'
import { useStore } from '../../store'
import { avisar } from '../../ui/avisos'
import { Boton, Campo, CampoNumero, Chip, Modal } from '../../ui/kit'

export interface Cargo { titulo: string; monto: number; comensalIds?: string[]; partes?: number }
const BILLETES = [1000, 2000, 5000, 10000, 20000]

export function Pagar({ cargo, onCerrar, onPagar, sinPropina }: {
  /** En delivery y retiro la propina se ofrece, pero no viene marcada. */
  sinPropina?: boolean
  cargo: Cargo; onCerrar: () => void
  onPagar: (p: { metodo: MetodoPago; propina: number; recibido?: number; habitacion?: string }) => void
}) {
  const config = useStore((s) => s.config)
  const [pct, setPct] = useState<number | null>(sinPropina ? 0 : config.propinaPct)
  const [otra, setOtra] = useState(0)
  const [metodo, setMetodo] = useState<MetodoPago>('debito')
  const [recibido, setRecibido] = useState(0)
  const [habitacion, setHabitacion] = useState('')
  const propina = pct === null ? otra : Math.round((cargo.monto * pct) / 100)
  const bruto = cargo.monto + propina
  const total = bruto + (metodo === 'efectivo' ? redondeoEfectivo(bruto) : 0)
  const metodos = (Object.keys(NOMBRE_METODO) as MetodoPago[]).filter((m) => m !== 'app' && (m !== 'habitacion' || config.canales.habitacion))
  const falta = metodo === 'efectivo' && recibido > 0 && recibido < total
  const sugeridos = [...new Set([total, ...BILLETES.map((b) => Math.ceil(total / b) * b)])].sort((a, b) => a - b).slice(0, 5)

  const pagar = () => {
    if (metodo === 'habitacion' && !habitacion.trim()) return avisar('Escribe el número de habitación.', 'error')
    onPagar({ metodo, propina, recibido: metodo === 'efectivo' && recibido ? recibido : undefined, habitacion: metodo === 'habitacion' ? habitacion.trim() : undefined })
  }
  return (
    <Modal titulo={cargo.titulo} bajada={`Consumo ${clp(cargo.monto)}`} onCerrar={onCerrar} pie={<Boton tam="lg" className="min-h-18 w-full text-xl" disabled={falta} onClick={pagar}>{falta ? `Faltan ${clp(total - recibido)}` : `Confirmar pago · ${clp(total)}`}</Boton>}>
      <h3 className="mb-2">Propina</h3>
      <div className="flex flex-wrap gap-2">
        {[...new Set([0, config.propinaPct, 15])].map((p) => <Chip key={p} activo={pct === p} onClick={() => setPct(p)}>{p ? `${p}% · ${clp(Math.round((cargo.monto * p) / 100))}` : 'Sin propina'}</Chip>)}
        <Chip activo={pct === null} onClick={() => setPct(null)}>Otro monto</Chip>
      </div>
      {pct === null && <div className="mt-3"><CampoNumero etiqueta="Propina" valor={otra} onValor={setOtra} /></div>}
      <h3 className="mt-5 mb-2">Medio de pago</h3>
      <div className="grid grid-cols-2 gap-2">
        {metodos.map((m) => <Boton key={m} tam="lg" variante={metodo === m ? 'primario' : 'borde'} aria-pressed={metodo === m} onClick={() => setMetodo(m)}>{NOMBRE_METODO[m]}</Boton>)}
      </div>
      {metodo === 'efectivo' && (
        <div className="mt-5">
          <CampoNumero etiqueta="Recibe" valor={recibido} onValor={setRecibido} />
          <div className="mt-2 flex flex-wrap gap-2">{sugeridos.map((n) => <Chip key={n} activo={recibido === n} onClick={() => setRecibido(n)}>{n === total ? 'Justo' : clp(n)}</Chip>)}</div>
          {total !== bruto && <p className="mt-2 text-sm text-tinta2">Incluye redondeo de efectivo: {clp(total - bruto)}</p>}
          {recibido > total && <p className="cifra mt-3 text-2xl font-extrabold">Vuelto {clp(recibido - total)}</p>}
        </div>
      )}
      {metodo === 'habitacion' && <Campo className="mt-5" etiqueta="Habitación" inputMode="numeric" value={habitacion} onChange={(e) => setHabitacion(e.target.value)} placeholder="304" />}
    </Modal>
  )
}
