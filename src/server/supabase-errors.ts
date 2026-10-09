const bookingMessages: Record<string, string> = {
  'Horario ocupado': 'Este horario acaba de ocuparse. Elige otro.',
  'Equipo no disponible': 'Este equipo ya no está disponible para reservar.',
  'Cotización no disponible o vencida': 'La cotización ya no está disponible. Vuelve a cotizar.',
  'Aviso de privacidad pendiente o consentimiento inválido': 'El aviso de privacidad no está habilitado para esta reserva.',
  'Fecha, lugar o duración inválidos': 'Revisa la fecha, el punto de entrega y el horario de la cita.',
  'Completa equipo y contacto': 'Completa el equipo, tu nombre y WhatsApp.',
};

// Never forward raw PostgreSQL details, row values, hints or query context.
export function describeSupabaseError(value: unknown, development = process.env.NODE_ENV === 'development') {
  const data = value && typeof value === 'object' ? value as Record<string, unknown> : {};
  const raw = typeof data.message === 'string' ? data.message : '';
  const code = typeof data.code === 'string' && /^[A-Z0-9]{5,12}$/.test(data.code) ? data.code : undefined;
  const constraint = raw.match(/constraint "((?:citas|inventario|cotizaciones_leads|precios_referencia)_[A-Za-z0-9_]{1,120})"/)?.[1];
  const message = bookingMessages[raw] || (code === '23514'
    ? 'La base de datos rechazó uno de los valores enviados.'
    : 'No pudimos guardar o consultar la información.');
  const diagnostic = development && code ? ` Diagnóstico: ${code}${constraint ? ' / ' + constraint : ''}.` : '';
  return { message: message + diagnostic, code, constraint };
}
