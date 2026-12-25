/**
 * Al llegar una versión nueva hay que recargar la página, pero nunca mientras alguien la usa: se perdería el PIN, el
 * pedido o el cobro a medio escribir. Se hace si nadie ha tocado la pantalla desde que abrió, o en la lista de
 * personas tras unos segundos quieta.
 */
const QUIETA_MS = 3000
let ultimoToque = 0
let enLista = false
let esperando = false

for (const e of ['pointerdown', 'keydown']) window.addEventListener(e, () => { ultimoToque = Date.now() }, { capture: true, passive: true })

/** La pantalla de ingreso avisa cuando nadie ha entrado ni elegido su nombre. */
export const listaDePersonas = (v: boolean) => { enLista = v }

export function recargarCuandoSePueda(): void {
  if (esperando) return
  esperando = true
  const intentar = () => {
    if (ultimoToque && !(enLista && Date.now() - ultimoToque > QUIETA_MS)) return
    clearInterval(reloj)
    window.location.reload()
  }
  const reloj = setInterval(intentar, 1000)
  intentar()
}
