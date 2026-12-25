import { useState } from 'react'
import { unidadesDe, verCantidad } from '../../domain/insumos'
import type { Insumo, ItemReceta } from '../../domain/types'
import { CampoDecimal, Lista, useDecimal } from '../../ui/kit'

type Valor = Pick<ItemReceta, 'cantidad' | 'medida'>
const redondo = (n: number) => Math.round(n * 1000) / 1000

/** Número y unidad de una receta: gramos, kilos o «2 cucharadas». */
export function CantidadCorta({ insumo, valor, onCambio, etiqueta }: { insumo?: Insumo; valor: Valor; onCambio: (v: Valor) => void; etiqueta: string }) {
  const unidades = insumo ? unidadesDe(insumo) : []
  const [elegida, setElegida] = useState(valor.medida?.id ?? insumo?.unidad ?? 'un')
  const u = unidades.find((x) => x.id === elegida) ?? unidades[0]
  const veces = u?.medida && valor.medida?.id === u.id ? valor.medida.veces : redondo(valor.cantidad / (u?.factor ?? 1))
  const poner = (n: number, x = u) => onCambio({ cantidad: redondo(n * (x?.factor ?? 1)), ...(x?.medida && { medida: { id: x.id, veces: n } }) })
  const campo = useDecimal(veces, poner)
  return (
    <span className="flex shrink-0 items-center gap-1">
      <input aria-label={etiqueta} {...campo} className="cifra min-h-11 w-16 rounded-lg border-2 border-linea bg-panel px-2 text-right" />
      {unidades.length > 1 ? (
        <select
          aria-label="Unidad" value={u?.id} className="min-h-11 max-w-32 rounded-lg border-2 border-linea bg-panel px-1"
          // De gramos a kilos se convierte; al pasar a cucharadas se conserva el número: «2 g» casi siempre quiere ser «2 cucharadas».
          onChange={(e) => { const x = unidades.find((y) => y.id === e.target.value)!; setElegida(x.id); poner(x.medida || u?.medida ? veces : redondo(valor.cantidad / x.factor), x) }}
        >
          {unidades.map((x) => <option key={x.id} value={x.id}>{x.nombre}{x.medida ? ` (${verCantidad(x.factor, insumo!.unidad)})` : ''}</option>)}
        </select>
      ) : <span className="w-6 text-sm text-tinta2">{insumo?.unidad}</span>}
    </span>
  )
}

/** Lo mismo para la bodega: parte en kilos o litros si la cantidad es grande. */
export function CampoCantidad({ insumo, valor, onValor, etiqueta, ayuda, grande }: { insumo: Pick<Insumo, 'unidad' | 'medidas'>; valor: number; onValor: (n: number) => void; etiqueta: string; ayuda?: string; grande?: boolean }) {
  const unidades = unidadesDe(insumo)
  const [elegida, setElegida] = useState(insumo.unidad !== 'un' && (grande || valor >= 1000) ? unidades[1].id : unidades[0].id)
  const u = unidades.find((x) => x.id === elegida) ?? unidades[0]
  return (
    <div>
      <div className="flex items-end gap-2">
        <CampoDecimal etiqueta={etiqueta} className="flex-1" valor={redondo(valor / u.factor)} onValor={(n) => onValor(redondo(n * u.factor))} />
        {unidades.length > 1 && <Lista etiqueta="Unidad" className="w-32" value={u.id} onChange={(e) => setElegida(e.target.value)}>{unidades.map((x) => <option key={x.id} value={x.id}>{x.nombre}</option>)}</Lista>}
      </div>
      {ayuda && <p className="mt-1 text-sm text-tinta2">{ayuda}</p>}
    </div>
  )
}
