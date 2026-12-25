import { Plus, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { promoVigente } from '../../domain/promos'
import type { Promocion } from '../../domain/types'
import { clp } from '../../lib/formato'
import { uid } from '../../lib/id'
import { useStore } from '../../store'
import { confirmar, resultado } from '../../ui/avisos'
import { useAhora } from '../../ui/hooks'
import { Boton, Campo, CampoNumero, Chip, Interruptor, Modal, Pagina, Segmentos, Vacio } from '../../ui/kit'

export const DIAS = [[1, 'Lun'], [2, 'Mar'], [3, 'Mié'], [4, 'Jue'], [5, 'Vie'], [6, 'Sáb'], [0, 'Dom']] as const
const beneficio = (p: Promocion) => (p.tipo === '2x1' ? '2x1' : p.tipo === 'porcentaje' ? `−${p.valor}%` : `a ${clp(p.valor)}`)

export function Promociones() {
  const s = useStore()
  const ahora = useAhora()
  const [editar, setEditar] = useState<Promocion | null>(null)
  const alcance = (p: Promocion) => [...p.categoriaIds.map((id) => s.categorias.find((c) => c.id === id)?.nombre), ...p.productoIds.map((id) => s.productos.find((x) => x.id === id)?.nombre)].filter(Boolean).join(', ')
  return (
    <Pagina
      titulo="Promociones" bajada="Se activan y terminan solas según el día y la hora. Si varias coinciden, se aplica la más conveniente para el cliente."
      accion={<Boton onClick={() => setEditar({ id: uid(), nombre: '', tipo: 'porcentaje', valor: 20, dias: [1, 2, 3, 4, 5], desde: '17:00', hasta: '20:00', categoriaIds: [], productoIds: [], activa: true })}><Plus size={20} /> Nueva promoción</Boton>}
    >
      {!s.promociones.length && <Vacio>Aún no hay promociones.</Vacio>}
      <ul className="grid gap-3 md:grid-cols-2">
        {s.promociones.map((p) => (
          <li key={p.id} className="rounded-2xl bg-panel p-4">
            <button type="button" onClick={() => setEditar(p)} className="w-full text-left">
              <span className="flex items-start justify-between gap-3"><strong className="text-lg leading-tight">{p.nombre}</strong><span className="cifra text-xl font-extrabold">{beneficio(p)}</span></span>
              <span className="cifra block text-tinta2">{DIAS.filter(([d]) => p.dias.includes(d)).map(([, n]) => n).join(' ')} · {p.desde} a {p.hasta}</span>
              <span className="block text-sm text-tinta2">{alcance(p)}</span>
            </button>
            <Interruptor titulo={!p.activa ? 'Apagada' : promoVigente(p, ahora) ? 'Vigente ahora' : 'Programada'} activo={p.activa} onCambio={(activa) => s.guardarPromo({ ...p, activa })} />
          </li>
        ))}
      </ul>
      {editar && <Editor key={editar.id} inicial={editar} onCerrar={() => setEditar(null)} />}
    </Pagina>
  )
}

function Editor({ inicial, onCerrar }: { inicial: Promocion; onCerrar: () => void }) {
  const s = useStore()
  const [p, setP] = useState(inicial)
  const existe = s.promociones.some((x) => x.id === p.id)
  const alternar = <T,>(xs: T[], x: T) => (xs.includes(x) ? xs.filter((y) => y !== x) : [...xs, x])
  return (
    <Modal
      titulo={existe ? 'Editar promoción' : 'Nueva promoción'} onCerrar={onCerrar}
      pie={<div className="flex gap-2">
        {existe && <Boton variante="peligro" aria-label="Eliminar promoción" onClick={async () => { if (await confirmar({ titulo: `¿Eliminar ${p.nombre}?`, accion: 'Eliminar', peligro: true })) { s.eliminarPromo(p.id); onCerrar() } }}><Trash2 size={20} /></Boton>}
        <Boton className="flex-1" onClick={() => resultado(s.guardarPromo({ ...p, nombre: p.nombre.trim() }), 'Promoción guardada') && onCerrar()}>Guardar promoción</Boton>
      </div>}
    >
      <div className="space-y-5">
        <Campo etiqueta="Nombre" value={p.nombre} placeholder="Ej. Happy Hour" onChange={(e) => setP({ ...p, nombre: e.target.value })} />
        <Segmentos etiqueta="Beneficio" valor={p.tipo} onCambio={(tipo) => setP({ ...p, tipo, valor: tipo === 'porcentaje' ? 20 : 0 })} opciones={[{ id: 'porcentaje', nombre: 'Porcentaje' }, { id: 'precio_fijo', nombre: 'Precio fijo' }, { id: '2x1', nombre: '2x1' }]} />
        {p.tipo !== '2x1' && <CampoNumero etiqueta={p.tipo === 'porcentaje' ? 'Descuento (%)' : 'Precio promocional'} valor={p.valor} onValor={(valor) => setP({ ...p, valor })} />}
        {p.tipo === '2x1' && <p className="text-sm text-tinta2">Cuenta las unidades iguales enviadas en la misma comanda, aunque sean de distintos comensales.</p>}
        <div><p className="mb-2 font-semibold">Días</p><div className="flex flex-wrap gap-2">{DIAS.map(([d, n]) => <Chip key={d} activo={p.dias.includes(d)} onClick={() => setP({ ...p, dias: alternar(p.dias, d) })}>{n}</Chip>)}</div></div>
        <div className="grid grid-cols-2 gap-3">
          <Campo etiqueta="Desde" type="time" value={p.desde} onChange={(e) => setP({ ...p, desde: e.target.value })} />
          <Campo etiqueta="Hasta" type="time" value={p.hasta} onChange={(e) => setP({ ...p, hasta: e.target.value })} ayuda={p.hasta < p.desde ? 'Termina al día siguiente' : undefined} />
        </div>
        <div><p className="mb-2 font-semibold">Categorías</p><div className="flex flex-wrap gap-2">{s.categorias.map((c) => <Chip key={c.id} activo={p.categoriaIds.includes(c.id)} onClick={() => setP({ ...p, categoriaIds: alternar(p.categoriaIds, c.id) })}>{c.nombre}</Chip>)}</div></div>
        <div>
          <label className="block"><span className="mb-1 block font-semibold">Productos sueltos</span>
            <select value="" onChange={(e) => e.target.value && setP({ ...p, productoIds: alternar(p.productoIds, e.target.value) })} className="min-h-12 w-full rounded-xl border-2 border-linea bg-panel px-3"><option value="">Agregar producto</option>{s.productos.filter((x) => !p.productoIds.includes(x.id)).map((x) => <option key={x.id} value={x.id}>{x.nombre}</option>)}</select>
          </label>
          <div className="mt-2 flex flex-wrap gap-2">{p.productoIds.map((id) => <Chip key={id} activo onClick={() => setP({ ...p, productoIds: alternar(p.productoIds, id) })}>{s.productos.find((x) => x.id === id)?.nombre} ×</Chip>)}</div>
        </div>
      </div>
    </Modal>
  )
}
