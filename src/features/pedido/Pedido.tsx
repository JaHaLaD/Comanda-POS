import { ArrowLeft, BellRing, ChevronUp, Clock, Receipt, Search, Trash2, UserPlus, X } from 'lucide-react'
import { useMemo, useRef, useState } from 'react'
import { activos, borradores, destinoDe, envioDe, sumar, unidades, vigentes } from '../../domain/cuenta'
import { grupoDe, nombreGrupo } from '../../domain/mesas'
import { fueraDeHorario, precioVigente } from '../../domain/promos'
import { porciones } from '../../domain/stock'
import { ticketsDe, type Ticket } from '../../domain/ticket'
import type { Cuenta, Producto } from '../../domain/types'
import { clp, normalizar, plural } from '../../lib/formato'
import { usePuede, useStore } from '../../store'
import { confirmar, resultado } from '../../ui/avisos'
import { ir, useAhora } from '../../ui/hooks'
import { Marcas } from '../../ui/Tonos'
import { Boton, BotonIcono, Chip, Modal, Vacio } from '../../ui/kit'
import { Comandas } from '../produccion/Comandas'
import { imprimeAlEnviar } from '../produccion/impresion'
import { Comensales } from './Comensales'
import { Modificadores } from './Modificadores'
import { BarraFijar, nombreDestino, ParaQuien, unidadesDe, type Destino } from './ParaQuien'
import { VerPedido } from './VerPedido'

const VOLVER = { mesa: 'mesas', mostrador: 'venta', delivery: 'pedidos', retiro: 'pedidos', habitacion: 'pedidos', app: 'pedidos' }

