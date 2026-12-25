import { ArrowRightLeft, Ban, BellRing, CheckCheck, ChefHat, ChevronDown, Minus, Pencil, Plus, ShoppingBasket, type LucideIcon } from 'lucide-react'
import { useState } from 'react'
import { activos, desglose, participantes, raizDe, sumar, totalLinea, unidades, vigentes } from '../../domain/cuenta'
import type { Comanda, Cuenta, Linea } from '../../domain/types'
import { clp, plural } from '../../lib/formato'
import { useStore } from '../../store'
import { resultado } from '../../ui/avisos'
import { BotonIcono, Segmentos } from '../../ui/kit'
import { fondoTonos, Punto, Puntos } from '../../ui/Tonos'

type Avance = 'nuevo' | 'listo' | 'preparando' | 'pendiente' | 'entregado'
/** Lo más atrasado manda: un combo está listo cuando todas sus partes lo están. */
const ORDEN: Avance[] = ['pendiente', 'preparando', 'listo', 'entregado']
export function avanceDe(l: Linea, comandas: Comanda[]): Avance {
  if (l.estado === 'borrador') return 'nuevo'
  const e = comandas.flatMap((k) => k.items).filter((i) => i.lineaId === raizDe(l) && i.estado !== 'anulado').map((i) => ORDEN.indexOf(i.estado as Avance))
  return e.length ? ORDEN[Math.min(...e)] : 'pendiente'
}
const NOMBRE: Record<Avance, string> = { nuevo: 'Por enviar', pendiente: 'En cola', preparando: 'Preparando', listo: 'Listo', entregado: 'Entregado' }
const ETAPAS: { id: string; titulo: string; de: Avance[]; Icono: LucideIcon; cabeza: string; caja: string }[] = [
  { id: 'nuevo', titulo: 'Por enviar', de: ['nuevo'], Icono: ShoppingBasket, cabeza: 'bg-accion text-accion-tx', caja: 'border-accion' },
  { id: 'listo', titulo: 'Listo para servir', de: ['listo'], Icono: BellRing, cabeza: 'bg-libre text-libre-tx', caja: 'border-libre-borde' },
  { id: 'cocina', titulo: 'En preparación', de: ['pendiente', 'preparando'], Icono: ChefHat, cabeza: 'bg-suave', caja: 'border-linea' },
  { id: 'entregado', titulo: 'Entregado', de: ['entregado'], Icono: CheckCheck, cabeza: 'bg-suave text-tinta2', caja: 'border-linea' },
]
export type AccionLinea = { tipo: 'nota' | 'mover' | 'anular'; linea: Linea }

