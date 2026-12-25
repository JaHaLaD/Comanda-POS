import { ArrowDown, ArrowUp, Copy, Plus, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { margenDe } from '../../domain/insumos'
import type { Componente, Horario, Insumo, Opcion, Paso, Producto } from '../../domain/types'
import { clp, normalizar, plural } from '../../lib/formato'
import { uid } from '../../lib/id'
import { useStore } from '../../store'
import { confirmar, resultado } from '../../ui/avisos'
import { CantidadCorta } from './Cantidad'
import { DIAS } from './Promociones'
import { Boton, BotonIcono, Campo, CampoNumero, Chip, Interruptor, Lista, Modal, Pagina, Panel, Vacio } from '../../ui/kit'

export function Carta() {
  const s = useStore()
  const [editar, setEditar] = useState<Producto | null>(null)
  const [categorias, setCategorias] = useState(false)
  const [texto, setTexto] = useState('')
  const q = normalizar(texto.trim())
  const nuevo = (): Producto => ({ id: uid(), nombre: '', categoriaId: s.categorias[0].id, precio: 0, activo: true, pasos: [], componentes: [{ id: uid(), nombre: '', estacionId: s.estaciones[0].id, receta: [] }] })
  const costoDe = (p: Producto) => p.componentes.flatMap((c) => c.receta).reduce((a, r) => a + r.cantidad * (s.insumos.find((i) => i.id === r.insumoId)?.costo ?? 0), 0)
  const margen = (p: Producto) => { const c = costoDe(p); return c > 0 ? margenDe(p.precio, c) : undefined }
  const estaciones = (p: Producto) => [...new Set(p.componentes.map((c) => s.estaciones.find((e) => e.id === c.estacionId)?.nombre))].join(' + ')
  return (
    <Pagina titulo="Carta" bajada="Productos, combos, recetas y los pasos que ve el garzón al pedirlos." accion={<div className="flex gap-2"><Boton variante="borde" onClick={() => setCategorias(true)}>Categorías</Boton><Boton onClick={() => { if (!s.categorias.length) { resultado('Primero crea una categoría.'); setCategorias(true) } else setEditar(nuevo()) }}><Plus size={20} /> Nuevo producto</Boton></div>}>
      <Campo etiqueta="Buscar producto" type="search" value={texto} onChange={(e) => setTexto(e.target.value)} />
      {s.categorias.map((c) => {
        const ps = s.productos.filter((p) => p.categoriaId === c.id && (!q || normalizar(p.nombre).includes(q)))
        if (!ps.length) return null
        return (
          <Panel key={c.id} titulo={c.nombre}>
            <ul className="divide-y divide-linea">
              {ps.map((p) => (
                <li key={p.id} className="flex items-center gap-2 sm:gap-4">
                  <button type="button" onClick={() => setEditar(p)} className={`flex min-h-16 min-w-0 flex-1 items-center gap-3 py-2 text-left ${p.activo ? '' : 'opacity-50'}`}>
                    <span className="min-w-0 flex-1"><strong className="block">{p.nombre}{!p.activo && ' (oculto)'}</strong><span className="block text-sm text-tinta2">{estaciones(p)}{p.pasos.length > 0 && ` · ${plural(p.pasos.length, 'paso', 'pasos')}`}{p.horario && ` · de ${p.horario.desde} a ${p.horario.hasta}`}</span></span>
                    <span className="cifra text-right font-bold">{clp(p.precio)}{margen(p) !== undefined && <span className={`block text-sm ${margen(p)! < 30 ? 'text-peligro' : 'font-normal text-tinta2'}`}>Margen {margen(p)}%</span>}</span>
                  </button>
                  <Boton tam="sm" variante={p.agotadoManual ? 'peligro' : 'suave'} aria-pressed={!!p.agotadoManual} onClick={() => s.alternarAgotado(p.id)}>{p.agotadoManual ? 'Agotado' : 'Disponible'}</Boton>
                </li>
              ))}
            </ul>
          </Panel>
        )
      })}
      {!s.productos.length && !q && <Vacio>Aún no hay productos. Agrégalos uno a uno o carga un Excel en Configuración → Cargar carta y datos.</Vacio>}
      {q && !s.productos.some((p) => normalizar(p.nombre).includes(q)) && <Vacio>Nada coincide con «{texto}».</Vacio>}
      {editar && <Editor key={editar.id} inicial={editar} onCerrar={() => setEditar(null)} />}
      {categorias && <Categorias onCerrar={() => setCategorias(false)} />}
    </Pagina>
  )
}

function Categorias({ onCerrar }: { onCerrar: () => void }) {
  const s = useStore()
  const [nueva, setNueva] = useState('')
  return (
    <Modal titulo="Categorías" onCerrar={onCerrar}>
      <ul className="space-y-2">
        {s.categorias.map((c) => (
          <li key={c.id} className="flex gap-2">
            <input aria-label="Nombre de la categoría" defaultValue={c.nombre} onBlur={(e) => { if (e.target.value !== c.nombre) resultado(s.guardarCategoria({ id: c.id, nombre: e.target.value }), 'Categoría actualizada') }} className="min-h-12 min-w-0 flex-1 rounded-xl border-2 border-linea bg-panel px-3" />
            <Boton variante="peligro" aria-label={`Eliminar ${c.nombre}`} onClick={() => resultado(s.eliminarCategoria(c.id), 'Categoría eliminada')}><Trash2 size={19} /></Boton>
          </li>
        ))}
      </ul>
      <form className="mt-4 flex items-end gap-2 border-t border-linea pt-4" onSubmit={(e) => { e.preventDefault(); if (resultado(s.guardarCategoria({ nombre: nueva }), 'Categoría creada')) setNueva('') }}>
        <Campo etiqueta="Nueva categoría" className="flex-1" value={nueva} onChange={(e) => setNueva(e.target.value)} /><Boton type="submit">Crear</Boton>
      </form>
    </Modal>
  )
}

/** Si el nombre ya dice el horario, «(11:00 a 15:00)», parte con ese. */
function horarioDe(nombre: string): Horario {
  const [, desde = '11:00', hasta = '15:00'] = /(\d\d:\d\d) a (\d\d:\d\d)/.exec(nombre) ?? []
  return { dias: [0, 1, 2, 3, 4, 5, 6], desde, hasta }
}
const CORTO = 'min-h-11 rounded-lg border-2 border-linea bg-panel px-2'
const numero = (t: string) => Number(t.replace(/\D/g, ''))

function Editor({ inicial, onCerrar }: { inicial: Producto; onCerrar: () => void }) {
  const s = useStore()
  const [p, setP] = useState(inicial)
  const existe = s.productos.some((x) => x.id === inicial.id)
  const esCombo = p.componentes.length > 1
  const costo = p.componentes.flatMap((c) => c.receta).reduce((a, r) => a + r.cantidad * (s.insumos.find((i) => i.id === r.insumoId)?.costo ?? 0), 0)
  const comp = (id: string, c: Partial<Componente>) => setP({ ...p, componentes: p.componentes.map((x) => (x.id === id ? { ...x, ...c } : x)) })
  const paso = (id: string, c: Partial<Paso>) => setP({ ...p, pasos: p.pasos.map((x) => (x.id === id ? { ...x, ...c } : x)) })
  const quitarPaso = (id: string) => setP({ ...p, pasos: p.pasos.filter((x) => x.id !== id).map((x) => (x.dependeDe?.pasoId === id ? { ...x, dependeDe: undefined } : x)) })
  const subir = (i: number, d: number) => {
    const ps = [...p.pasos]
    ;[ps[i], ps[i + d]] = [ps[i + d], ps[i]]
    // Un paso solo puede depender de otro anterior.
    setP({ ...p, pasos: ps.map((x, k) => (x.dependeDe && ps.findIndex((y) => y.id === x.dependeDe!.pasoId) >= k ? { ...x, dependeDe: undefined } : x)) })
  }
  const guardar = () => {
    const limpio = { ...p, nombre: p.nombre.trim(), componentes: esCombo ? p.componentes : p.componentes.map((c) => ({ ...c, nombre: p.nombre.trim() })) }
    if (resultado(s.guardarProducto(limpio), 'Producto guardado')) onCerrar()
  }
  return (
    <Modal
      titulo={existe ? inicial.nombre : 'Nuevo producto'} onCerrar={onCerrar} ancho="max-w-3xl"
      pie={
        <div className="flex gap-2">
          {existe && <Boton variante="peligro" aria-label="Eliminar producto" onClick={async () => { if (await confirmar({ titulo: `¿Eliminar ${inicial.nombre}?`, accion: 'Eliminar', peligro: true }) && resultado(s.eliminarProducto(p.id), 'Producto eliminado')) onCerrar() }}><Trash2 size={20} /></Boton>}
          <Boton className="flex-1" onClick={guardar}>Guardar producto</Boton>
        </div>
      }
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <Campo etiqueta="Nombre" value={p.nombre} maxLength={60} onChange={(e) => setP({ ...p, nombre: e.target.value })} />
        <CampoNumero etiqueta="Precio" valor={p.precio} onValor={(precio) => setP({ ...p, precio })} ayuda={costo ? `Costo de receta ${clp(Math.round(costo))}${p.precio ? ` · margen ${margenDe(p.precio, costo)}% sin IVA` : ''}` : undefined} />
        <Lista etiqueta="Categoría" value={p.categoriaId} onChange={(e) => setP({ ...p, categoriaId: e.target.value })}>{s.categorias.map((c) => <option key={c.id} value={c.id}>{c.nombre}</option>)}</Lista>
        <Campo etiqueta="Descripción (opcional)" value={p.descripcion ?? ''} maxLength={90} onChange={(e) => setP({ ...p, descripcion: e.target.value || undefined })} />
      </div>
      <Interruptor titulo="Visible en la carta" activo={p.activo} onCambio={(activo) => setP({ ...p, activo })} />
      <Interruptor titulo="Vender solo en un horario" detalle="Fuera de ese horario no se puede pedir." activo={!!p.horario} onCambio={(si) => setP({ ...p, horario: si ? horarioDe(p.nombre) : undefined })} />
      {p.horario && (
        <div className="mb-3 space-y-3 rounded-xl bg-suave p-3">
          <div className="grid grid-cols-2 gap-3">
            <Campo etiqueta="Desde" type="time" value={p.horario.desde} onChange={(e) => setP({ ...p, horario: { ...p.horario!, desde: e.target.value } })} />
            <Campo etiqueta="Hasta" type="time" value={p.horario.hasta} onChange={(e) => setP({ ...p, horario: { ...p.horario!, hasta: e.target.value } })} ayuda={p.horario.hasta < p.horario.desde ? 'Termina al día siguiente' : undefined} />
          </div>
          <div className="flex flex-wrap gap-2" role="group" aria-label="Días">{DIAS.map(([d, n]) => <Chip key={d} activo={p.horario!.dias.includes(d)} onClick={() => setP({ ...p, horario: { ...p.horario!, dias: p.horario!.dias.includes(d) ? p.horario!.dias.filter((x) => x !== d) : [...p.horario!.dias, d] } })}>{n}</Chip>)}</div>
        </div>
      )}

      <h3 className="mt-5 text-lg">{esCombo ? 'Componentes del combo' : 'Estación y receta'}</h3>
      <p className="mb-3 text-sm text-tinta2">Agrega componentes para armar un combo: cada uno llega a su propia estación.</p>
      <div className="space-y-3">
        {p.componentes.map((c) => (
          <div key={c.id} className="rounded-xl bg-suave p-3">
            <div className="flex flex-wrap gap-2">
              {esCombo && <input aria-label="Nombre del componente" placeholder="Ej. Lata Coca-Cola" value={c.nombre} onChange={(e) => comp(c.id, { nombre: e.target.value })} className={`${CORTO} min-w-40 flex-1`} />}
              <select aria-label="Estación" value={c.estacionId} onChange={(e) => comp(c.id, { estacionId: e.target.value })} className={`${CORTO} min-w-40 flex-1`}>{s.estaciones.map((e) => <option key={e.id} value={e.id}>{e.nombre}</option>)}</select>
              {esCombo && <BotonIcono titulo="Quitar componente" onClick={() => setP({ ...p, componentes: p.componentes.filter((x) => x.id !== c.id), pasos: p.pasos.map((x) => (x.componenteId === c.id ? { ...x, componenteId: undefined } : x)) })}><Trash2 size={19} /></BotonIcono>}
            </div>
            {c.receta.map((r, i) => (
              <div key={i} className="mt-2 flex flex-wrap items-center gap-2 sm:flex-nowrap">
                <ElegirInsumo insumos={s.insumos} valor={r.insumoId} onCambio={(insumoId) => comp(c.id, { receta: c.receta.map((x, k) => (k === i ? { insumoId, cantidad: x.cantidad } : x)) })} />
                <CantidadCorta key={r.insumoId} etiqueta="Cantidad" insumo={s.insumos.find((x) => x.id === r.insumoId)} valor={r} onCambio={(v) => comp(c.id, { receta: c.receta.map((x, k) => (k === i ? { insumoId: x.insumoId, ...v } : x)) })} />
                <BotonIcono titulo="Quitar insumo" onClick={() => comp(c.id, { receta: c.receta.filter((_, k) => k !== i) })}><Trash2 size={18} /></BotonIcono>
              </div>
            ))}
            {s.insumos.length > 0 && <Boton tam="sm" variante="borde" className="mt-2" onClick={() => comp(c.id, { receta: [...c.receta, { insumoId: s.insumos[0].id, cantidad: 1 }] })}><Plus size={16} /> Insumo</Boton>}
          </div>
        ))}
      </div>
      <Boton variante="borde" className="mt-3" onClick={() => setP({ ...p, componentes: [...p.componentes.map((c) => ({ ...c, nombre: c.nombre || p.nombre })), { id: uid(), nombre: '', estacionId: s.estaciones[0].id, receta: [] }] })}><Plus size={18} /> Componente</Boton>

      <h3 className="mt-6 text-lg">Pasos al pedir</h3>
      <p className="mb-3 text-sm text-tinta2">Se muestran uno tras otro en este orden. La nota libre siempre va al final.</p>
      <div className="space-y-3">
        {p.pasos.map((x, i) => (
          <PasoEditor
            key={x.id} paso={x} previos={p.pasos.slice(0, i)} componentes={esCombo ? p.componentes : []} insumos={s.insumos}
            onCambio={(c) => paso(x.id, c)} onQuitar={() => quitarPaso(x.id)} onSubir={i ? () => subir(i, -1) : undefined} onBajar={i < p.pasos.length - 1 ? () => subir(i, 1) : undefined}
            onOpciones={(opciones) => setP({ ...p, pasos: p.pasos.map((y) => (y.id === x.id ? { ...y, opciones } : y.dependeDe?.pasoId === x.id && !opciones.some((o) => o.id === y.dependeDe!.opcionId) ? { ...y, dependeDe: undefined } : y)) })}
          />
        ))}
      </div>
      <div className="mt-3 flex flex-wrap gap-2">
        <Boton variante="borde" onClick={() => setP({ ...p, pasos: [...p.pasos, { id: uid(), titulo: '', obligatorio: true, max: 1, opciones: [{ id: uid(), nombre: '', precio: 0 }] }] })}><Plus size={18} /> Paso</Boton>
        <label className="flex min-h-12 max-w-full min-w-0 items-center gap-2 rounded-xl border-2 border-linea px-3">
          <Copy size={18} className="shrink-0" /><span className="sr-only">Copiar pasos de otro producto</span>
          <select value="" className="min-w-0 flex-1 bg-panel" onChange={(e) => {
            const o = s.productos.find((x) => x.id === e.target.value)
            if (!o) return
            const ids = new Map(o.pasos.map((x) => [x.id, uid()]))
            setP({ ...p, pasos: [...p.pasos, ...o.pasos.map((x) => ({ ...x, id: ids.get(x.id)!, componenteId: undefined, dependeDe: x.dependeDe && { ...x.dependeDe, pasoId: ids.get(x.dependeDe.pasoId)! } }))] })
          }}>
            <option value="">Copiar pasos de…</option>
            {s.productos.filter((x) => x.pasos.length && x.id !== p.id).map((x) => <option key={x.id} value={x.id}>{x.nombre}</option>)}
          </select>
        </label>
      </div>
    </Modal>
  )
}

const ElegirInsumo = ({ insumos, valor, onCambio, vacio }: { insumos: Insumo[]; valor: string; onCambio: (id: string) => void; vacio?: string }) => (
  <select aria-label="Insumo" value={valor} onChange={(e) => onCambio(e.target.value)} className={`${CORTO} min-w-28 flex-1`}>
    {vacio && <option value="">{vacio}</option>}
    {insumos.map((i) => <option key={i.id} value={i.id}>{i.nombre}</option>)}
  </select>
)

function PasoEditor({ paso, previos, componentes, insumos, onCambio, onOpciones, onQuitar, onSubir, onBajar }: {
  paso: Paso; previos: Paso[]; componentes: Componente[]; insumos: Insumo[]; onCambio: (c: Partial<Paso>) => void; onOpciones: (o: Opcion[]) => void
  onQuitar: () => void; onSubir?: () => void; onBajar?: () => void
}) {
  const op = (id: string, c: Partial<Opcion>) => onOpciones(paso.opciones.map((o) => (o.id === id ? { ...o, ...c } : o)))
  return (
    <div className="rounded-xl bg-suave p-3">
      <div className="flex gap-1">
        <input aria-label="Título del paso" placeholder="Ej. Término de la carne" value={paso.titulo} onChange={(e) => onCambio({ titulo: e.target.value })} className={`${CORTO} min-w-0 flex-1 font-semibold`} />
        <BotonIcono titulo="Subir paso" disabled={!onSubir} onClick={onSubir}><ArrowUp size={19} /></BotonIcono>
        <BotonIcono titulo="Bajar paso" disabled={!onBajar} onClick={onBajar}><ArrowDown size={19} /></BotonIcono>
        <BotonIcono titulo="Quitar paso" onClick={onQuitar}><Trash2 size={19} /></BotonIcono>
      </div>
      <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-2 text-sm">
        <label className="flex min-h-11 items-center gap-2 font-semibold"><input type="checkbox" className="size-5 accent-(--accion)" checked={paso.obligatorio} onChange={(e) => onCambio({ obligatorio: e.target.checked })} /> Obligatorio</label>
        <label className="flex items-center gap-2 font-semibold">Máximo <input inputMode="numeric" value={paso.max || ''} onChange={(e) => onCambio({ max: numero(e.target.value) })} onBlur={() => onCambio({ max: Math.max(1, paso.max) })} className={`${CORTO} cifra w-14 text-center`} /></label>
        {previos.length > 0 && (
          <select aria-label="Cuándo aparece" className={`${CORTO} min-w-0 flex-1`} value={paso.dependeDe ? `${paso.dependeDe.pasoId}|${paso.dependeDe.opcionId}` : ''} onChange={(e) => { const [pasoId, opcionId] = e.target.value.split('|'); onCambio({ dependeDe: opcionId ? { pasoId, opcionId } : undefined }) }}>
            <option value="">Aparece siempre</option>
            {previos.flatMap((x) => x.opciones.filter((o) => o.nombre).map((o) => <option key={x.id + o.id} value={`${x.id}|${o.id}`}>Solo si {x.titulo || 'paso'}: {o.nombre}</option>))}
          </select>
        )}
        {componentes.length > 0 && (
          <select aria-label="Componente al que afecta" className={`${CORTO} min-w-0 flex-1`} value={paso.componenteId ?? ''} onChange={(e) => onCambio({ componenteId: e.target.value || undefined })}>
            <option value="">Lo ven todas las estaciones</option>
            {componentes.map((c) => <option key={c.id} value={c.id}>Solo para {c.nombre || 'componente'}</option>)}
          </select>
        )}
      </div>
      {paso.opciones.map((o) => (
        <div key={o.id} className="mt-2 flex flex-wrap items-center gap-2 border-t border-linea pt-2">
          <input aria-label="Opción" placeholder="Opción" value={o.nombre} onChange={(e) => op(o.id, { nombre: e.target.value })} className={`${CORTO} min-w-32 flex-1`} />
          <label className="flex items-center gap-1 text-sm">+$<input aria-label="Precio extra" inputMode="numeric" placeholder="0" value={o.precio || ''} onChange={(e) => op(o.id, { precio: numero(e.target.value) })} className={`${CORTO} cifra w-20 text-right`} /></label>
          <span className="flex min-w-60 flex-1 flex-wrap items-center gap-2 sm:flex-nowrap">
            <ElegirInsumo insumos={insumos} valor={o.insumoId ?? ''} vacio="Sin insumo" onCambio={(id) => op(o.id, id ? { insumoId: id, cantidad: o.cantidad || 1, medida: undefined } : { insumoId: undefined, cantidad: undefined, medida: undefined })} />
            {o.insumoId && <CantidadCorta key={o.insumoId} etiqueta="Cantidad de insumo" insumo={insumos.find((i) => i.id === o.insumoId)} valor={{ cantidad: o.cantidad ?? 0, medida: o.medida }} onCambio={(v) => op(o.id, { medida: undefined, ...v })} />}
          </span>
          <BotonIcono titulo="Quitar opción" disabled={paso.opciones.length === 1} onClick={() => onOpciones(paso.opciones.filter((x) => x.id !== o.id))}><Trash2 size={18} /></BotonIcono>
        </div>
      ))}
      <Boton tam="sm" variante="borde" className="mt-3" onClick={() => onOpciones([...paso.opciones, { id: uid(), nombre: '', precio: 0 }])}><Plus size={16} /> Opción</Boton>
    </div>
  )
}
