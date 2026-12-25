/** Compilada para Comanda Servidor, la app comparte datos por la red del local. La otra trabaja en un solo equipo. */
export const LOCAL = import.meta.env.MODE === 'servidor'
export const SIN_SERVIDOR = 'No se encuentra el servidor del local. Revisa que el PC esté encendido y que uses el wifi del local.'
