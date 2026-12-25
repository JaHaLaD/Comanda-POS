import { Camera, FileUp, Keyboard, PencilLine, Plus, ScanLine, X } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { envaseDe, faltasDe, nombreDocumento, porReclamar, RECLAMAR, totalCompra, vincular, type Borrador } from '../../domain/compras'
import type { Leido } from '../../domain/factura'
import { fechaLocal, usableDe, verCantidad } from '../../domain/insumos'
import { CENTRAL } from '../../domain/stock'
import type { Compra } from '../../domain/types'
import { clp, fechaHora, num, plural } from '../../lib/formato'
import { uid } from '../../lib/id'
import { LOCAL } from '../../nube/modo'
import { leerFactura } from '../../nube/lector'
import { nombreUsuario, useStore } from '../../store'
import { guardarBorradorCompra, leerBorradorCompra } from '../../store/almacen'
import { confirmar } from '../../ui/avisos'
import { Boton, BotonIcono, Interruptor, Modal, Pagina, Panel, Vacio } from '../../ui/kit'
import { PreIngreso } from './PreIngreso'

const recuperar = (): Borrador | null => {
  try { const b = JSON.parse(leerBorradorCompra() ?? 'null') as Borrador | null; return Array.isArray(b?.lineas) && Array.isArray(b.avisos) ? b : null } catch { return null }
}
const diaMes = (f: string) => new Date(`${f}T12:00`).toLocaleDateString('es-CL', { day: '2-digit', month: 'short', year: 'numeric' })

