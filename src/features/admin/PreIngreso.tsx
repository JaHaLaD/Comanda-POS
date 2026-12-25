import { ArrowLeft, Check, Image as Imagen, Minus, Plus, Trash2, TriangleAlert } from 'lucide-react'
import { useState } from 'react'
import { DOCUMENTOS, efecto, envaseDe, faltasDe, idCompra, RECLAMAR, revisarBorrador, totalCompra, type Borrador, type LineaBorrador } from '../../domain/compras'
import { GRANDE, nombreMayor, porMayor, rendimientoDe, usableDe, verCantidad } from '../../domain/insumos'
import { CENTRAL, nombreBodega, stockTotal } from '../../domain/stock'
import type { Insumo, TipoDocumento } from '../../domain/types'
import { clp, num, plural } from '../../lib/formato'
import { uid } from '../../lib/id'
import { useStore } from '../../store'
import { avisar, confirmar, resultado } from '../../ui/avisos'
import { Boton, BotonIcono, Campo, CampoDecimal, Lista, Modal, Pagina, Panel, useDecimal, Vacio } from '../../ui/kit'

const FUERA = '-fuera'
const NUEVO = '-nuevo'
const nueva = (): LineaBorrador => ({ id: uid(), descripcion: '', insumoId: '', factor: 1, unidad: 'un', facturado: 0, recibido: 0, precio: 0, revisada: false })

