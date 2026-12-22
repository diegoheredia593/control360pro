/** W1: los textos de la carta (restaurante): etiquetas de los platos y formas de pedir. */
import type { DisponibilidadPlato, FormaDePedir } from '@plataforma/sdk';

export const ETIQUETAS: Record<string, string> = {
  vegetariano: 'Vegetariano',
  vegano: 'Vegano',
  sin_gluten: 'Sin gluten',
  sin_lactosa: 'Sin lactosa',
  picante: 'Picante',
};

export const DISPONIBILIDAD: Record<DisponibilidadPlato, string> = {
  disponible: 'Disponible',
  agotado: 'Agotado por hoy',
  cerrado: 'Fuera de horario',
};

export const FORMAS: Record<FormaDePedir, string> = {
  para_llevar: 'Para llevar',
  a_domicilio: 'A domicilio',
  mesa: 'En la mesa',
};

/** El id de un plato o de una opción (lo decide la plataforma). */
export const ID = /^[\w-]{1,64}$/;

/** Los avisos de la carta: un código, nunca un texto que venga en la dirección. */
export const AVISOS: Record<string, string> = {
  agregar: 'No pudimos agregar el plato. Revisa las opciones e inténtalo de nuevo.',
  cambio: 'No pudimos hacer ese cambio. Revisa tu pedido.',
  vista: 'Vista previa: esto se activa al conectar el sitio.',
};