export function Pedido({ cuenta }: { cuenta: Cuenta }) {
  const s = useStore()
  const puede = usePuede()
  const ahora = useAhora()
  /** Persona fijada (null: compartir). Sin fijar, cada producto pregunta para quién es. */
  const [fijado, setFijado] = useState<string | null>()
  const [preguntar, setPreguntar] = useState<Producto | null>(null)
  const [categoria, setCategoria] = useState('todas')
  const [texto, setTexto] = useState('')
  const [buscando, setBuscando] = useState(false)
  const [armando, setArmando] = useState<{ producto: Producto; para: Destino } | null>(null)
  const [ver, setVer] = useState(false)
  const [gestionar, setGestionar] = useState(false)
  const [servir, setServir] = useState(false)
  const [papel, setPapel] = useState<{ tickets: Ticket[]; enviada: boolean } | null>(null)
  const buscador = useRef<HTMLInputElement>(null)

  const mesa = s.mesas.find((m) => m.id === cuenta.mesaId)
  const titulo = destinoDe(cuenta, mesa && nombreGrupo(grupoDe(mesa, s.mesas)))
  const esMesa = cuenta.canal === 'mesa'
  const gente = activos(cuenta)
  const fijo = gente.length > 1 && (fijado === null || gente.some((c) => c.id === fijado)) ? fijado : undefined
  const nuevos = borradores(cuenta)
  const lineas = vigentes(cuenta)
  const listos = s.comandas.filter((k) => k.cuentaId === cuenta.id).flatMap((k) => k.items).filter((i) => i.estado === 'listo')

  const productos = useMemo(() => {
    const q = normalizar(texto.trim())
    return s.productos.filter((p) => p.activo && (q ? normalizar(`${p.nombre} ${p.descripcion ?? ''}`).includes(q) : categoria === 'todas' || p.categoriaId === categoria))
  }, [s.productos, texto, categoria])
  const grupos = s.categorias.map((c) => ({ c, ps: productos.filter((p) => p.categoriaId === c.id) })).filter((g) => g.ps.length)

  const tocar = (p: Producto) => {
    if (esMesa && gente.length > 1 && fijo === undefined) return setPreguntar(p)
    // Con apertura directa nadie dijo cuántos son: queda para la mesa.
    agregar(p, fijo ?? (gente.length === 1 && s.config.apertura !== 'directa' ? gente[0].id : null))
  }
  const agregar = (p: Producto, para: Destino) => {
    setPreguntar(null)
    if (p.pasos.length) setArmando({ producto: p, para })
    else resultado(s.agregarProducto(cuenta.id, p, { para }))
  }
  const salir = () => ir(VOLVER[cuenta.canal])
  const alEnviar = () => {
    setVer(false)
    setFijado(undefined)
    const ultima = useStore.getState().comandas.filter((k) => k.cuentaId === cuenta.id).at(-1)
    if (ultima && imprimeAlEnviar()) setPapel({ tickets: ticketsDe(ultima, s.estaciones, s.usuarios), enviada: true })
    else salir()
  }
  const verComandas = () => {
    setVer(false)
    setPapel({ tickets: s.comandas.filter((k) => k.cuentaId === cuenta.id).flatMap((k) => ticketsDe(k, s.estaciones, s.usuarios)), enviada: false })
  }
  const liberar = async () => {
    if (await confirmar({ titulo: esMesa ? '¿Liberar la mesa?' : '¿Descartar el pedido?', detalle: 'No tiene consumos enviados.', accion: esMesa ? 'Liberar mesa' : 'Descartar', peligro: true })) {
      s.descartarBorradores(cuenta.id)
      if (resultado(s.cerrarCuenta(cuenta.id))) ir(VOLVER[cuenta.canal])
    }
  }

  if (cuenta.estado === 'cerrada' || cuenta.estado === 'anulada')
    return <div className="p-6"><Vacio accion={<Boton onClick={() => ir(VOLVER[cuenta.canal])}>Volver</Boton>}>Esta cuenta ya está cerrada.</Vacio></div>

  return (
    <div className="flex h-[calc(100dvh-var(--aviso))] flex-col">
      <header className="z-10 shrink-0 border-b border-linea bg-panel">
        <div className="flex items-center gap-2 p-2 sm:px-4">
          <BotonIcono titulo="Volver" onClick={() => ir(VOLVER[cuenta.canal])}><ArrowLeft /></BotonIcono>
          <div className="min-w-0 flex-1">
            <h1 className="truncate text-xl leading-tight">{titulo}</h1>
            <p className="truncate text-sm text-tinta2">{esMesa ? plural(gente.length, 'comensal', 'comensales') : (cuenta.cliente?.direccion ?? `Pedido #${cuenta.folio}`)}{cuenta.estado === 'pidiendo_cuenta' && ' · pidió la cuenta'}</p>
          </div>
          {!cuenta.app && !lineas.some((l) => l.estado === 'comandada') && <BotonIcono titulo={esMesa ? 'Liberar mesa' : 'Descartar pedido'} onClick={liberar}><Trash2 size={21} /></BotonIcono>}
          {!cuenta.app && lineas.some((l) => l.estado === 'comandada') && (
            <Boton variante="cuenta" tam="sm" onClick={() => ir(`cobro/${cuenta.id}`)}><Receipt size={18} /> {puede('cobrar') ? 'Cobrar' : 'Cuenta'}</Boton>
          )}
        </div>
        {esMesa && (
          <BarraFijar cuenta={cuenta} fijo={fijo} onFijar={setFijado}>
            {gente.length > 1 && <Chip activo={fijo === null} onClick={() => setFijado(fijo === null ? undefined : null)}>Compartir</Chip>}
            <Chip onClick={() => setGestionar(true)} aria-label="Sumar o retirar comensales"><UserPlus size={19} />{gente.length < 2 && ' Sumar comensal'}</Chip>
          </BarraFijar>
        )}
        <div className="sin-barra flex gap-1 overflow-x-auto border-t border-linea px-3 sm:px-4" role="group" aria-label="Categorías">
          {[{ id: 'todas', nombre: 'Toda la carta' }, ...s.categorias].map((c) => (
            <button
              key={c.id} type="button" aria-pressed={!texto && categoria === c.id} onClick={() => { setCategoria(c.id); setTexto('') }}
              className={`min-h-12 border-b-4 px-3 font-semibold whitespace-nowrap ${!texto && categoria === c.id ? 'border-tinta' : 'border-transparent text-tinta2'}`}
            >
              {c.nombre}
            </button>
          ))}
        </div>
      </header>

      <main className="min-h-0 flex-1 overflow-y-auto px-3 pt-3 pb-24 sm:px-4">
        {listos.length > 0 && (
          <button type="button" onClick={() => setServir(true)} className="mb-3 flex min-h-12 w-full items-center gap-2 rounded-xl border-2 border-libre-borde bg-libre px-4 font-bold text-libre-tx">
            <BellRing size={20} /> {plural(listos.length, 'plato listo', 'platos listos')} para servir
          </button>
        )}
        {grupos.map(({ c, ps }) => (
          <section key={c.id} className="mb-5">
            <h2 className="mb-2">{c.nombre}</h2>
            <div className="grid grid-cols-2 gap-x-2.5 gap-y-4 pt-1 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
              {ps.map((p) => {
                const { precio, promo } = precioVigente(p, s.promociones, ahora)
                const quedan = porciones(p, s.insumos, s.config.bodega)
                const agotado = quedan <= 0
                const fuera = cuenta.app ? undefined : fueraDeHorario(p, ahora)
                const bloqueado = !!fuera || (agotado && s.config.stockCero === 'bloquear')
                const suyas = nuevos.filter((l) => l.productoId === p.id)
                const enPedido = unidades(suyas)
                return (
                  <button
                    key={p.id} type="button" disabled={bloqueado} onClick={() => tocar(p)}
                    className={`relative flex min-h-28 flex-col rounded-2xl border-2 bg-panel p-3 text-left transition active:scale-[.97] disabled:bg-transparent disabled:text-tinta2 ${enPedido ? 'border-tinta' : 'border-transparent disabled:border-linea'}`}
                  >
                    <span className={`leading-snug font-bold ${enPedido && !esMesa ? 'pr-8' : ''}`}>{p.nombre}</span>
                    {p.descripcion && <span className="mt-0.5 line-clamp-2 text-xs text-tinta2">{p.descripcion}</span>}
                    {fuera && <span className="mt-1 flex items-start gap-1 text-xs font-bold"><Clock size={14} className="mt-px shrink-0" /> {fuera}</span>}
                    {promo && <span className="mt-1 self-start rounded-md bg-ocupada px-1.5 py-0.5 text-xs font-bold text-ocupada-tx">{promo.tipo === '2x1' ? '2x1 ahora' : promo.nombre}</span>}
                    <span className="mt-auto flex w-full items-end justify-between gap-1 pt-2">
                      <span className="cifra text-lg font-extrabold">{promo && precio !== p.precio && <s className="mr-1.5 text-sm font-medium text-tinta2">{clp(p.precio)}</s>}{clp(precio)}</span>
                      {!fuera && (agotado || quedan <= 5) && <span className={`text-xs font-bold ${agotado ? 'text-peligro' : 'text-tinta2'}`}>{bloqueado ? 'Agotado' : agotado ? 'Sin stock' : `Quedan ${quedan}`}</span>}
                    </span>
                    {enPedido > 0 && esMesa && <Marcas cuenta={cuenta} lineas={suyas} />}
                    {enPedido > 0 && !esMesa && <span className="cifra absolute top-2 right-2 grid min-w-8 place-items-center rounded-full bg-accion px-2 py-1 text-sm font-bold text-accion-tx">{enPedido}</span>}
                  </button>
                )
              })}
            </div>
          </section>
        ))}
        {!grupos.length && <Vacio>{texto ? `Nada en la carta coincide con «${texto}».` : 'Esta categoría no tiene productos.'}</Vacio>}
      </main>

      <div className="relative z-10 shrink-0">
        <div className={`absolute right-3 bottom-full mb-3 sm:right-4 ${buscando ? 'left-3 sm:left-auto sm:w-96' : ''}`}>
          {buscando ? (
            <div className="flex items-center rounded-2xl border-2 border-tinta bg-panel shadow-xl">
              <Search className="ml-3 shrink-0" size={20} />
              <input
                ref={buscador} autoFocus type="search" enterKeyHint="search" aria-label="Buscar en la carta" placeholder="Buscar en la carta" value={texto} onChange={(e) => setTexto(e.target.value)}
                className="min-h-13 min-w-0 flex-1 bg-transparent px-3 outline-none [&::-webkit-search-cancel-button]:hidden"
              />
              <BotonIcono titulo="Cerrar búsqueda" onClick={() => { setBuscando(false); setTexto('') }}><X /></BotonIcono>
            </div>
          ) : (
            <button type="button" onClick={() => setBuscando(true)} className="flex min-h-14 items-center gap-2 rounded-2xl border-2 border-linea bg-panel px-5 font-bold shadow-xl active:scale-95"><Search size={20} /> Buscar</button>
          )}
        </div>
        <div className="flex items-center gap-3 border-t border-linea bg-panel p-3 pb-[max(.75rem,env(safe-area-inset-bottom))] sm:px-4">
          <div className="min-w-0 flex-1 leading-tight">
            <p className="cifra text-2xl font-extrabold">{clp(cuenta.app ? cuenta.app.total : sumar(lineas) + envioDe(cuenta))}</p>
            <p className="cifra text-sm text-tinta2">{plural(unidades(lineas), 'ítem', 'ítems')}{nuevos.length > 0 && <strong className="text-tinta"> · {unidades(nuevos)} por enviar</strong>}{cuenta.app ? ' · total de la app' : envioDe(cuenta) > 0 && ` · con envío ${clp(envioDe(cuenta))}`}</p>
          </div>
          <Boton tam="lg" disabled={!lineas.length} onClick={() => setVer(true)}>Ver Pedido <ChevronUp /></Boton>
        </div>
      </div>

      {armando && (
        <Modificadores
          producto={armando.producto} para={esMesa ? nombreDestino(cuenta, armando.para) : undefined} fijas={Array.isArray(armando.para) ? unidadesDe(armando.para) : undefined} onCerrar={() => setArmando(null)}
          onListo={(o) => { if (resultado(s.agregarProducto(cuenta.id, armando.producto, { ...o, para: armando.para }))) setArmando(null) }}
        />
      )}
      {preguntar && <ParaQuien cuenta={cuenta} producto={preguntar} onElegir={(d) => agregar(preguntar, d)} onCerrar={() => setPreguntar(null)} />}
      {ver && <VerPedido cuenta={cuenta} titulo={titulo} onCerrar={() => setVer(false)} onEnviado={alEnviar} onComandas={verComandas} />}
      {papel && <Comandas tickets={papel.tickets} titulo={titulo} auto={papel.enviada} onCerrar={() => { setPapel(null); if (papel.enviada) salir() }} />}
      {gestionar && <Comensales cuenta={cuenta} onCerrar={() => setGestionar(false)} />}
      {servir && listos.length > 0 && (
        <Modal
          titulo="Listos para servir" onCerrar={() => setServir(false)} ancho="max-w-md"
          pie={<Boton className="w-full" tam="lg" onClick={() => { s.marcarItems(listos.map((i) => i.id), 'entregado'); setServir(false) }}>Ya los entregué todos</Boton>}
        >
          <ul className="space-y-2">
            {listos.map((i) => (
              <li key={i.id} className="flex items-center gap-3 rounded-xl bg-suave p-3">
                <span className="min-w-0 flex-1"><strong className="cifra">{i.cantidad} × {i.nombre}</strong><span className="block text-sm text-tinta2">{i.comensal}</span></span>
                <Boton tam="sm" variante="borde" onClick={() => s.marcarItems([i.id], 'entregado')}>Entregado</Boton>
              </li>
            ))}
          </ul>
        </Modal>
      )}
    </div>
  )
}