/** Tabla editable antes de ingresar una compra. Cada línea se cuenta y se marca a mano: no hay «marcar todas» a propósito. */
export function PreIngreso({ borrador: b, fotos, onCambio, onVolver, onListo }: { borrador: Borrador; fotos: string[]; onCambio: (b: Borrador) => void; onVolver: () => void; onListo: (id?: string) => void }) {
  const s = useStore()
  const [resumen, setResumen] = useState(false)
  const [verFoto, setVerFoto] = useState(false)
  const [crear, setCrear] = useState<string | null>(null)
  const cab = (c: Partial<Borrador>) => onCambio({ ...b, ...c })
  // Cambiar un dato después de marcarla obliga a mirarla de nuevo.
  const linea = (id: string, c: Partial<LineaBorrador>) => cab({ lineas: b.lineas.map((l) => (l.id === id ? { ...l, revisada: false, ...c } : l)) })
  const contadas = b.lineas.filter((l) => l.revisada).length
  const conIva = b.documento === 'boleta'
  const repetida = !!b.numero.trim() && s.compras.some((c) => c.id === idCompra(b, ''))
  const vincular = (l: LineaBorrador, id: string) => {
    if (id === NUEVO) return setCrear(l.id)
    if (id === FUERA) return linea(l.id, { insumoId: '', fuera: true, vence: undefined })
    const i = s.insumos.find((x) => x.id === id)
    linea(l.id, { insumoId: id, fuera: undefined, ...(i ? { ...envaseDe(l.descripcion, i), descripcion: l.descripcion || i.nombre } : {}) })
  }
  const siguiente = () => {
    const e = repetida ? 'Esa compra ya está ingresada.' : revisarBorrador(b, s.insumos)
    if (resultado(e)) setResumen(true)
    else document.querySelector('[data-pendiente]')?.scrollIntoView({ behavior: 'smooth', block: 'center' })
  }
  return (
    <Pagina titulo="Pre-Ingreso" bajada="Compara con lo que llegó, corrige y marca cada producto. Todavía no se guarda nada en bodega." accion={<Boton variante="borde" onClick={onVolver}><ArrowLeft size={19} /> Compras</Boton>}>
      {b.origen !== 'manual' && b.origen !== 'xml' && <p className="flex gap-2 rounded-xl bg-suave p-3 text-sm"><TriangleAlert size={19} className="shrink-0" /> La lectura automática puede equivocarse. Revisa cantidades y precios con la factura en la mano.</p>}
      {b.avisos.map((a) => <p key={a} role="alert" className="rounded-xl bg-peligro-suave p-3 font-semibold text-peligro">{a}</p>)}
      <Panel titulo="Documento" accion={fotos.length > 0 && <Boton tam="sm" variante="borde" onClick={() => setVerFoto(true)}><Imagen size={18} /> Ver foto</Boton>}>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <Campo etiqueta="Proveedor" value={b.proveedor} maxLength={80} list="proveedores" onChange={(e) => { const rut = s.compras.find((c) => c.proveedor === e.target.value)?.rut; cab({ proveedor: e.target.value, ...(rut && { rut }) }) }} />
          <datalist id="proveedores">{[...new Set(s.compras.map((c) => c.proveedor))].map((p) => <option key={p} value={p} />)}</datalist>
          <Campo etiqueta="RUT (opcional)" value={b.rut ?? ''} maxLength={14} onChange={(e) => cab({ rut: e.target.value || undefined })} />
          <Lista etiqueta="Documento" value={b.documento} onChange={(e) => cab({ documento: e.target.value as TipoDocumento })}>{DOCUMENTOS.map((d) => <option key={d.id} value={d.id}>{d.nombre}</option>)}</Lista>
          <Campo etiqueta="N° de documento" value={b.numero} maxLength={20} inputMode="numeric" onChange={(e) => cab({ numero: e.target.value })} />
          <Campo etiqueta="Fecha" type="date" value={b.emitida} onChange={(e) => cab({ emitida: e.target.value })} />
          {s.config.bodega === 'multi' && <Lista etiqueta="Entra a" value={b.bodegaId} onChange={(e) => cab({ bodegaId: e.target.value })}>{[CENTRAL, ...s.estaciones.map((e) => e.id)].map((x) => <option key={x} value={x}>{nombreBodega(x, s.estaciones)}</option>)}</Lista>}
        </div>
        {repetida && <p role="alert" className="mt-3 rounded-xl bg-peligro-suave p-3 font-semibold text-peligro">Este documento ya se ingresó. Si lo ingresas de nuevo, el stock quedaría doble.</p>}
      </Panel>

      {b.lineas.map((l, n) => (
        <Linea
          key={l.id} l={l} n={n + 1} insumos={s.insumos} conIva={conIva} onCambio={(c) => linea(l.id, c)} onVincular={(id) => vincular(l, id)}
          onQuitar={async () => { if ((!l.descripcion && !l.facturado) || await confirmar({ titulo: `¿Quitar «${l.descripcion || 'esta línea'}»?`, accion: 'Quitar', peligro: true })) cab({ lineas: b.lineas.filter((x) => x.id !== l.id) }) }}
        />
      ))}
      {!b.lineas.length && <Vacio>Agrega los productos que llegaron.</Vacio>}
      <Boton variante="borde" className="w-full" onClick={() => cab({ lineas: [...b.lineas, nueva()] })}><Plus size={19} /> Agregar producto</Boton>

      <div className="sticky bottom-0 -mx-4 flex items-center gap-3 border-t border-linea bg-panel px-4 py-3 pb-[max(.75rem,env(safe-area-inset-bottom))] sm:mx-0 sm:rounded-2xl sm:border">
        <span className="min-w-0 flex-1"><strong className="cifra block">{contadas} de {b.lineas.length} contados</strong><span className="cifra text-sm text-tinta2">{clp(totalCompra(b.lineas))} {conIva ? 'total' : 'neto'}</span></span>
        <Boton tam="lg" onClick={siguiente}>Revisar e ingresar</Boton>
      </div>

      {resumen && <Resumen b={b} onCerrar={() => setResumen(false)} onConfirmar={() => { if (resultado(s.confirmarCompra(b), 'Compra ingresada a bodega')) onListo(faltasDe(b.lineas).length && b.numero.trim() ? idCompra(b, '') : undefined); else setResumen(false) }} />}
      {verFoto && <Modal titulo="Factura" onCerrar={() => setVerFoto(false)} ancho="max-w-4xl"><div className="space-y-3 overflow-auto">{fotos.map((f, i) => <img key={f} src={f} alt={`Página ${i + 1}`} className="w-[180%] max-w-none rounded-lg sm:w-full" />)}</div></Modal>}
      {crear && <CrearInsumo sugerido={b.lineas.find((l) => l.id === crear)?.descripcion ?? ''} onCerrar={() => setCrear(null)} onListo={(i) => { const l = b.lineas.find((x) => x.id === crear)!; linea(l.id, { insumoId: i.id, fuera: undefined, descripcion: l.descripcion || i.nombre, ...envaseDe(l.descripcion, i) }); setCrear(null) }} />}
    </Pagina>
  )
}

