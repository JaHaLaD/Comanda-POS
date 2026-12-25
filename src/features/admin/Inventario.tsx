import { CircleAlert, Plus, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { CENTRAL, nombreBodega, stockTotal } from '../../domain/stock'
import { nivelDe, nombreMayor, optimoDe, porMayor, rendimientoDe, revisarConteo, SUGERIDAS, toleranciaConteo, toleranciaDe, verCantidad } from '../../domain/insumos'
import type { Insumo } from '../../domain/types'
import { clp, fechaHora, normalizar, num } from '../../lib/formato'
import { uid } from '../../lib/id'
import { nombreUsuario, useStore } from '../../store'
import { resultado } from '../../ui/avisos'
import { CampoCantidad } from './Cantidad'
import { Boton, BotonIcono, Campo, CampoDecimal, CampoNumero, Chip, Interruptor, Lista, Modal, Pagina, Panel, Segmentos, Vacio } from '../../ui/kit'

export function Inventario() {
  const s = useStore()
  const [sel, setSel] = useState<Insumo | 'nuevo' | null>(null)
  const [soloBajos, setSoloBajos] = useState(false)
  const [texto, setTexto] = useState('')
  const bajo = (i: Insumo) => nivelDe(i, s.config) !== 'bien'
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
                  <span className="cifra block text-sm text-tinta2">{multi ? Object.entries(i.stock).map(([b, n]) => `${nombreBodega(b, s.estaciones)} ${verCantidad(n, i.unidad)}`).join(' · ') : `Mínimo ${verCantidad(i.minimo, i.unidad)}`}{rendimientoDe(i) < 100 && ` · rinde ${rendimientoDe(i)}%`}</span></span>
                {bajo(i) && <span className={`rounded-lg px-2 py-1 text-sm font-bold ${nivelDe(i, s.config) === 'critico' ? 'bg-peligro-suave text-peligro' : 'bg-[#ffd23f] text-[#2a1f00]'}`}>{stockTotal(i) <= 0 ? 'Sin stock' : nivelDe(i, s.config) === 'critico' ? 'Crítico' : 'Bajo'}</span>}
                <span className="cifra min-w-20 text-right text-lg font-bold whitespace-nowrap">{verCantidad(stockTotal(i), i.unidad)}</span>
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
              return <li key={m.id} className="flex justify-between gap-3 py-2"><span className="min-w-0"><strong>{m.alerta && <CircleAlert size={16} className="mr-1 inline text-peligro" aria-label="Fuera de tolerancia" />}{i?.nombre ?? 'Insumo eliminado'}</strong><span className="block text-sm text-tinta2">{m.motivo} · {fechaHora(m.fecha)} · {nombreUsuario(s, m.usuarioId)}</span></span><span className="cifra font-bold whitespace-nowrap">{m.delta > 0 ? '+' : '−'}{i ? verCantidad(Math.abs(m.delta), i.unidad) : num(Math.abs(m.delta))}</span></li>
            })}
          </ul>
        ) : <Vacio>Las ventas y ajustes aparecerán aquí.</Vacio>}
      </Panel>
      {sel && <Ficha insumo={sel === 'nuevo' ? undefined : sel} onCerrar={() => setSel(null)} />}
    </Pagina>
  )
}

const TIPO = { entrada: 'Compra o reposición', merma: 'Merma', conteo: 'Conteo físico' }