export function Compras() {
  const s = useStore()
  const [borrador, setBorrador] = useState(recuperar)
  const [abierto, setAbierto] = useState(false)
  const [escanear, setEscanear] = useState(false)
  const [fotos, setFotos] = useState<string[]>([])
  const [ver, setVer] = useState<string | null>(null)
  const [soloReclamos, setSoloReclamos] = useState(false)
  const reclamos = s.compras.filter(porReclamar)
  const lista = soloReclamos ? reclamos : s.compras
  const poner = (b: Borrador | null) => { setBorrador(b); guardarBorradorCompra(b && JSON.stringify(b)) }
  // Las fotos quedan solo en pantalla mientras se revisa; no se guardan.
  const vivas = useRef(fotos)
  useEffect(() => { vivas.current = fotos }, [fotos])
  useEffect(() => () => vivas.current.forEach((f) => URL.revokeObjectURL(f)), [])

  const empezar = async (leido: Leido, origen: Compra['origen'], imagenes: string[] = []) => {
    if (borrador && !(await confirmar({ titulo: '¿Descartar la compra a medio revisar?', detalle: `${borrador.proveedor || 'Sin proveedor'} · ${plural(borrador.lineas.length, 'producto', 'productos')}. Nada de eso entró a bodega.`, accion: 'Descartar y seguir', peligro: true }))) return
    fotos.forEach((f) => URL.revokeObjectURL(f))
    setFotos(imagenes)
    const proveedor = leido.proveedor ?? ''
    poner({
      documento: leido.documento ?? 'factura', numero: leido.numero ?? '', proveedor, rut: leido.rut ?? s.compras.find((c) => c.proveedor === proveedor)?.rut, emitida: leido.emitida ?? (origen === 'manual' ? fechaLocal() : ''),
      origen, bodegaId: CENTRAL, avisos: leido.avisos,
      lineas: leido.lineas.map((l) => {
        const v = vincular(l.descripcion, proveedor, s.compras, s.insumos, leido.rut)
        const insumo = s.insumos.find((i) => i.id === v?.insumoId)
        return { id: uid(), descripcion: l.descripcion, insumoId: '', factor: 1, unidad: 'un', ...v, ...(insumo && /[a-z]/i.test(l.unidad) && envaseDirecto(l.unidad, insumo)), facturado: l.cantidad, recibido: l.cantidad, precio: l.precio, revisada: false, ...(l.dudosa && { dudosa: true }) }
      }),
    })
    setEscanear(false)
    setAbierto(true)
    window.scrollTo(0, 0)
  }
  if (abierto && borrador) return <PreIngreso borrador={borrador} fotos={fotos} onCambio={poner} onVolver={() => setAbierto(false)} onListo={(id) => { poner(null); setFotos([]); setAbierto(false); if (id) setVer(id) }} />

  const compra = s.compras.find((c) => c.id === ver)
  return (
    <Pagina titulo="Compras" bajada="Ingresa lo que llega de los proveedores. Nada entra a bodega hasta que lo cuentes y confirmes.">
      <div className="grid gap-2 sm:grid-cols-2">
        <Boton tam="lg" onClick={() => setEscanear(true)}><ScanLine /> Escanear Factura (Foto / PDF)</Boton>
        <Boton tam="lg" variante="borde" onClick={() => void empezar({ lineas: [], avisos: [] }, 'manual')}><Keyboard /> Ingresar a mano</Boton>
      </div>
      {borrador && (
        <Panel titulo="Compra a medio revisar" bajada={`${borrador.proveedor || 'Sin proveedor'} · ${borrador.lineas.filter((l) => l.revisada).length} de ${plural(borrador.lineas.length, 'producto contado', 'productos contados')} · todavía no entra a bodega`}>
          <div className="flex gap-2">
            <Boton variante="borde" className="flex-1" onClick={async () => { if (await confirmar({ titulo: '¿Descartar esta compra?', detalle: 'Se pierde lo que revisaste. El stock no cambia.', accion: 'Descartar', peligro: true })) poner(null) }}>Descartar</Boton>
            <Boton className="flex-1" onClick={() => setAbierto(true)}><PencilLine size={19} /> Continuar</Boton>
          </div>
        </Panel>
      )}
      <Panel titulo="Compras ingresadas">
        {reclamos.length > 0 && <Interruptor titulo="Solo por reclamar" detalle={plural(reclamos.length, 'compra espera nota de crédito', 'compras esperan nota de crédito')} activo={soloReclamos} onCambio={setSoloReclamos} />}
        {lista.length ? (
          <ul className="divide-y divide-linea">
            {lista.map((c) => (
              <li key={c.id}>
                <button type="button" onClick={() => setVer(c.id)} className="flex min-h-16 w-full items-center gap-3 py-3 text-left">
                  <span className="min-w-0 flex-1">
                    <strong className="block">{c.proveedor}</strong>
                    <span className="cifra block text-sm text-tinta2">{nombreDocumento(c.documento)}{c.numero && ` N° ${c.numero}`} · {diaMes(c.emitida)} · {plural(c.lineas.length, 'producto', 'productos')}</span>
                    <Etiqueta compra={c} />
                  </span>
                  <span className="cifra font-bold">{clp(totalCompra(c.lineas))}</span>
                </button>
              </li>
            ))}
          </ul>
        ) : <Vacio>Aún no hay compras ingresadas.</Vacio>}
      </Panel>
      {escanear && <Escaner onCerrar={() => setEscanear(false)} onListo={empezar} />}
      {compra && <Detalle compra={compra} onCerrar={() => setVer(null)} />}
    </Pagina>
  )
}

/** Si la factura dice KG o LT, eso manda sobre lo recordado. */
const envaseDirecto = (unidad: string, insumo: Parameters<typeof envaseDe>[1]) => (/^(kgs?|kilos?|grs?|lts?|l|litros?|ml|cc)\.?$/i.test(unidad) ? envaseDe('', insumo, unidad) : {})

const Etiqueta = ({ compra: c }: { compra: Compra }) => c.incompleta ? (
  <span className={`mt-1 inline-block rounded-lg px-2 py-1 text-sm font-bold ${c.reclamo ? 'bg-suave text-tinta2' : 'bg-peligro-suave text-peligro'}`}>{c.reclamo ? 'Recepción incompleta · nota de crédito recibida' : `[${RECLAMAR}]`}</span>
) : null

