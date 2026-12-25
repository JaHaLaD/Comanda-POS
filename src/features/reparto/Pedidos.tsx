import { Bike, ChevronRight, Pencil, Plus, Receipt, ShoppingBag, Tag, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { borradores, destinoDe, saldoCuenta, totalCuenta, totalLinea, vigentes, envioDe } from '../../domain/cuenta'
import { conApps, esPedido, faseDe, FASES, siguienteItem, type CanalPedido, type Fase } from '../../domain/reparto'
import { jornadaDe, minutosDesde } from '../../domain/tiempo'
import type { Cuenta } from '../../domain/types'
import { clp, duracion, hora } from '../../lib/formato'
import { usePuede, useStore } from '../../store'
import { pedirAutorizacion } from '../../ui/autorizacion'
import { resultado } from '../../ui/avisos'
import { ir, useAhora } from '../../ui/hooks'
import { Boton, Chip, Modal, Segmentos, Vacio } from '../../ui/kit'
import { BuzonApps } from './BuzonApps'
import { Etiquetas } from './Etiqueta'
import { FichaPedido, NOMBRE_PEDIDO } from './FichaPedido'
import { Despachar, Rendir } from './Salidas'

const MOTIVOS = ['El cliente canceló', 'No se pudo entregar', 'Dirección equivocada', 'Error al anotar']
const VACIOS: Record<Fase, string> = { nuevo: 'Nada nuevo.', preparacion: 'Nada en preparación.', listo: 'Nada listo.', camino: 'Nadie en camino.', entregado: 'Aún no hay entregas.' }

export function Pedidos() {
  const s = useStore()
  const puede = usePuede()
  const ahora = useAhora()
  const jornada = jornadaDe(ahora, s.config.horaCorte)
  const canales = (['delivery', 'retiro', 'habitacion'] as const).filter((c) => s.config.canales[c])
  const apps = conApps(s.config) && puede('cobrar')
  const [vista, setVista] = useState<'tablero' | 'apps'>('tablero')
  const [filtro, setFiltro] = useState<CanalPedido | null>(null)
  const [fase, setFase] = useState<Fase>('nuevo')
  const [nuevo, setNuevo] = useState(false)
  const [detalle, setDetalle] = useState<string | null>(null)
  const [despacho, setDespacho] = useState<string | null>(null)
  const [rinde, setRinde] = useState<string | null>(null)

  const deHoy = s.cuentas.filter((c) => esPedido(c) && c.estado !== 'anulada' && vigentesOApp(c) && (c.estado !== 'cerrada' || jornadaDe(new Date(c.cerradaEn ?? c.abiertaEn), s.config.horaCorte) === jornada))
  const filtros = (['delivery', 'retiro', 'habitacion', 'app'] as const).filter((k) => (k === 'app' ? conApps(s.config) : s.config.canales[k]) || deHoy.some((c) => c.canal === k))
  const visibles = deHoy.filter((c) => !filtro || c.canal === filtro)
  const urgencia = (c: Cuenta) => c.reparto?.para ?? c.abiertaEn
  const columnas = FASES.filter((f) => f.id !== 'camino' || filtros.includes('delivery')).map((f) => ({
    ...f, cs: visibles.filter((c) => faseDe(c, s.comandas) === f.id).sort((a, b) => (f.id === 'entregado' ? (b.reparto?.entregadoEn ?? '').localeCompare(a.reparto?.entregadoEn ?? '') : urgencia(a).localeCompare(urgencia(b)))),
  }))
  const abierto = s.cuentas.find((c) => c.id === detalle)
  const salida = s.salidas.find((x) => x.id === rinde && !x.rendidaEn)
  const accion = (c: Cuenta, f: Fase) => accionDe(c, f, { despachar: setDespacho, rendir: setRinde })

  function accionDe(c: Cuenta, f: Fase, a: { despachar: (id: string) => void; rendir: (id: string) => void }): { texto: string; hacer: () => void } | undefined {
    const sinEnviar = borradores(c).length
    if (f !== 'camino' && f !== 'entregado' && (sinEnviar || !vigentes(c).length)) return { texto: sinEnviar ? 'Enviar a cocina' : 'Agregar productos', hacer: () => ir(`cuenta/${c.id}`) }
    if (f === 'nuevo') return { texto: 'Empezar a preparar', hacer: () => s.marcarItems(siguienteItem(c, s.comandas, 'pendiente'), 'preparando') }
    if (f === 'preparacion') return { texto: 'Marcar listo', hacer: () => s.marcarItems(siguienteItem(c, s.comandas, 'todos'), 'listo') }
    if (f === 'camino') return puede('cobrar') ? { texto: 'Volvió: rendir', hacer: () => a.rendir(c.reparto!.salidaId!) } : undefined
    if (f === 'listo' && c.canal === 'delivery') return puede('cobrar') ? { texto: 'Despachar', hacer: () => a.despachar(c.id) } : undefined
    const debe = !c.app && saldoCuenta(c) > 0
    if (f === 'listo' && !(debe && c.canal === 'retiro')) return { texto: c.app ? 'Se lo llevó la app' : c.canal === 'retiro' ? 'Entregar al cliente' : 'Marcar entregado', hacer: () => resultado(s.entregarPedido(c.id), 'Pedido entregado') }
    return debe && c.estado !== 'cerrada' ? { texto: puede('cobrar') ? 'Cobrar' : 'Falta cobrar', hacer: () => ir(`cobro/${c.id}`) } : undefined
  }

  const tarjetas = (f: Fase, cs: Cuenta[]) => cs.length ? (
    <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-1">
      {cs.map((c) => { const a = accion(c, f); return (
        <li key={c.id} className="flex min-w-0 flex-col rounded-2xl bg-panel p-3">
          <button type="button" onClick={() => setDetalle(c.id)} aria-label={`Ver pedido #${c.folio}`} className="w-full flex-1 text-left">
            <span className="flex justify-between gap-2 text-sm font-semibold text-tinta2"><span>{c.app?.nombre ?? NOMBRE_PEDIDO[c.canal as CanalPedido]}</span><span className="cifra">#{c.folio}</span></span>
            <strong className="block text-lg leading-tight break-words">{c.canal === 'habitacion' && `Hab. ${c.cliente?.habitacion} · `}{c.app ? c.app.codigo || 'Sin código' : c.cliente?.nombre}</strong>
            {c.cliente?.direccion && <span className="block text-sm break-words text-tinta2">{c.cliente.direccion}{c.reparto?.sector && ` · ${c.reparto.sector}`}</span>}
            {f === 'camino' && <span className="mt-1 flex items-center gap-1.5 text-sm font-semibold"><Bike size={17} /> {s.salidas.find((x) => x.id === c.reparto?.salidaId)?.repartidor}</span>}
            {!!c.reparto?.intentos && f !== 'entregado' && <span className="mt-1 inline-block rounded-md bg-peligro-suave px-1.5 py-0.5 text-sm font-bold text-peligro">No se pudo entregar</span>}
            <span className="mt-2 flex flex-wrap items-center justify-between gap-1.5">
              <span className="cifra text-lg font-extrabold">{clp(totalPedido(c))}</span>
              <Plazo c={c} f={f} ahora={ahora} />
            </span>
            {!c.app && c.canal !== 'habitacion' && f !== 'nuevo' && <span className={`text-sm font-bold ${saldoCuenta(c) > 0 ? '' : 'text-libre-tx'}`}>{saldoCuenta(c) > 0 ? 'Por cobrar' : <span className="rounded-md bg-libre px-1.5 py-0.5">Pagado</span>}</span>}
          </button>
          {a && <Boton variante={f === 'listo' ? 'primario' : 'borde'} className="mt-3 h-auto min-w-0 py-2 whitespace-normal" onClick={a.hacer}>{a.texto}</Boton>}
        </li>
      ) })}
    </ul>
  ) : <p className="rounded-2xl border-2 border-dashed border-linea px-3 py-6 text-center text-sm text-tinta2">{VACIOS[f]}</p>

  return (
    <div className="mx-auto w-full max-w-[100rem] space-y-4 p-3 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl">Pedidos</h1>
        {canales.length > 0 && <Boton tam="lg" onClick={() => setNuevo(true)}><Plus /> Nuevo pedido</Boton>}
      </div>
      {apps && <Segmentos etiqueta="Vista" className="bg-panel!" valor={vista} onCambio={setVista} opciones={[{ id: 'tablero', nombre: 'Tablero' }, { id: 'apps', nombre: 'Buzón de apps' }]} />}
      {apps && vista === 'apps' ? <BuzonApps /> : (
        <>
          {filtros.length > 1 && <div className="flex flex-wrap gap-2" role="group" aria-label="Filtrar por canal"><Chip activo={!filtro} className="px-3 text-sm" onClick={() => setFiltro(null)}>Todos</Chip>{filtros.map((k) => <Chip key={k} activo={filtro === k} className="px-3 text-sm" onClick={() => setFiltro(k)}>{NOMBRE_PEDIDO[k]}</Chip>)}</div>}
          <div className="xl:hidden">
            <div role="group" aria-label="Etapa" className={`mb-3 grid gap-1 rounded-2xl bg-panel p-1 ${columnas.length === 5 ? 'grid-cols-5' : 'grid-cols-4'}`}>
              {columnas.map((f) => (
                <button key={f.id} type="button" aria-pressed={fase === f.id} aria-label={`${f.nombre}: ${f.cs.length}`} onClick={() => setFase(f.id)} className={`min-h-14 min-w-0 rounded-xl px-0.5 leading-tight ${fase === f.id ? 'bg-accion text-accion-tx' : f.id === 'listo' && f.cs.length ? 'bg-libre text-libre-tx' : ''}`}>
                  <span className="cifra block text-lg font-extrabold">{f.cs.length}</span><span className="block text-[.7rem] font-semibold sm:text-sm"><span className="sm:hidden">{f.corto}</span><span className="hidden sm:inline">{f.nombre}</span></span>
                </button>
              ))}
            </div>
            {columnas.filter((f) => f.id === fase).map((f) => <section key={f.id} aria-label={f.nombre}>{tarjetas(f.id, f.cs)}</section>)}
          </div>
          <div className={`hidden gap-3 xl:grid ${columnas.length === 5 ? 'xl:grid-cols-5' : 'xl:grid-cols-4'}`}>
            {columnas.map((f) => <section key={f.id} aria-label={f.nombre} className="min-w-0"><h2 className="mb-2 flex justify-between text-base"><span>{f.nombre}</span><span className="cifra text-tinta2">{f.cs.length}</span></h2>{tarjetas(f.id, f.cs)}</section>)}
          </div>
        </>
      )}
      {!canales.length && !apps && <Vacio>Activa delivery o retiro en Configuración → Canales de venta.</Vacio>}
      {nuevo && <FichaPedido canales={canales} onCerrar={() => setNuevo(false)} />}
      {abierto && <Detalle cuenta={abierto} fase={faseDe(abierto, s.comandas)} accion={accion(abierto, faseDe(abierto, s.comandas))} onCerrar={() => setDetalle(null)} />}
      {despacho && <Despachar inicial={despacho} onCerrar={() => setDespacho(null)} />}
      {salida && <Rendir salida={salida} onCerrar={() => setRinde(null)} />}
    </div>
  )
}
/** Lo anulado por completo sale del tablero. */
const vigentesOApp = (c: Cuenta) => !!c.app || c.estado !== 'cerrada' || vigentes(c).length > 0
const totalPedido = (c: Cuenta) => (c.app ? c.app.total : vigentes(c).reduce((a, l) => a + totalLinea(l), 0) + envioDe(c))

function Plazo({ c, f, ahora }: { c: Cuenta; f: Fase; ahora: Date }) {
  if (f === 'entregado') return <span className="text-sm text-tinta2">{c.reparto?.entregadoEn && hora(c.reparto.entregadoEn)}</span>
  if (!c.reparto?.para) return <span className="cifra text-sm text-tinta2">{duracion(minutosDesde(c.abiertaEn, ahora))}</span>
  const quedan = Math.round((Date.parse(c.reparto.para) - ahora.getTime()) / 60_000)
  return <span className={`cifra rounded-md px-1.5 py-0.5 text-sm font-bold ${quedan < 0 ? 'bg-atrasada text-atrasada-tx' : quedan <= 10 ? 'bg-ocupada text-ocupada-tx' : 'bg-suave'}`}>{quedan < 0 ? `Atrasado ${duracion(-quedan)}` : `Para las ${hora(c.reparto.para)}`}</span>
}

function Detalle({ cuenta: c, fase, accion, onCerrar }: { cuenta: Cuenta; fase: Fase; accion?: { texto: string; hacer: () => void }; onCerrar: () => void }) {
  const s = useStore()
  const puede = usePuede()
  const [abre, setAbre] = useState<'editar' | 'etiqueta' | 'anular' | null>(null)
  const curso = c.estado !== 'cerrada' && c.estado !== 'anulada'
  const datos: [string, string | undefined][] = [
    ['Teléfono', c.cliente?.telefono], ['Dirección', c.cliente?.direccion], ['Referencia', c.cliente?.referencia], ['Sector', c.reparto?.sector],
    ['Prometido', c.reparto?.para && hora(c.reparto.para)], ['Paga con', c.reparto?.pagaCon ? clp(c.reparto.pagaCon) : undefined],
    ['Repartidor', s.salidas.find((x) => x.id === c.reparto?.salidaId)?.repartidor], ['Comisión', c.app && clp(c.app.comision)],
  ]
  return (
    <Modal titulo={destinoDe(c)} bajada={`Pedido #${c.folio} · ${FASES.find((f) => f.id === fase)!.nombre}`} onCerrar={onCerrar} pie={accion && <Boton tam="lg" className="w-full" onClick={() => { onCerrar(); accion.hacer() }}>{accion.texto}</Boton>}>
      <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1">{datos.filter(([, v]) => v).map(([k, v]) => <div key={k} className="contents"><dt className="text-tinta2">{k}</dt><dd className="min-w-0 font-semibold break-words">{v}</dd></div>)}</dl>
      <ul className="mt-4 divide-y divide-linea border-y border-linea">
        {vigentes(c).map((l) => <li key={l.id} className="cifra flex gap-3 py-2"><strong className="shrink-0">{l.cantidad}x</strong><span className="min-w-0 flex-1 break-words">{l.nombre}{l.mods.length > 0 && <span className="block text-sm text-tinta2">{l.mods.map((m) => m.nombre).join(', ')}</span>}{l.nota && <span className="block text-sm font-semibold">{l.nota}</span>}</span>{!c.app && <span>{clp(totalLinea(l))}</span>}</li>)}
        {envioDe(c) > 0 && !c.app && <li className="cifra flex justify-between py-2"><span>Envío</span><span>{clp(envioDe(c))}</span></li>}
        <li className="cifra flex justify-between py-2 text-lg font-extrabold"><span>Total</span><span>{clp(totalPedido(c))}</span></li>
      </ul>
      {!c.app && totalCuenta(c) > 0 && saldoCuenta(c) <= 0 && <p className="mt-3 rounded-xl bg-libre p-3 text-center font-bold text-libre-tx">Pagado</p>}
      <div className="mt-4 grid grid-cols-2 gap-2 *:h-auto *:min-w-0 *:shrink *:py-2 *:whitespace-normal">
        {vigentes(c).length > 0 && <Boton variante="borde" onClick={() => setAbre('etiqueta')}><Tag size={19} className="shrink-0" /> Etiqueta</Boton>}
        {curso && !c.app && <Boton variante="borde" onClick={() => setAbre('editar')}><Pencil size={19} className="shrink-0" /> Editar datos</Boton>}
        {curso && fase !== 'camino' && fase !== 'entregado' && <Boton variante="borde" onClick={() => ir(`cuenta/${c.id}`)}><ShoppingBag size={19} className="shrink-0" /> Productos</Boton>}
        {curso && !c.app && puede('cobrar') && fase !== 'camino' && saldoCuenta(c) > 0 && <Boton variante="borde" onClick={() => ir(`cobro/${c.id}`)}><Receipt size={19} className="shrink-0" /> Cobrar ahora</Boton>}
        {curso && fase !== 'camino' && fase !== 'entregado' && !c.pagos.length && <Boton variante="peligro" className="col-span-2" onClick={() => setAbre('anular')}><Trash2 size={19} className="shrink-0" /> Anular pedido</Boton>}
      </div>
      {curso && c.pagos.length > 0 && fase !== 'entregado' && fase !== 'camino' && <p className="mt-3 text-sm text-tinta2">Ya está pagado, por eso no se puede anular completo.</p>}
      {abre === 'editar' && <FichaPedido canales={[]} cuenta={c} onCerrar={() => setAbre(null)} />}
      {abre === 'etiqueta' && <Etiquetas cuentas={[c]} onCerrar={() => setAbre(null)} />}
      {abre === 'anular' && (
        <Modal titulo="¿Por qué se anula?" bajada="Necesita la aprobación de un encargado. Lo ya preparado no vuelve al stock." onCerrar={() => setAbre(null)} ancho="max-w-md">
          <div className="grid gap-2">{MOTIVOS.map((m) => (
            <Boton key={m} variante="borde" onClick={async () => {
              const id = await pedirAutorizacion({ permiso: 'aut_anular', detalle: `Pedido completo · ${destinoDe(c)} · ${m}`, monto: totalPedido(c) })
              if (id && resultado(s.anularPedido(c.id, m, id), 'Pedido anulado')) onCerrar()
            }}>{m} <ChevronRight size={18} /></Boton>
          ))}</div>
        </Modal>
      )}
    </Modal>
  )
}