function Paso({ etiqueta, valor, onValor, alerta }: { etiqueta: string; valor: number; onValor: (n: number) => void; alerta?: boolean }) {
  const campo = useDecimal(valor, onValor)
  const mover = (d: number) => onValor(Math.max(0, Math.round((valor + d) * 1000) / 1000))
  const b = 'grid size-11 shrink-0 place-items-center rounded-xl bg-suave active:scale-95'
  return (
    <div role="group" aria-label={etiqueta} className="min-w-0">
      <span className="mb-1 block text-sm font-semibold">{etiqueta}</span>
      <div className="flex items-center gap-1">
        <button type="button" aria-label={`Menos ${etiqueta}`} className={b} onClick={() => mover(-1)}><Minus size={18} /></button>
        <input aria-label={etiqueta} placeholder="0" {...campo} className={`cifra min-h-12 w-full min-w-12 rounded-xl border-2 bg-panel px-1 text-center text-lg font-bold ${alerta ? 'border-atrasada' : 'border-linea'}`} />
        <button type="button" aria-label={`Más ${etiqueta}`} className={b} onClick={() => mover(1)}><Plus size={18} /></button>
      </div>
    </div>
  )
}

function Linea({ l, n, insumos, conIva, onCambio, onVincular, onQuitar }: { l: LineaBorrador; n: number; insumos: Insumo[]; conIva: boolean; onCambio: (c: Partial<LineaBorrador>) => void; onVincular: (id: string) => void; onQuitar: () => void }) {
  const i = insumos.find((x) => x.id === l.insumoId)
  const mil = i ? porMayor(i.unidad) : 1
  const real = i && { ...l, rendimiento: rendimientoDe(i) }
  const entra = real ? usableDe(real) : 0
  const costo = real && efecto([real], insumos, stockTotal).get(i.id)?.costo
  // Lo que cuesta esta compra, antes de promediar con lo que queda.
  const limpio = real && efecto([real], insumos, () => 0).get(i.id)?.costo
  const salto = i && limpio && i.costo > 0 && l.precio > 0 ? Math.round((limpio / i.costo - 1) * 100) : 0
  const [falta] = faltasDe([l])
  const envase = l.unidad === 'envase'
  return (
    <section data-pendiente={l.revisada ? undefined : ''} aria-label={`Producto ${n}`} className={`rounded-2xl border-2 bg-panel p-4 ${l.revisada ? 'border-libre-borde' : l.dudosa ? 'border-[#ffd23f]' : 'border-transparent'}`}>
      {l.dudosa && !l.revisada && <p className="mb-2 flex items-center gap-2 text-sm font-bold"><TriangleAlert size={18} /> No se leyó bien: compara los números con la factura.</p>}
      <div className="grid gap-3 lg:grid-cols-[1.5fr_1.5fr_1fr]">
        <div className="flex items-end gap-1 lg:contents">
          <Campo etiqueta={`${n}. Dice la factura`} className="flex-1" value={l.descripcion} maxLength={120} onChange={(e) => onCambio({ descripcion: e.target.value })} />
          <BotonIcono titulo="Quitar línea" className="mb-0.5 lg:order-last lg:hidden" onClick={onQuitar}><Trash2 size={19} /></BotonIcono>
        </div>
        <Lista etiqueta="Insumo de bodega" value={l.fuera ? FUERA : l.insumoId} onChange={(e) => onVincular(e.target.value)}>
          <option value="">Elegir insumo…</option>
          <option value={NUEVO}>+ Crear insumo nuevo</option>
          <option value={FUERA}>No va a bodega</option>
          {[...insumos].sort((a, b) => a.nombre.localeCompare(b.nombre)).map((x) => <option key={x.id} value={x.id}>{x.nombre}</option>)}
        </Lista>
        {i && (
          <div className="flex items-end gap-2">
            <Lista
              etiqueta="Viene por" className="flex-1" value={envase ? 'envase' : l.unidad}
              onChange={(e) => { const u = e.target.value; onCambio(u === 'envase' ? { unidad: u, factor: i.unidad === 'un' ? 12 : 750 } : { unidad: u, factor: i.unidad !== 'un' && u === GRANDE[i.unidad] ? 1000 : 1 }) }}
            >
              {i.unidad !== 'un' && <option value={GRANDE[i.unidad]}>{i.unidad === 'g' ? 'Kilo' : 'Litro'}</option>}
              <option value={i.unidad}>{{ un: 'Unidad', g: 'Gramo', ml: 'Mililitro' }[i.unidad]}</option>
              <option value="envase">Envase o caja</option>
            </Lista>
            {envase && <CampoDecimal etiqueta={`Trae (${i.unidad})`} className="w-28" valor={l.factor} onValor={(factor) => onCambio({ factor })} />}
          </div>
        )}
      </div>
      <div className="mt-3 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Paso etiqueta="Cantidad Facturada" valor={l.facturado} onValor={(v) => onCambio({ facturado: v, ...(l.recibido === l.facturado && { recibido: v }) })} />
        <Paso etiqueta="Recibida Real" valor={l.recibido} alerta={!!falta} onValor={(recibido) => onCambio({ recibido })} />
        <CampoDecimal etiqueta={conIva ? 'Precio c/u con IVA' : 'Precio neto c/u'} valor={l.precio} onValor={(precio) => onCambio({ precio })} />
        {!l.fuera && <Campo etiqueta="Vence (opcional)" type="date" value={l.vence ?? ''} onChange={(e) => onCambio({ vence: e.target.value || undefined })} />}
      </div>
      {falta && <p className="mt-3 rounded-xl bg-peligro-suave p-3 text-sm font-bold text-peligro">Faltan {num(falta.cantidad)} de {num(l.facturado)}: reclamar {clp(falta.monto)}{!conIva && ' neto'}</p>}
      {l.recibido > l.facturado && l.facturado > 0 && <p className="mt-3 rounded-xl bg-suave p-3 text-sm font-semibold">Llegaron {num(l.recibido - l.facturado)} más de lo facturado.</p>}
      {i && entra > 0 && (
        <p className="cifra mt-3 text-sm text-tinta2">
          Entran <b className="text-tinta">{verCantidad(entra, i.unidad)}</b>{rendimientoDe(i) < 100 && ` limpios (rinde ${num(rendimientoDe(i))}%)`}
          {l.precio > 0 && limpio !== undefined ? <> a <b className="text-tinta">{clp(Math.round(limpio * mil))}/{nombreMayor(i.unidad)}</b>{costo !== undefined && Math.round(costo * mil) !== Math.round(limpio * mil) && ` · con lo que queda, el costo promedia ${clp(Math.round(costo * mil))}/${nombreMayor(i.unidad)}`}</> : '. Sin precio: el costo no cambia'}
        </p>
      )}
      {Math.abs(salto) >= 30 && <p className="mt-1 flex items-center gap-1.5 text-sm font-bold text-peligro"><TriangleAlert size={16} className="shrink-0" /> {Math.abs(salto)}% más {salto > 0 ? 'caro' : 'barato'} que el costo actual. Revisa precio y envase.</p>}
      <div className="mt-3 flex gap-2">
        <Boton variante="borde" aria-label="Quitar línea" className="hidden lg:inline-flex" onClick={onQuitar}><Trash2 size={19} /></Boton>
        <Boton
          className="flex-1" variante={l.revisada ? 'suave' : 'primario'} aria-pressed={l.revisada}
          onClick={() => {
            if (!l.revisada && !l.fuera && !i) return avisar('Primero elige el insumo.', 'error')
            if (!l.revisada && !l.facturado && !l.recibido) return avisar('Falta la cantidad.', 'error')
            onCambio({ revisada: !l.revisada })
          }}
        >
          <Check size={20} /> {l.revisada ? (l.fuera ? 'Revisado' : 'Contado') : l.fuera ? 'Marcar como revisado' : `Conté ${num(l.recibido)}, está bien`}
        </Boton>
      </div>
    </section>
  )
}

