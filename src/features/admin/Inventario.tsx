import { Plus, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { CENTRAL, nombreBodega, stockTotal } from '../../domain/stock'
import type { Insumo } from '../../domain/types'
import { clp, fechaHora, normalizar, num } from '../../lib/formato'
import { nombreUsuario, useStore } from '../../store'
import { resultado } from '../../ui/avisos'
import { Boton, Campo, CampoNumero, Interruptor, Lista, Modal, Pagina, Panel, Segmentos, Vacio } from '../../ui/kit'

export function Inventario() {
  const s = useStore()
  const [sel, setSel] = useState<Insumo | 'nuevo' | null>(null)
  const [soloBajos, setSoloBajos] = useState(false)
  const [texto, setTexto] = useState('')
  const bajo = (i: Insumo) => stockTotal(i) <= i.minimo
  const lista = s.insumos.filter((i) => (!soloBajos || bajo(i)) && normalizar(i.nombre).includes(normalizar(texto.trim())))
  const multi = s.config.bodega === 'multi'
  return (
    <Pagina titulo="Inventario" bajada={multi ? 'Multi-bodega: cada estación descuenta de su propio stock.' : 'Bodega única: todas las ventas descuentan del mismo stock.'} accion={<Boton onClick={() => setSel('nuevo')}><Plus size={20} /> Nuevo insumo</Boton>}>
      <Panel>
        <Campo etiqueta="Buscar insumo" type="search" value={texto} onChange={(e) => setTexto(e.target.value)} />
        <Interruptor titulo="Solo bajo el mínimo" detalle={`${s.insumos.filter(bajo).length} insumos por reponer`} activo={soloBajos} onCambio={setSoloBajos} />
        {!lista.length && <Vacio>No hay insumos que mostrar.</Vacio>}
        <ul className="divide-y divide-linea">
          {lista.map((i) => (
            <li key={i.id}>
              <button type="button" onClick={() => setSel(i)} className="flex min-h-16 w-full items-center gap-3 py-2 text-left">
                <span className="min-w-0 flex-1"><strong className="block">{i.nombre}</strong>
                  <span className="cifra block text-sm text-tinta2">{multi ? Object.entries(i.stock).map(([b, n]) => `${nombreBodega(b, s.estaciones)} ${num(n)}`).join(' · ') : `Mínimo ${num(i.minimo)} ${i.unidad}`}</span></span>
                {bajo(i) && <span className="rounded-lg bg-peligro-suave px-2 py-1 text-sm font-bold text-peligro">{stockTotal(i) <= 0 ? 'Sin stock' : 'Bajo'}</span>}
                <span className="cifra w-24 text-right text-lg font-bold">{num(stockTotal(i))} <span className="text-sm font-normal text-tinta2">{i.unidad}</span></span>
              </button>
            </li>
          ))}
        </ul>
      </Panel>
      <Panel titulo="Últimos movimientos">
        {s.movimientosStock.length ? (
          <ul className="divide-y divide-linea">
            {s.movimientosStock.slice(0, 25).map((m) => {
              const i = s.insumos.find((x) => x.id === m.insumoId)
              return <li key={m.id} className="flex justify-between gap-3 py-2"><span className="min-w-0"><strong>{i?.nombre ?? 'Insumo eliminado'}</strong><span className="block text-sm text-tinta2">{m.motivo} · {fechaHora(m.fecha)} · {nombreUsuario(s, m.usuarioId)}</span></span><span className="cifra font-bold whitespace-nowrap">{m.delta > 0 ? '+' : '−'}{num(Math.abs(m.delta))} {i?.unidad}</span></li>
            })}
          </ul>
        ) : <Vacio>Las ventas y ajustes aparecerán aquí.</Vacio>}
      </Panel>
      {sel && <Ficha insumo={sel === 'nuevo' ? undefined : sel} onCerrar={() => setSel(null)} />}
    </Pagina>
  )
}

function Ficha({ insumo, onCerrar }: { insumo?: Insumo; onCerrar: () => void }) {
  const s = useStore()
  const multi = s.config.bodega === 'multi'
  const bodegas = multi ? [CENTRAL, ...s.estaciones.map((e) => e.id)] : [CENTRAL]
  const actual = s.insumos.find((x) => x.id === insumo?.id)
  const [pestana, setPestana] = useState<'mover' | 'datos'>(insumo ? 'mover' : 'datos')
  const [d, setD] = useState({ nombre: insumo?.nombre ?? '', unidad: insumo?.unidad ?? ('un' as Insumo['unidad']), costo: insumo?.costo ?? 0, minimo: insumo?.minimo ?? 0 })
  const [tipo, setTipo] = useState<'entrada' | 'merma' | 'conteo' | 'transferir'>('entrada')
  const [cant, setCant] = useState(0)
  const [bodega, setBodega] = useState(Object.keys(insumo?.stock ?? {})[0] ?? CENTRAL)
  const [hacia, setHacia] = useState(bodegas[1] ?? CENTRAL)
  const aqui = actual?.stock[bodega] ?? 0

  const mover = () => {
    let e: string | undefined
    if (!insumo) return
    if (tipo === 'transferir') e = s.transferirStock(insumo.id, bodega, hacia, cant)
    else if (tipo !== 'conteo' && !cant) e = 'Indica la cantidad.'
    else s.ajustarStock(insumo.id, bodega, tipo === 'entrada' ? cant : tipo === 'merma' ? -cant : cant - aqui, { entrada: 'Compra o reposición', merma: 'Merma', conteo: 'Conteo físico' }[tipo])
    if (resultado(e, 'Stock actualizado')) onCerrar()
  }
  return (
    <Modal
      titulo={insumo?.nombre ?? 'Nuevo insumo'} onCerrar={onCerrar}
      pie={pestana === 'mover' ? <Boton className="w-full" onClick={mover}>Registrar movimiento</Boton> : (
        <div className="flex gap-2">
          {insumo && <Boton variante="peligro" aria-label="Eliminar insumo" onClick={() => resultado(s.eliminarInsumo(insumo.id), 'Insumo eliminado') && onCerrar()}><Trash2 size={20} /></Boton>}
          <Boton className="flex-1" onClick={() => resultado(s.guardarInsumo({ ...d, nombre: d.nombre.trim(), id: insumo?.id }), 'Insumo guardado') && onCerrar()}>Guardar insumo</Boton>
        </div>
      )}
    >
      {insumo && <Segmentos etiqueta="Sección" className="mb-4" valor={pestana} onCambio={setPestana} opciones={[{ id: 'mover', nombre: 'Mover stock' }, { id: 'datos', nombre: 'Datos del insumo' }]} />}
      {pestana === 'mover' && insumo ? (
        <div className="space-y-4">
          <Segmentos etiqueta="Movimiento" valor={tipo} onCambio={setTipo} opciones={[{ id: 'entrada', nombre: 'Entrada' }, { id: 'merma', nombre: 'Merma' }, { id: 'conteo', nombre: 'Conteo' }, ...(multi ? [{ id: 'transferir' as const, nombre: 'Transferir' }] : [])]} />
          {multi && <Lista etiqueta={tipo === 'transferir' ? 'Desde' : 'Bodega'} value={bodega} onChange={(e) => setBodega(e.target.value)}>{bodegas.map((b) => <option key={b} value={b}>{nombreBodega(b, s.estaciones)} ({num(actual?.stock[b] ?? 0)})</option>)}</Lista>}
          {tipo === 'transferir' && <Lista etiqueta="Hacia" value={hacia} onChange={(e) => setHacia(e.target.value)}>{bodegas.map((b) => <option key={b} value={b}>{nombreBodega(b, s.estaciones)} ({num(actual?.stock[b] ?? 0)})</option>)}</Lista>}
          <CampoNumero etiqueta={`${tipo === 'conteo' ? 'Cantidad contada' : 'Cantidad'} (${insumo.unidad})`} valor={cant} onValor={setCant} ayuda={`Ahora hay ${num(aqui)} ${insumo.unidad}`} />
        </div>
      ) : (
        <div className="space-y-4">
          <Campo etiqueta="Nombre" value={d.nombre} onChange={(e) => setD({ ...d, nombre: e.target.value })} />
          <Lista etiqueta="Unidad" value={d.unidad} onChange={(e) => setD({ ...d, unidad: e.target.value as Insumo['unidad'] })}><option value="un">Unidades</option><option value="g">Gramos</option><option value="ml">Mililitros</option></Lista>
          <CampoNumero etiqueta={`Costo por ${{ un: 'unidad', g: 'gramo', ml: 'mililitro' }[d.unidad]}`} valor={d.costo} onValor={(costo) => setD({ ...d, costo })} ayuda={d.costo && d.unidad !== 'un' ? `${clp(d.costo * 1000)} por ${d.unidad === 'g' ? 'kilo' : 'litro'}` : undefined} />
          <CampoNumero etiqueta="Stock mínimo" valor={d.minimo} onValor={(minimo) => setD({ ...d, minimo })} ayuda="Bajo esta cantidad aparece en «por reponer»." />
        </div>
      )}
    </Modal>
  )
}
