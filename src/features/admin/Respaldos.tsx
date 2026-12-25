import { DatabaseBackup, Download, KeyRound } from 'lucide-react'
import { useCallback, useEffect, useState } from 'react'
import { fechaHora } from '../../lib/formato'
import { leerToken } from '../../store/almacen'
import { resultado } from '../../ui/avisos'
import { Boton, Modal, Panel } from '../../ui/kit'
import { pedirServidor } from './Servidor'

interface Estado { ultimo?: number; externo?: number; error?: string; externas: string[]; carpeta: string }
const cuando = (n?: number) => (n ? fechaHora(new Date(n).toISOString()) : 'todavía no')

/** Copias cifradas que hace el PC del local. */
export function Respaldos() {
  const [e, setE] = useState<Estado>()
  const [error, setError] = useState<string>()
  const [clave, setClave] = useState<string>()
  const [ocupado, setOcupado] = useState(false)
  const recibir = (r: Estado | string) => { if (typeof r === 'string') setError(r); else { setError(r.error); setE(r) } }
  const cargar = useCallback(async () => recibir(await pedirServidor<Estado>('respaldo_estado')), [])
  useEffect(() => { void cargar() }, [cargar])
  const ahora = async () => {
    setOcupado(true)
    const r = await pedirServidor<Estado>('respaldo_ahora')
    setOcupado(false)
    recibir(r)
    if (typeof r !== 'string' && !r.error) resultado(undefined, 'Respaldo guardado')
  }
  const verClave = async () => {
    const r = await pedirServidor<{ clave: string }>('respaldo_clave')
    if (typeof r === 'string') resultado(r)
    else setClave(r.clave)
  }
  const descargar = async () => {
    setOcupado(true)
    try {
      const r = await fetch('/api/respaldo_descargar', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ p_token: leerToken() ?? '' }) })
      if (!r.headers.get('content-type')?.includes('octet-stream')) resultado((await r.json()).error ?? 'No se pudo descargar.')
      else {
        const url = URL.createObjectURL(await r.blob())
        Object.assign(document.createElement('a'), { href: url, download: `comanda-${new Date().toISOString().slice(0, 10)}.respaldo` }).click()
        setTimeout(() => URL.revokeObjectURL(url), 10_000)
      }
    } catch { resultado('No se pudo descargar. Revisa que el PC del local esté encendido.') }
    setOcupado(false)
  }
  return (
    <Panel titulo="Respaldos" bajada="El PC del local guarda una copia cifrada cada día y conserva las últimas 30.">
      <p role="alert" className="mb-3 font-semibold text-peligro empty:hidden">{error}</p>
      <dl className="divide-y divide-linea">
        <div className="py-3"><dt className="font-bold">Copia en este PC</dt><dd className="text-tinta2">{e ? cuando(e.ultimo) : '…'}</dd></div>
        <div className="py-3">
          <dt className="font-bold">Copia en pendrive</dt>
          <dd className="text-tinta2">{e ? cuando(e.externo) : '…'}{e && (e.externas.length ? ' · conectado' : ' · no hay un pendrive preparado')}</dd>
          <dd className="mt-2 text-sm text-tinta2">Para prepararlo, crea en el pendrive una carpeta llamada <strong>ComandaRespaldos</strong> y déjalo conectado al PC. La copia se hace sola.</dd>
        </div>
      </dl>
      <div className="mt-3 grid gap-2 sm:grid-cols-2">
        <Boton className="sm:col-span-2" disabled={ocupado} onClick={() => void ahora()}><DatabaseBackup size={20} /> {ocupado ? 'Un momento…' : 'Respaldar ahora'}</Boton>
        <Boton variante="borde" onClick={() => void verClave()}><KeyRound size={20} /> Clave de recuperación</Boton>
        <Boton variante="borde" disabled={ocupado} onClick={() => void descargar()}><Download size={20} /> Descargar copia</Boton>
      </div>
      {clave && (
        <Modal titulo="Clave de recuperación" bajada="Anótala en papel y guárdala fuera del local." ancho="max-w-md" onCerrar={() => setClave(undefined)} pie={<Boton className="w-full" onClick={() => setClave(undefined)}>Ya la anoté</Boton>}>
          <strong className="cifra block rounded-2xl bg-suave px-3 py-4 text-center text-xl tracking-wider break-words">{clave}</strong>
          <p className="mt-3 text-tinta2">Sin ella nadie puede abrir los respaldos, tampoco nosotros. Si el PC se daña, la necesitarás para recuperar tus ventas en otro.</p>
        </Modal>
      )}
    </Panel>
  )
}
