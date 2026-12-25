import '@fontsource-variable/archivo/standard.css'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { registerSW } from 'virtual:pwa-register'
import { App } from './App'
import type { Usuario } from './domain/types'
import './index.css'
import { recargarCuandoSePueda } from './lib/version'
import { LOCAL } from './nube/modo'
import { useStore } from './store'
import { quitarVinculoViejo, vinculado } from './store/almacen'

if (!LOCAL && vinculado()) {
  const previo = JSON.parse(quitarVinculoViejo() ?? '{}') as { usuarios?: Usuario[] }
  useStore.getState().sincApagar()
  useStore.getState().volverAEquipoSolo(previo.usuarios ?? [])
}

registerSW({ immediate: true, onNeedReload: recargarCuandoSePueda })
createRoot(document.getElementById('root')!).render(<StrictMode><App /></StrictMode>)