function Detalle({ compra: c, onCerrar }: { compra: Compra; onCerrar: () => void }) {
  const s = useStore()
  const faltas = faltasDe(c.lineas)
  return (
    <Modal
      titulo={c.proveedor} bajada={`${nombreDocumento(c.documento)}${c.numero && ` N° ${c.numero}`} · ${diaMes(c.emitida)}${c.rut ? ` · RUT ${c.rut}` : ''}`} onCerrar={onCerrar} ancho="max-w-2xl"
      pie={porReclamar(c) ? <Boton className="w-full" onClick={async () => { if (await confirmar({ titulo: '¿Llegó la nota de crédito?', detalle: 'La compra deja de aparecer por reclamar. El stock no cambia.', accion: 'Sí, llegó' })) s.resolverReclamo(c.id) }}>Nota de crédito recibida</Boton> : undefined}
    >
      <div className="space-y-4">
        {faltas.length > 0 && (
          <div className={`rounded-xl p-3 ${c.reclamo ? 'bg-suave' : 'bg-peligro-suave'}`}>
            <Etiqueta compra={c} />
            <ul className="mt-2 space-y-1">{faltas.map((f, i) => <li key={i} className="flex justify-between gap-3"><span>{f.descripcion}: faltaron <strong className="cifra">{num(f.cantidad)} {f.unidad}</strong></span><span className="cifra font-bold">{clp(f.monto)}</span></li>)}</ul>
            <p className="mt-2 flex justify-between border-t border-linea pt-2 font-bold"><span>Por reclamar{c.documento === 'factura' && ' (neto)'}</span><span className="cifra">{clp(faltas.reduce((a, f) => a + f.monto, 0))}</span></p>
          </div>
        )}
        <ul className="divide-y divide-linea">
          {c.lineas.map((l) => {
            const i = s.insumos.find((x) => x.id === l.insumoId)
            return (
              <li key={l.id} className="flex justify-between gap-3 py-2">
                <span className="min-w-0"><strong className="block break-words">{l.descripcion}</strong>
                  <span className="cifra block text-sm text-tinta2">Facturado {num(l.facturado)} · recibido {num(l.recibido)} {l.unidad} · {l.insumoId ? (i ? `entraron ${verCantidad(usableDe(l), i.unidad)} de ${i.nombre}${l.rendimiento < 100 ? ` (rinde ${num(l.rendimiento)}%)` : ''}` : 'insumo eliminado') : 'no va a bodega'}{l.vence && ` · vence ${diaMes(l.vence)}`}</span></span>
                <span className="cifra font-bold">{clp(Math.round(l.facturado * l.precio))}</span>
              </li>
            )
          })}
        </ul>
        <p className="flex justify-between border-t border-linea pt-3 text-lg font-bold"><span>Total{c.documento === 'factura' && ' neto'}</span><span className="cifra">{clp(totalCompra(c.lineas))}</span></p>
        <p className="text-sm text-tinta2">Contado y confirmado por {nombreUsuario(s, c.usuarioId)} · {fechaHora(c.fecha)}</p>
      </div>
    </Modal>
  )
}

const TACTIL = matchMedia('(pointer: coarse)').matches