/** El pedido de la mesa separado por lo que falta hacer con cada cosa. */
export function Carrito({ cuenta, onAccion }: { cuenta: Cuenta; onAccion: (a: AccionLinea) => void }) {
  const comandas = useStore((s) => s.comandas).filter((k) => k.cuentaId === cuenta.id)
  const [vista, setVista] = useState<'avance' | 'persona'>('avance')
  const [verEntregado, setVerEntregado] = useState(false)
  const gente = activos(cuenta)
  const esMesa = cuenta.canal === 'mesa'
  const varios = esMesa && cuenta.comensales.length > 1
  // Primero lo compartido y luego en el orden de los nombres.
  const lugar = (l: Linea) => cuenta.comensales.findIndex((c) => c.id === l.comensalId)
  const filas = vigentes(cuenta).map((l) => ({ l, avance: avanceDe(l, comandas) })).sort((a, b) => lugar(a.l) - lugar(b.l))
  const hayNuevos = filas.some((f) => f.avance === 'nuevo')
  const lista = (fs: typeof filas) => (
    <ul className="divide-y divide-linea px-2 sm:px-3">
      {fs.map(({ l, avance }) => <Fila key={l.id} cuenta={cuenta} l={l} avance={avance} vista={vista} movible={esMesa && gente.length > 1} varios={varios} onAccion={onAccion} />)}
    </ul>
  )
  const total = (fs: typeof filas) => <span className="cifra shrink-0">{clp(sumar(fs.map((f) => f.l)))}</span>

  if (cuenta.canal === 'mostrador') return filas.length ? <div className="-mx-2 sm:-mx-3">{lista(filas)}</div> : null
  return (
    <div className="space-y-3">
      {varios && filas.length > 0 && (
        <Segmentos etiqueta="Ordenar el pedido" valor={vista} onCambio={setVista} opciones={[{ id: 'avance', nombre: 'Por estado' }, { id: 'persona', nombre: 'Por persona' }]} />
      )}
      {vista === 'avance' && ETAPAS.map((e) => {
        const fs = filas.filter((f) => e.de.includes(f.avance))
        if (!fs.length) return null
        const Icono = e.Icono
        // Lo ya servido no estorba mientras se arma un pedido nuevo.
        const plegable = e.id === 'entregado' && hayNuevos
        const abierto = !plegable || verEntregado
        const cabeza = (
          <>
            <Icono size={19} className="shrink-0" />
            <span className="min-w-0 flex-1 text-left">{e.titulo} <span className="font-normal">· {unidades(fs.map((f) => f.l))}</span></span>
            {total(fs)}
            {plegable && <ChevronDown size={19} className={`shrink-0 transition ${abierto ? 'rotate-180' : ''}`} />}
          </>
        )
        const clase = `flex min-h-11 w-full items-center gap-2 px-3 font-bold ${e.cabeza}`
        return (
          <section key={e.id} aria-label={e.titulo} className={`overflow-hidden rounded-2xl border-2 ${e.caja}`}>
            {plegable
              ? <h3><button type="button" className={clase} aria-expanded={abierto} onClick={(ev) => { const caja = ev.currentTarget.closest('section'); setVerEntregado(!abierto); requestAnimationFrame(() => caja?.scrollIntoView({ block: 'nearest', behavior: 'smooth' })) }}>{cabeza}</button></h3>
              : <h3 className={clase}>{cabeza}</h3>}
            {abierto && lista(fs)}
          </section>
        )
      })}
      {vista === 'persona' && [null, ...cuenta.comensales.map((c) => c.id)].map((id) => {
        const fs = filas.filter((f) => f.l.comensalId === id)
        if (!fs.length) return null
        const orden: Avance[] = ['nuevo', 'listo', 'preparando', 'pendiente', 'entregado']
        fs.sort((a, b) => orden.indexOf(a.avance) - orden.indexOf(b.avance))
        const nombre = id ? cuenta.comensales.find((c) => c.id === id)!.nombre : 'Compartido'
        return (
          <section key={id ?? 'todos'} aria-label={nombre} className="overflow-hidden rounded-2xl border-2 border-linea">
            <h3 className="flex min-h-11 items-center gap-2 bg-suave px-3 py-1.5 font-bold">
              {id ? <Punto cuenta={cuenta} id={id} /> : <Puntos cuenta={cuenta} ids={gente.map((c) => c.id)} />}
              <span className="min-w-0 flex-1 break-words">{nombre}</span>{total(fs)}
            </h3>
            {lista(fs)}
          </section>
        )
      })}
    </div>
  )
}

