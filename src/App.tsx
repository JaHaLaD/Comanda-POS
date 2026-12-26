import { useEffect } from 'react'
import { usePreparar, Vigia } from './avisos/Vigia'
import { Acceso } from './features/acceso/Acceso'
import { Puerta } from './features/acceso/Puerta'
import { Cobro } from './features/cobro/Cobro'
import { ColaImpresion } from './features/produccion/ColaImpresion'
import { Pedido } from './features/pedido/Pedido'
import { AvisoPractica } from './layout/AvisoPractica'
import { Armazon } from './layout/Armazon'
import { MODULOS, moduloVisible } from './layout/modulos'
import { usePuerta } from './nube/local'
import { vigilar } from './nube/sincronizar'
import { useStore, useUsuario, usePuede } from './store'
import { eventoSinEspacio } from './store/almacen'
import { CapaAutorizacion } from './ui/autorizacion'
import { avisar, CapaAvisos } from './ui/avisos'
import { ir, useRuta } from './ui/hooks'
import { Vacio } from './ui/kit'

export function App() {
  useEffect(() => {
    const f = () => avisar('Almacenamiento lleno: descarga un respaldo en Configuración. Los últimos cambios no se guardaron.', 'error')
    window.addEventListener(eventoSinEspacio, f)
    return () => window.removeEventListener(eventoSinEspacio, f)
  }, [])
  useEffect(vigilar, [])
  const usuario = useUsuario()
  const adentro = usePuerta((p) => p.estado === 'listo')
  usePreparar(adentro && usuario?.activo ? usuario.id : undefined)
  return (
    <>
      <AvisoPractica />
      {!adentro ? <Puerta /> : usuario?.activo ? <Contenido key={usuario.id} /> : <Acceso />}
      {adentro && usuario?.activo && <Vigia key={`avisos ${usuario.id}`} usuario={usuario} />}
      {adentro && <ColaImpresion />}
      <CapaAutorizacion />
      <CapaAvisos />
    </>
  )
}

function Contenido() {
  const [ruta, id] = useRuta()
  const puede = usePuede()
  const config = useStore((s) => s.config)
  const cuenta = useStore((s) => s.cuentas.find((c) => c.id === id))
  useEffect(() => { void window.scrollTo(0, 0) }, [ruta])

  if ((ruta === 'cuenta' || ruta === 'cobro') && cuenta) {
    const permitido = cuenta.canal === 'mesa' ? 'mesas' : cuenta.canal === 'mostrador' ? 'venta_rapida' : 'pedidos'
    if (puede(permitido) || puede('cobrar'))
      return ruta === 'cuenta' || cuenta.app ? <Pedido cuenta={cuenta} /> : <Cobro cuenta={cuenta} />
  }

  const visibles = MODULOS.filter((m) => moduloVisible(m, puede, config))
  const actual = visibles.find((m) => m.id === ruta) ?? visibles[0]
  return (
    <Armazon modulos={visibles} actual={actual?.id} onIr={(m) => ir(m)}>
      {actual ? <actual.Vista /> : <div className="p-6"><Vacio>Este perfil no tiene módulos habilitados. Pide a un administrador que revise sus permisos.</Vacio></div>}
    </Armazon>
  )
}