function Escaner({ onCerrar, onListo }: { onCerrar: () => void; onListo: (l: Leido, origen: Compra['origen'], fotos?: string[]) => Promise<void> }) {
  const [paginas, setPaginas] = useState<{ f: File; url?: string }[]>([])
  const [leyendo, setLeyendo] = useState(false)
  const [error, setError] = useState('')
  const camara = useRef<HTMLInputElement>(null)
  const archivo = useRef<HTMLInputElement>(null)
  const vivo = useRef(true)
  useEffect(() => { vivo.current = true; return () => { vivo.current = false } }, [])
  const sumar = (l: FileList | null) => {
    setError('')
    setPaginas([...paginas, ...[...(l ?? [])].map((f) => ({ f, url: f.type.startsWith('image/') ? URL.createObjectURL(f) : undefined }))].slice(0, 6))
  }
  const urls = paginas.flatMap((p) => p.url ?? [])
  const cerrar = () => { urls.forEach((u) => URL.revokeObjectURL(u)); onCerrar() }
  const leer = async () => {
    setLeyendo(true)
    setError('')
    const r = await leerFactura(paginas.map((p) => p.f))
    if (!vivo.current) return
    setLeyendo(false)
    if ('error' in r) setError(r.error)
    else await onListo(r.leido, r.origen, urls)
  }
  return (
    <Modal
      titulo="Escanear Factura" onCerrar={cerrar}
      bajada={LOCAL ? 'Se lee en el PC del local, sin internet. Después revisas cada producto antes de ingresarlo.' : 'En este enlace se leen XML y PDF digitales. Las fotos se leen en la Comanda instalada en el PC del local.'}
      pie={paginas.length > 0 && (error
        ? <div className="flex gap-2"><Boton variante="borde" className="flex-1" onClick={() => void leer()}>Reintentar</Boton><Boton className="flex-1" onClick={() => void onListo({ lineas: [], avisos: [] }, urls.length ? 'foto' : 'pdf', urls)}>Seguir a mano</Boton></div>
        : <Boton tam="lg" className="w-full" disabled={leyendo} onClick={() => void leer()}>{leyendo ? 'Leyendo…' : `Leer ${plural(paginas.length, 'página', 'páginas')}`}</Boton>)}
    >
      <input ref={camara} type="file" accept="image/*" capture="environment" className="hidden" aria-label="Foto de la factura" onChange={(e) => { sumar(e.target.files); e.target.value = '' }} />
      <input ref={archivo} type="file" multiple accept="image/jpeg,image/png,image/webp,application/pdf,text/xml,application/xml,.xml,.pdf" className="hidden" aria-label="Archivo de la factura" onChange={(e) => { sumar(e.target.files); e.target.value = '' }} />
      <div className="space-y-4">
        {error && <p role="alert" className="rounded-xl bg-peligro-suave p-3 font-semibold text-peligro">{error}</p>}
        {paginas.length > 0 && (
          <ul className="flex flex-wrap gap-3">
            {paginas.map((p, i) => (
              <li key={i} className="relative w-28 rounded-xl border-2 border-linea p-1 text-center text-sm">
                {p.url ? <img src={p.url} alt={`Página ${i + 1}`} className="h-32 w-full rounded-lg object-cover" /> : <span className="grid h-32 place-items-center px-1 break-all">{p.f.name.slice(0, 40)}</span>}
                <BotonIcono titulo={`Quitar página ${i + 1}`} disabled={leyendo} className="absolute -top-3 -right-3 rounded-full bg-suave shadow" onClick={() => { if (p.url) URL.revokeObjectURL(p.url); setPaginas(paginas.filter((x) => x !== p)); setError('') }}><X size={18} /></BotonIcono>
              </li>
            ))}
          </ul>
        )}
        {!leyendo && (
          <div className="grid gap-2">
            {TACTIL && <Boton tam="lg" variante={paginas.length ? 'borde' : 'primario'} onClick={() => camara.current?.click()}>{paginas.length ? <Plus /> : <Camera />} {paginas.length ? 'Fotografiar otra página' : 'Tomar foto'}</Boton>}
            <Boton tam="lg" variante={TACTIL || paginas.length ? 'borde' : 'primario'} onClick={() => archivo.current?.click()}><FileUp /> {paginas.length ? 'Agregar otro archivo' : 'Subir foto, PDF o XML'}</Boton>
          </div>
        )}
        {!paginas.length && <p className="text-sm text-tinta2">{TACTIL ? 'Pon la factura sobre una superficie plana, con buena luz y que se vea entera. ' : 'Para tomarle una foto, abre Compras en tu celular. '}Si el proveedor te manda el XML o el PDF por correo, úsalo: se lee mejor que una foto.</p>}
      </div>
    </Modal>
  )
}
