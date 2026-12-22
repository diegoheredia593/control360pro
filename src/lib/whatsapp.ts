/**
 * El enlace de WhatsApp desde el dato que el cliente edita (Contacto → WhatsApp). Un número de ejemplo (dice «ejemplo»)
 * o incompleto no se vuelve enlace: los botones llevan entonces a Contacto.
 */
export function enlaceWhatsapp(valor: string, mensaje = 'Hola, quiero cotizar un evento.'): string | null {
  if (!valor.trim() || /ejemplo/i.test(valor)) return null;
  const numero = valor.replace(/\D/g, '');
  return numero.length >= 10 ? `https://wa.me/${numero}?text=${encodeURIComponent(mensaje)}` : null;
}
