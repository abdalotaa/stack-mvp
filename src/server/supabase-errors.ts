const bookingMessages: Record<string, string> = {
  'La oferta se actualizó. Revisa el estimado antes de enviar.': 'La oferta se actualizó. Revisa el estimado antes de enviar.',
  'La solicitud ya fue enviada. Consulta su enlace privado.': 'La solicitud ya fue enviada. Consulta su enlace privado.',
  'Solicitud incompleta': 'Completa los datos y el horario antes de enviar la solicitud.',
  'Elige si quieres conservar o liberar el apartado.': 'Elige si quieres conservar o liberar el apartado.',
  'El equipo tiene otro compromiso. Conserva el apartado y revisa las otras operaciones.': 'El equipo tiene otro compromiso. Conserva el apartado y revisa las otras operaciones.',
  'Escribe un motivo de cierre de hasta 500 caracteres.': 'Escribe un motivo de cierre de hasta 500 caracteres.',
  'Esta compra ya está concretada. Revisa su resultado antes de cerrarla.': 'Esta compra ya está concretada. Revisa su resultado antes de cerrarla.',
  'Esta operación ya está cerrada. Crea una nueva solicitud para continuar.': 'Esta operación ya está cerrada. Crea una nueva solicitud para continuar.',
  'Selecciona una cita de cliente para cerrar.': 'Selecciona una cita de cliente para cerrar.',
  'El equipo no cumple las condiciones para solicitar una revisión': 'Revisa las condiciones declaradas de tu equipo; alguna no cumple los requisitos de recepción.',
  'Trade-In pendiente no encontrado': 'No encontramos un Trade-In con equipo seleccionado para aprobar.',
  'Cita de Trade-In no disponible': 'No puedes aceptar una cotización con cita cancelada o marcada como No asistió.',
  'Cotización ya aceptada para revisión': 'Esta cotización ya fue aceptada o agendada y no se puede cambiar el equipo solicitado.',
  'Resultado inválido': 'Selecciona un resultado válido para la cotización.',
  'Intervalo de agenda inválido': 'Indica un inicio y fin válidos dentro del mismo día.',
  'Indica el motivo del bloqueo': 'Escribe el motivo del bloqueo interno (hasta 200 caracteres).',
  'Elige un horario futuro': 'Elige un día y una hora futuros.',
  'Revisa nombre y WhatsApp': 'Revisa el nombre y WhatsApp del cliente.',
  'Acepta la recepción antes de agendar': 'Acepta la recepción de la cotización antes de agendar.',
  'Cotización con cita existente': 'Esta cotización ya tiene una cita. Edita o reprograma la existente.',
  'Cita no encontrada': 'No encontramos la cita o el bloqueo. Actualiza la agenda.',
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
  const followUpMigrationMissing = code === 'PGRST202' && /(?:atender_cita_admin_stack|cerrar_cotizacion_admin_stack|enviar_solicitud_cliente_stack)/.test(raw);
  const message = bookingMessages[raw] || (followUpMigrationMissing ? 'Falta aplicar la actualización de seguimiento administrativo en la base de datos.' : code === '23514'
    ? 'La base de datos rechazó uno de los valores enviados.'
    : 'No pudimos guardar o consultar la información.');
  const diagnostic = development && code ? ` Diagnóstico: ${code}${constraint ? ' / ' + constraint : ''}.` : '';
  return { message: message + diagnostic, code, constraint };
}
