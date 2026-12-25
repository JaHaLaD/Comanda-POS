import { Bell, CalendarX, Copy } from 'lucide-react'
import { useMemo, useState } from 'react'
import { alertasDe, fechaLocal, optimoDe, rendimientoDe, verCantidad, type Lote, type Sugerencia } from '../domain/insumos'
import { plural } from '../lib/formato'
import { usePuede, useStore } from '../store'
import { avisar, confirmar } from '../ui/avisos'
import { ir, useAhora } from '../ui/hooks'
import { Boton, Modal, Vacio } from '../ui/kit'

const PASTILLA = 'cifra grid h-4.5 min-w-4.5 place-items-center rounded-full px-1 text-[11px] leading-none font-bold'

/** Campana fija de inventario: rojo agotado o crítico, amarillo bajo el mínimo, morado por vencer. */
export function Alertas() {
  const permitido = usePuede()('inventario')
  const [insumos, compras, config] = [useStore((s) => s.insumos), useStore((s) => s.compras), useStore((s) => s.config)]
  const hoy = fechaLocal(useAhora())
  const a = useMemo(() => alertasDe(insumos, compras, config, hoy), [insumos, compras, config, hoy])
  const [abierto, setAbierto] = useState(false)
  if (!permitido) return null
  const total = a.criticos + a.bajos + a.porVencer.length
  return (
    <>
      <button
        type="button" onClick={() => setAbierto(true)}
        aria-label={total ? `Alertas de inventario: ${plural(a.criticos, 'crítico', 'críticos')}, ${plural(a.bajos, 'bajo', 'bajos')}, ${a.porVencer.length} por vencer` : 'Inventario sin alertas'}
        className="flex min-h-11 min-w-11 shrink-0 flex-col items-center justify-center gap-0.5 rounded-xl px-1 hover:bg-suave sm:flex-row sm:gap-1.5 sm:px-2"
      >
        <Bell size={20} className={total ? '' : 'text-tinta2'} />
        {total > 0 && (
          <span className="flex gap-0.5">
            {a.criticos > 0 && <span className={`${PASTILLA} bg-atrasada text-atrasada-tx`}>{a.criticos}</span>}
            {a.bajos > 0 && <span className={`${PASTILLA} bg-[#ffd23f] text-[#2a1f00]`}>{a.bajos}</span>}
            {a.porVencer.length > 0 && <span className={`${PASTILLA} bg-reservada text-reservada-tx`}>{a.porVencer.length}</span>}
          </span>
        )}
      </button>
      {abierto && <Reposicion {...a} onCerrar={() => setAbierto(false)} />}
    </>
  )
}

function Reposicion({ reponer, porVencer, onCerrar }: ReturnType<typeof alertasDe> & { onCerrar: () => void }) {
  const cerrarLote = useStore((s) => s.cerrarLote)
  const lista = reponer.filter((x) => x.comprar > 0)
  const copiar = async () => {
    const t = lista.map((x) => `• ${x.insumo.nombre}: ${verCantidad(x.comprar, x.insumo.unidad)}`).join('\n')
    try { await navigator.clipboard.writeText(t); avisar('Lista copiada') } catch { avisar('Este navegador no dejó copiar la lista.', 'error') }
  }
  const botar = async (l: Lote) => {
    if (await confirmar({ titulo: `¿Botar ${verCantidad(l.quedan, l.insumo.unidad)} de ${l.insumo.nombre}?`, detalle: 'Se descuenta del stock como merma por vencimiento.', accion: 'Botar', peligro: true })) cerrarLote(l.compraId, l.lineaId, l.quedan)
  }
  const cuando = (d: number) => (d < 0 ? `Venció hace ${plural(-d, 'día', 'días')}` : d === 0 ? 'Vence hoy' : `Vence en ${plural(d, 'día', 'días')}`)
  return (
    <Modal
      titulo="Lista Sugerida de Reposición" bajada="Cuánto comprar para volver al stock óptimo, contando lo que se pierde al limpiar." onCerrar={onCerrar} ancho="max-w-2xl"
      pie={<div className="flex gap-2"><Boton variante="borde" className="flex-1" disabled={!lista.length} onClick={() => void copiar()}><Copy size={18} /> Copiar lista</Boton><Boton className="flex-1" onClick={() => { onCerrar(); ir('compras') }}>Ir a Compras</Boton></div>}
    >
      {!reponer.length && !porVencer.length && <Vacio>Todo está sobre el mínimo y nada vence pronto.</Vacio>}
      <div className="space-y-5">
        <Grupo titulo="Crítico o agotado" color="bg-atrasada" lista={reponer.filter((x) => x.nivel === 'critico')} />
        <Grupo titulo="Stock bajo" color="bg-[#ffd23f]" lista={reponer.filter((x) => x.nivel === 'bajo')} />
        {porVencer.length > 0 && (
          <section>
            <h3 className="flex items-center gap-2 text-lg"><span className="size-3 rounded-full bg-reservada" /> Próximos a vencer</h3>
            <p className="text-sm text-tinta2">Cantidad estimada: supone que siempre se usa primero lo que vence antes.</p>
            <ul className="divide-y divide-linea">
              {porVencer.map((l) => (
                <li key={l.lineaId} className="flex flex-wrap items-center gap-x-3 gap-y-2 py-3">
                  <CalendarX size={20} className={l.dias < 0 ? 'text-peligro' : 'text-tinta2'} />
                  <span className="min-w-40 flex-1"><strong className="block">{l.insumo.nombre}</strong><span className="text-sm text-tinta2"><b className={l.dias <= 0 ? 'text-peligro' : ''}>{cuando(l.dias)}</b> · quedan unos {verCantidad(l.quedan, l.insumo.unidad)} · {l.proveedor}</span></span>
                  <span className="flex gap-2"><Boton tam="sm" variante="borde" onClick={() => cerrarLote(l.compraId, l.lineaId)}>Ya se usó</Boton><Boton tam="sm" variante="peligro" onClick={() => void botar(l)}>Botar</Boton></span>
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>
    </Modal>
  )
}

const Grupo = ({ titulo, color, lista }: { titulo: string; color: string; lista: Sugerencia[] }) => lista.length ? (
  <section>
    <h3 className="flex items-center gap-2 text-lg"><span className={`size-3 rounded-full ${color}`} /> {titulo}</h3>
    <ul className="divide-y divide-linea">
      {lista.map(({ insumo: i, stock, comprar }) => (
        <li key={i.id} className="flex items-center gap-3 py-3">
          <span className="min-w-0 flex-1">
            <strong className="block">{i.nombre}</strong>
            <span className="cifra block text-sm text-tinta2">Hay {verCantidad(stock, i.unidad)} · mínimo {verCantidad(i.minimo, i.unidad)} · óptimo {verCantidad(optimoDe(i), i.unidad)}{rendimientoDe(i) < 100 && ` · rinde ${rendimientoDe(i)}%`}</span>
          </span>
          <span className="text-right">{comprar > 0 ? <><span className="block text-xs text-tinta2">Comprar</span><strong className="cifra text-lg whitespace-nowrap">{verCantidad(comprar, i.unidad)}</strong></> : <span className="text-sm text-tinta2">Define un mínimo</span>}</span>
        </li>
      ))}
    </ul>
  </section>
) : null