function Ficha({ insumo, onCerrar }: { insumo?: Insumo; onCerrar: () => void }) {
  const s = useStore()
  const multi = s.config.bodega === 'multi'
  const bodegas = multi ? [CENTRAL, ...s.estaciones.map((e) => e.id)] : [CENTRAL]
  const actual = s.insumos.find((x) => x.id === insumo?.id)
  const [pestana, setPestana] = useState<'mover' | 'datos'>(insumo ? 'mover' : 'datos')
  const [d, setD] = useState<Omit<Insumo, 'id' | 'stock'>>(() => { const { id: _i, stock: _s, ...resto } = insumo ?? { id: '', stock: {}, nombre: '', unidad: 'un' as const, costo: 0, minimo: 0 }; return resto })
  const [tipo, setTipo] = useState<'entrada' | 'merma' | 'conteo' | 'transferir'>('entrada')
  const [cant, setCant] = useState(0)
  const [sucio, setSucio] = useState(false)
  const [motivo, setMotivo] = useState('')
  const [bodega, setBodega] = useState(Object.keys(insumo?.stock ?? {})[0] ?? CENTRAL)
  const [hacia, setHacia] = useState(bodegas[1] ?? CENTRAL)
  const aqui = actual?.stock[bodega] ?? 0
  const rinde = rendimientoDe(actual ?? {})
  const puedeSucio = rinde < 100 && (tipo === 'entrada' || tipo === 'conteo')
  const limpio = puedeSucio && sucio ? Math.round(cant * rinde * 10) / 1000 : cant
  const conteo = actual && tipo === 'conteo' ? revisarConteo(actual, aqui, limpio, s.config) : undefined

  const mover = () => {
    let e: string | undefined
    if (!insumo) return
    if (tipo === 'transferir') e = s.transferirStock(insumo.id, bodega, hacia, cant)
    else if (tipo === 'conteo') e = s.contarStock(insumo.id, bodega, limpio, motivo)
    else if (!cant) e = 'Indica la cantidad.'
    else s.ajustarStock(insumo.id, bodega, tipo === 'entrada' ? limpio : -cant, TIPO[tipo])
    if (resultado(e, 'Stock actualizado')) onCerrar()
  }
  const mil = porMayor(d.unidad)
  const guardar = () => resultado(s.guardarInsumo({ ...d, nombre: d.nombre.trim(), medidas: d.medidas?.length ? d.medidas.map((m) => ({ ...m, nombre: m.nombre.trim() })) : undefined, id: insumo?.id }), 'Insumo guardado') && onCerrar()
  const medidas = d.medidas ?? []
  return (
    <Modal
      titulo={insumo?.nombre ?? 'Nuevo insumo'} onCerrar={onCerrar}
      pie={pestana === 'mover' ? <Boton className="w-full" onClick={mover}>Registrar movimiento</Boton> : (
        <div className="flex gap-2">
          {insumo && <Boton variante="peligro" aria-label="Eliminar insumo" onClick={() => resultado(s.eliminarInsumo(insumo.id), 'Insumo eliminado') && onCerrar()}><Trash2 size={20} /></Boton>}
          <Boton className="flex-1" onClick={guardar}>Guardar insumo</Boton>
        </div>
      )}
    >
      {insumo && <Segmentos etiqueta="Sección" className="mb-4" valor={pestana} onCambio={setPestana} opciones={[{ id: 'mover', nombre: 'Mover stock' }, { id: 'datos', nombre: 'Datos del insumo' }]} />}
      {pestana === 'mover' && insumo ? (
        <div className="space-y-4">
          <Segmentos etiqueta="Movimiento" valor={tipo} onCambio={setTipo} opciones={[{ id: 'entrada', nombre: 'Entrada' }, { id: 'merma', nombre: 'Merma' }, { id: 'conteo', nombre: 'Conteo' }, ...(multi ? [{ id: 'transferir' as const, nombre: 'Transferir' }] : [])]} />
          {multi && <Lista etiqueta={tipo === 'transferir' ? 'Desde' : 'Bodega'} value={bodega} onChange={(e) => setBodega(e.target.value)}>{bodegas.map((b) => <option key={b} value={b}>{nombreBodega(b, s.estaciones)} ({verCantidad(actual?.stock[b] ?? 0, insumo.unidad)})</option>)}</Lista>}
          {tipo === 'transferir' && <Lista etiqueta="Hacia" value={hacia} onChange={(e) => setHacia(e.target.value)}>{bodegas.map((b) => <option key={b} value={b}>{nombreBodega(b, s.estaciones)} ({verCantidad(actual?.stock[b] ?? 0, insumo.unidad)})</option>)}</Lista>}
          <CampoCantidad etiqueta={tipo === 'conteo' ? 'Cantidad contada' : 'Cantidad'} insumo={actual ?? insumo} grande={aqui >= 1000} valor={cant} onValor={setCant} ayuda={`Ahora hay ${verCantidad(aqui, insumo.unidad)}`} />
          {puedeSucio && <Interruptor titulo="Está sin limpiar" detalle={sucio && cant ? `Rinde ${rinde}%: equivale a ${verCantidad(limpio, insumo.unidad)} limpios` : `Rinde ${rinde}%: se descuentan cáscaras, huesos o recortes`} activo={sucio} onCambio={setSucio} />}
          {tipo === 'entrada' && <p className="text-sm text-tinta2">Esto no cambia el costo. Si tienes la factura, ingrésala en Compras.</p>}
          {conteo && cant > 0 && (
            <div className={`rounded-xl p-3 ${conteo.fuera ? 'bg-peligro-suave' : 'bg-libre text-libre-tx'}`}>
              <strong className="block">{conteo.delta === 0 ? 'Calza justo' : `${conteo.delta > 0 ? 'Sobran' : 'Faltan'} ${verCantidad(Math.abs(conteo.delta), insumo.unidad)} (${num(Math.round(Math.abs(conteo.pct) * 10) / 10)}%)`}</strong>
              <span className="text-sm">{conteo.fuera ? `Fuera de la tolerancia de ±${toleranciaDe(actual!, s.config)}%: escribe qué pasó.` : `Dentro de la tolerancia de ±${toleranciaDe(actual!, s.config)}%.`}</span>
            </div>
          )}
          {conteo?.fuera && <Campo etiqueta="Motivo de la diferencia" value={motivo} maxLength={120} onChange={(e) => setMotivo(e.target.value)} />}
        </div>
      ) : (
        <div className="space-y-4">
          <Campo etiqueta="Nombre" value={d.nombre} onChange={(e) => setD({ ...d, nombre: e.target.value })} />
          <Lista etiqueta="Unidad" value={d.unidad} onChange={(e) => setD({ ...d, unidad: e.target.value as Insumo['unidad'] })}><option value="un">Unidades</option><option value="g">Gramos</option><option value="ml">Mililitros</option></Lista>
          <CampoDecimal
            etiqueta="% de Rendimiento Estimado" valor={rendimientoDe(d)} onValor={(n) => setD({ ...d, rendimiento: Math.min(100, n) })}
            ayuda={rendimientoDe(d) < 100 && rendimientoDe(d) > 0 ? `De 10 ${nombreMayor(d.unidad)} comprados quedan ${num(rendimientoDe(d) / 10)} usables. Se aplica a las próximas compras.` : 'Cuánto queda después de limpiar. 100% si se usa todo.'}
          />
          <CampoNumero key={d.unidad} etiqueta={`Costo por ${{ un: 'unidad', g: 'kilo', ml: 'litro' }[d.unidad]}${rendimientoDe(d) < 100 ? ' limpio' : ''}`} valor={Math.round(d.costo * mil)} onValor={(n) => setD({ ...d, costo: n / mil })} ayuda={`${d.costo ? `${clp(Math.round(d.costo * mil))} sin IVA. ` : ''}Se actualiza solo al ingresar compras.`} />
          <CampoCantidad key={`min${d.unidad}`} etiqueta="Stock mínimo" insumo={{ unidad: d.unidad }} grande={d.minimo >= 1000} valor={d.minimo} onValor={(minimo) => setD({ ...d, minimo })} ayuda="Bajo esta cantidad avisa la campana." />
          <CampoCantidad key={`opt${d.unidad}`} etiqueta="Stock óptimo" insumo={{ unidad: d.unidad }} grande={(d.optimo ?? d.minimo) >= 1000} valor={d.optimo ?? 0} onValor={(n) => setD({ ...d, optimo: n || undefined })} ayuda={d.optimo ? 'Hasta aquí sugiere reponer.' : `Vacío: sugiere volver a ${verCantidad(optimoDe({ ...d, id: '', stock: {} }), d.unidad)}, el doble del mínimo.`} />
          <CampoDecimal etiqueta="Tolerancia al contar (±%)" placeholder={`${toleranciaConteo(s.config)} (la general)`} valor={d.tolerancia ?? 0} onValor={(n) => setD({ ...d, tolerancia: n ? Math.min(100, n) : undefined })} ayuda="Diferencia aceptable en un conteo. Vacío: usa la de Configuración." />
          <section>
            <h3 className="font-semibold">Medidas de cocina y barra</h3>
            <p className="text-sm text-tinta2">Para escribir recetas en cucharadas, shots o porciones. Pesa una y anota cuánto trae.</p>
            {medidas.map((m) => (
              <div key={m.id} className="mt-2 flex items-end gap-2">
                <Campo etiqueta="Medida" className="flex-1" value={m.nombre} maxLength={24} onChange={(e) => setD({ ...d, medidas: medidas.map((x) => (x.id === m.id ? { ...x, nombre: e.target.value } : x)) })} />
                <CampoDecimal etiqueta={`Trae (${d.unidad})`} className="w-28" valor={m.cantidad} onValor={(cantidad) => setD({ ...d, medidas: medidas.map((x) => (x.id === m.id ? { ...x, cantidad } : x)) })} />
                <BotonIcono titulo={`Quitar ${m.nombre || 'medida'}`} onClick={() => setD({ ...d, medidas: medidas.filter((x) => x.id !== m.id) })}><Trash2 size={18} /></BotonIcono>
              </div>
            ))}
            <div className="mt-3 flex flex-wrap gap-2">
              {[...SUGERIDAS[d.unidad].filter((x) => !medidas.some((m) => m.nombre === x.nombre)), { nombre: '', cantidad: 0 }].map((x) => <Chip key={x.nombre} onClick={() => setD({ ...d, medidas: [...medidas, { id: uid(), ...x }] })}><Plus size={16} /> {x.nombre || 'Otra'}</Chip>)}
            </div>
          </section>
        </div>
      )}
    </Modal>
  )
}