function Resumen({ b, onCerrar, onConfirmar }: { b: Borrador; onCerrar: () => void; onConfirmar: () => void }) {
  const s = useStore()
  const faltas = faltasDe(b.lineas)
  const entra = efecto(b.lineas.filter((l) => !l.fuera).map((l) => ({ ...l, rendimiento: rendimientoDe(s.insumos.find((i) => i.id === l.insumoId) ?? {}) })), s.insumos, stockTotal)
  return (
    <Modal
      titulo="¿Ingresar esta compra?" bajada={`${b.proveedor} · ${plural(b.lineas.length, 'producto', 'productos')} · ${clp(totalCompra(b.lineas))}`} onCerrar={onCerrar}
      pie={<div className="flex gap-2"><Boton variante="borde" className="flex-1" onClick={onCerrar}>Seguir revisando</Boton><Boton className="flex-1" onClick={onConfirmar}>Ingresar a bodega</Boton></div>}
    >
      {faltas.length > 0 && (
        <div className="mb-4 rounded-xl bg-peligro-suave p-3 text-peligro">
          <strong>[{RECLAMAR}]</strong>
          {faltas.map((f, i) => <p key={i} className="text-sm">{f.descripcion}: faltan {num(f.cantidad)} {f.unidad} · {clp(f.monto)}</p>)}
        </div>
      )}
      {!b.numero.trim() && <p className="mb-4 rounded-xl bg-suave p-3 text-sm font-semibold">No tiene N° de documento: Comanda no podrá avisarte si la ingresas dos veces.</p>}
      <ul className="divide-y divide-linea">
        {[...entra].map(([id, { entra: n, costo }]) => {
          const i = s.insumos.find((x) => x.id === id)!
          const v = (c: number) => clp(Math.round(c * porMayor(i.unidad)))
          return (
            <li key={id} className="flex justify-between gap-3 py-2">
              <span><strong className="block">{i.nombre}</strong><span className="cifra text-sm text-tinta2">{v(costo) === v(i.costo) ? `Costo ${v(costo)}` : `Costo ${v(i.costo)} → ${v(costo)}`} por {nombreMayor(i.unidad)}</span></span>
              <strong className="cifra whitespace-nowrap">+{verCantidad(n, i.unidad)}</strong>
            </li>
          )
        })}
      </ul>
      {!entra.size && <p>Nada de esta compra entra a bodega. Queda solo registrada.</p>}
    </Modal>
  )
}

