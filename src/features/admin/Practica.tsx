import { Eraser, FlaskConical } from 'lucide-react'
import { useState } from 'react'
import { plural } from '../../lib/formato'
import { llamar, SIN_RED } from '../../nube/cliente'
import { revisarPuerta, usePuerta } from '../../nube/local'
import { SIN_SERVIDOR } from '../../nube/modo'
import { useStore } from '../../store'
import { leerToken } from '../../store/almacen'
import { avisar, confirmar, resultado } from '../../ui/avisos'
import { Boton, Modal, Panel } from '../../ui/kit'
import { PinPad } from '../../ui/PinPad'
import { pedirServidor } from './Servidor'

export function PracticaYPuesta() {
  const practica = usePuerta((p) => p.practica)
  const cuentas = useStore((s) => s.cuentas)
  const cola = useStore((s) => s.sinc.cola.length)
  const [ocupado, setOcupado] = useState(false)
  const [borrar, setBorrar] = useState(false)
  const abiertas = cuentas.filter((c) => c.estado === 'abierta' || c.estado === 'pidiendo_cuenta').length

  const cambiar = async (encender: boolean) => {
    if (encender && cola) return resultado('Espera a que se envíen los cambios pendientes.')
    if (!(await confirmar(encender
      ? { titulo: '¿Encender el modo práctica?', detalle: 'Todos los equipos pasan a una copia y cada persona entra de nuevo con su PIN. No lo uses mientras atiendes clientes: nada de lo que hagas quedará en el local.', accion: 'Encender práctica' }
      : { titulo: '¿Terminar la práctica?', detalle: 'Se borra todo lo hecho en la práctica, en todos los equipos. El local vuelve tal como estaba.', accion: 'Terminar práctica', peligro: true }))) return
    setOcupado(true)
    const r = await pedirServidor(encender ? 'practica_iniciar' : 'practica_terminar')
    setOcupado(false)
    if (typeof r === 'string') return resultado(r)
    avisar(encender ? 'Modo práctica encendido' : 'Práctica terminada: estás de vuelta en el local')
    await revisarPuerta()
  }
  const vaciar = async (pin: string): Promise<string | undefined> => {
    const r = await llamar<{ copia: string }>('empezar_de_cero', { p_token: leerToken() ?? '', p_pin: pin })
    if (r === SIN_RED) return SIN_SERVIDOR
    if ('error' in r) return r.error
    setBorrar(false)
    avisar('Listo: el local parte sin ventas')
    await revisarPuerta()
  }
  return (
    <div className="space-y-4">
      <Panel titulo="Modo práctica" bajada="Una copia de tu local para probar, enseñar y equivocarse sin consecuencias.">
        <ul className="mb-4 list-disc space-y-1 pl-5 text-tinta2">
          <li>Usa tu misma carta, mesas, personas y PIN, sin ventas ni caja.</li>
          <li>Puedes vender, cobrar, anular y cambiar cualquier configuración.</li>
          <li>Una franja lo avisa en todas las pantallas, y también cada papel impreso.</li>
          <li>Al terminar se borra. Si se te olvida, termina sola a las 24 horas.</li>
        </ul>
        <Boton variante={practica ? 'peligro' : undefined} className="w-full" disabled={ocupado} onClick={() => void cambiar(!practica)}>
          <FlaskConical size={20} /> {ocupado ? 'Un momento…' : practica ? 'Terminar práctica' : 'Encender modo práctica'}
        </Boton>
      </Panel>
      {!practica && (
        <Panel titulo="Empezar de cero" bajada="Para el día en que abras de verdad: borra lo que vendiste probando.">
          <dl className="mb-4 space-y-2">
            <div><dt className="font-bold">Se borra</dt><dd className="text-tinta2">Cuentas, comandas, cajas, reservas, turnos, autorizaciones y movimientos de stock. La numeración vuelve a 1.</dd></div>
            <div><dt className="font-bold">Se conserva</dt><dd className="text-tinta2">Carta, mesas, personas, PIN, equipos y configuración. El stock queda en la cantidad que muestra hoy: revísalo en Inventario.</dd></div>
          </dl>
          <Boton variante="peligro" className="w-full" onClick={() => (cola ? resultado('Espera a que se envíen los cambios pendientes.') : setBorrar(true))}><Eraser size={20} /> Borrar ventas y empezar de cero</Boton>
        </Panel>
      )}
      {borrar && (
        <Modal titulo="¿Borrar todas las ventas?" ancho="max-w-md" onCerrar={() => setBorrar(false)}>
          <p>{abiertas ? <strong>Hay {plural(abiertas, 'cuenta abierta', 'cuentas abiertas')} que también se {abiertas === 1 ? 'borra' : 'borran'}. </strong> : null}Antes se guarda una copia junto a los respaldos. Todos los equipos tendrán que entrar de nuevo.</p>
          <p className="mt-3 text-center font-semibold">Escribe tu PIN para confirmar</p>
          <PinPad onCompleto={vaciar} />
        </Modal>
      )}
    </div>
  )
}
