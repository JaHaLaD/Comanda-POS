/** La app compilada para Comanda Servidor habla solo con el PC del local. La otra, con Supabase. */
export const LOCAL = import.meta.env.MODE === 'servidor'
/** En la red del local no importa si hay internet: solo el servidor sabe si se le puede hablar. */
export const conRed = () => LOCAL || navigator.onLine
export const SIN_SERVIDOR = LOCAL ? 'No se encuentra el servidor del local. Revisa que el PC esté encendido y que uses el wifi del local.' : 'Se necesita internet para esto. Revisa la conexión e intenta de nuevo.'