function CrearInsumo({ sugerido, onCerrar, onListo }: { sugerido: string; onCerrar: () => void; onListo: (i: Insumo) => void }) {
  const s = useStore()
  const [d, setD] = useState({ nombre: sugerido ? sugerido[0].toUpperCase() + sugerido.slice(1).toLowerCase() : '', unidad: 'g' as Insumo['unidad'], rendimiento: 100 })
  const guardar = () => {
    const i: Insumo = { id: uid(), ...d, nombre: d.nombre.trim(), costo: 0, minimo: 0, stock: { [CENTRAL]: 0 } }
    const { stock: _s, ...datos } = i
    if (resultado(s.guardarInsumo(datos), 'Insumo creado')) onListo(i)
  }
  return (
    <Modal titulo="Nuevo insumo" bajada="El mínimo y las medidas los agregas después en Inventario." onCerrar={onCerrar} pie={<Boton className="w-full" onClick={guardar}>Crear insumo</Boton>}>
      <div className="space-y-4">
        <Campo etiqueta="Nombre" value={d.nombre} maxLength={60} onChange={(e) => setD({ ...d, nombre: e.target.value })} />
        <Lista etiqueta="Se mide en" value={d.unidad} onChange={(e) => setD({ ...d, unidad: e.target.value as Insumo['unidad'] })}><option value="g">Gramos o kilos</option><option value="ml">Mililitros o litros</option><option value="un">Unidades</option></Lista>
        <CampoDecimal etiqueta="% de Rendimiento Estimado" valor={d.rendimiento} onValor={(n) => setD({ ...d, rendimiento: Math.min(100, n) })} ayuda="Cuánto queda después de limpiar. 100% si se usa todo." />
      </div>
    </Modal>
  )
}