/** Una línea del pedido: cantidad con el color de la persona, nombre, botones y precio. */
function Fila({ cuenta, l, avance, vista, movible, varios, onAccion }: {
  cuenta: Cuenta; l: Linea; avance: Avance; vista: 'avance' | 'persona'; movible: boolean; varios: boolean; onAccion: (a: AccionLinea) => void
}) {
  const cambiar = useStore((s) => s.cambiarCantidad)
  const nuevo = avance === 'nuevo'
  const d = desglose(l)
  const ids = participantes(cuenta, l)
  const de = (id: string) => cuenta.comensales.find((c) => c.id === id)?.nombre ?? ''
  const quien = l.comensalId ? de(l.comensalId) : ids.length < activos(cuenta).length ? `Entre ${ids.map(de).join(', ')}` : 'Todos'
  const Icono = ({ titulo, onClick, children, className = '' }: { titulo: string; onClick: () => void; children: React.ReactNode; className?: string }) =>
    <BotonIcono titulo={`${titulo} ${l.nombre}`} onClick={onClick} className={`bg-suave ${nuevo ? 'size-10!' : 'size-9! sm:size-10!'} text-tinta ${className}`}>{children}</BotonIcono>
  const detalles = [
    l.mods.map((m) => m.nombre).join(' · '), l.promo?.nombre,
    d.item > 0 && `${l.motivoDescuento ?? 'Descuento'} (−${clp(d.item)})`, d.cuenta > 0 && `A toda la cuenta · ${l.motivoCuenta} (−${clp(d.cuenta)})`,
  ].filter(Boolean) as string[]
  const pie = <Pie {...{ vista, avance, quien, varios }} />
  return (
    <li className={`flex flex-wrap items-center gap-x-1.5 gap-y-1 py-2 sm:gap-x-2 ${avance === 'entregado' ? 'text-tinta2' : ''}`}>
      <div className={`flex min-w-0 gap-2 ${nuevo ? 'basis-full sm:flex-1 sm:basis-0' : 'flex-1'}`}>
        <span
          aria-label={plural(l.cantidad, 'unidad', 'unidades')} style={varios ? fondoTonos(cuenta, ids) : undefined}
          className="cifra grid h-7 min-w-7 shrink-0 place-items-center rounded-full border-2 border-linea px-1 text-sm leading-none font-extrabold text-tinta"
        >{l.cantidad}</span>
        <div className="min-w-0 flex-1 self-center">
          <div className="flex items-baseline justify-between gap-2">
            <p className="min-w-0 text-[.94rem] leading-snug font-bold break-words sm:text-base">{l.nombre}</p>
            {nuevo && <div className="max-w-[45%] shrink-0 text-right sm:hidden">{pie}</div>}
          </div>
          {detalles.map((t) => <p key={t} className="text-sm leading-snug break-words text-tinta2">{t}</p>)}
          {l.nota && <p className="text-sm leading-snug font-semibold break-words">«{l.nota}»</p>}
          <div className={nuevo ? 'hidden sm:block' : ''}>{pie}</div>
        </div>
      </div>
      <div className={`flex shrink-0 gap-1 ${nuevo ? 'ml-auto' : ''}`}>
        {nuevo && <Icono titulo="Escribir nota en" onClick={() => onAccion({ tipo: 'nota', linea: l })}><Pencil size={17} /></Icono>}
        {movible && <Icono titulo="Mover" onClick={() => onAccion({ tipo: 'mover', linea: l })}><ArrowRightLeft size={17} /></Icono>}
        {nuevo && <Icono titulo="Quitar uno de" onClick={() => cambiar(cuenta.id, l.id, -1)}><Minus size={17} /></Icono>}
        {nuevo && <Icono titulo="Agregar uno de" onClick={() => resultado(cambiar(cuenta.id, l.id, 1))}><Plus size={17} /></Icono>}
        {!nuevo && <Icono titulo="Anular" className="text-peligro!" onClick={() => onAccion({ tipo: 'anular', linea: l })}><Ban size={17} /></Icono>}
      </div>
      <p className="cifra min-w-14 shrink-0 text-right text-[.94rem] font-bold sm:min-w-15 sm:text-base">
        {totalLinea(l) < d.bruto && <s className="block text-xs font-normal text-tinta2">{clp(d.bruto)}</s>}{clp(totalLinea(l))}
      </p>
    </li>
  )
}

/** Lo que el título de la sección no dice: de quién es, o cómo va. */
function Pie({ vista, avance, quien, varios }: { vista: 'avance' | 'persona'; avance: Avance; quien: string; varios: boolean }) {
  const estado = vista === 'persona' || avance === 'preparando' || avance === 'pendiente' ? NOMBRE[avance] : ''
  const t = [vista === 'avance' && varios && quien, vista === 'persona' && quien.startsWith('Entre') && quien].filter(Boolean).join('')
  if (!t && !estado) return null
  return (
    <p className="text-sm leading-snug break-words text-tinta2">
      {t}{t && estado && ' · '}{estado && <span className={avance === 'preparando' || avance === 'listo' || avance === 'nuevo' ? 'font-semibold text-tinta' : ''}>{estado}</span>}
    </p>
  )
}
