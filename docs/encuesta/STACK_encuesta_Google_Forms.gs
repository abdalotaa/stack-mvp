/**
 * STACK · Encuesta de prueba con usuarios (30 personas)
 *
 * Cómo usarlo (2 minutos):
 *  1. Entra a https://script.google.com con tu cuenta de Google y crea un "Proyecto nuevo".
 *  2. Borra lo que aparece y pega TODO este archivo.
 *  3. Cambia SITE_URL por el enlace del sitio que van a probar.
 *  4. Elige la función "crearEncuesta" arriba y presiona "Ejecutar". Acepta los permisos.
 *  5. En "Registro de ejecución" aparecen 3 enlaces: el formulario para compartir,
 *     el modo edición y la hoja de cálculo donde caen las respuestas.
 */
const SITE_URL = 'https://TU-SITIO-STACK.vercel.app';

function crearEncuesta() {
  const form = FormApp.create('STACK · ¿Qué te pareció?');
  form
    .setDescription(
      'Gracias por ayudarnos a probar STACK, un sitio para vender, comprar e intercambiar tecnología.\n\n' +
      'Antes de responder, entra a ' + SITE_URL + ' y haz estas tres cosas:\n' +
      '  1. Cotiza la venta de tu celular o de algún equipo que conozcas (no tienes que enviar la solicitud).\n' +
      '  2. Busca en el catálogo un equipo que te gustaría comprar y abre su ficha.\n' +
      '  3. Revisa cómo funciona el Trade-In (cambiar tu equipo por uno de STACK).\n\n' +
      'Toma unos 4 minutos. No hay respuestas buenas ni malas: si algo no se entendió, es culpa del sitio, no tuya.'
    )
    .setProgressBar(true)
    .setCollectEmail(false)
    .setAllowResponseEdits(false)
    .setConfirmationMessage('¡Gracias! Tus respuestas nos ayudan a que STACK sea más fácil de usar.');

  // ── Sección 1 · Sobre ti ───────────────────────────────────────────
  section(form, 'Sobre ti', 'Solo para entender quién respondió.');
  choice(form, '¿Cuál es tu rango de edad?', ['Menos de 18', '18 a 24', '25 a 34', '35 a 44', '45 o más']);
  choice(form, '¿Has vendido o comprado tecnología usada antes?',
    ['Sí, he vendido', 'Sí, he comprado', 'Ambas', 'Nunca']);
  choice(form, '¿Desde qué dispositivo hiciste la prueba?', ['Celular', 'Computadora', 'Tablet']);

  // ── Sección 2 · Primera impresión ─────────────────────────────────
  section(form, 'Primera impresión', 'Piensa en lo primero que viste al abrir el sitio.');
  choice(form, 'Al entrar, ¿entendiste qué hace STACK?',
    ['Sí, de inmediato', 'Sí, después de leer un poco', 'Más o menos', 'No lo entendí']);
  scale(form, '¿Qué tanta confianza te dio el sitio para vender o comprar un equipo?', 1, 5, 'Nada de confianza', 'Mucha confianza');
  checkbox(form, '¿Cómo describirías el diseño? (puedes elegir varias)',
    ['Premium', 'Moderno', 'Limpio', 'Normal / genérico', 'Saturado', 'Confuso', 'Anticuado']);

  // ── Sección 3 · Vender tu equipo ──────────────────────────────────
  section(form, 'Vender tu equipo', 'Sobre la cotización de tu equipo.');
  choice(form, '¿Pudiste encontrar tu modelo en el buscador?',
    ['Sí, a la primera', 'Sí, pero tuve que escribirlo de otra forma', 'No apareció y usé "Descríbelo"', 'No lo encontré y me rendí']);
  scale(form, '¿Qué tan fácil fue elegir el almacenamiento con la barra de bolitas?', 1, 5, 'Muy difícil', 'Muy fácil');
  choice(form, '¿Entendiste las opciones de estado (A Excelente, B Buena, C Con desgaste)?',
    ['Sí, quedaron claras', 'Más o menos, dudé entre dos', 'No, no supe cuál elegir']);
  choice(form, 'El estimado que te dio el sitio te pareció…',
    ['Justo', 'Más bajo de lo que esperaba', 'Más alto de lo que esperaba', 'No entendí de dónde salió', 'No llegué a ver el estimado']);
  scale(form, '¿Qué tan fácil fue elegir día y hora para la visita?', 1, 5, 'Muy difícil', 'Muy fácil');

  // ── Sección 4 · Comprar ───────────────────────────────────────────
  section(form, 'Comprar un equipo', 'Sobre el catálogo y la ficha de cada equipo.');
  choice(form, '¿Encontraste algún equipo que te interesara?',
    ['Sí, rápido', 'Sí, pero me costó trabajo', 'No había lo que buscaba', 'No entré al catálogo']);
  checkbox(form, '¿Qué información te faltó para decidirte a comprar? (puedes elegir varias)',
    ['Fotos reales del equipo', 'Salud de la batería', 'Garantía', 'Qué incluye (cargador, caja…)', 'Formas de pago', 'Envío o entrega', 'Ubicación de la tienda', 'Nada, estaba completo']);

  // ── Sección 5 · En general ────────────────────────────────────────
  section(form, 'En general', 'Ya casi terminamos.');
  checkbox(form, '¿En qué parte te perdiste o dudaste? (puedes elegir varias)',
    ['Página de inicio', 'Buscar mi modelo', 'Elegir almacenamiento', 'Elegir el estado', 'Entender el estimado', 'Elegir día y hora', 'Dejar mis datos', 'Catálogo', 'Ficha del equipo', 'Trade-In', 'En ninguna']);
  scale(form, 'En general, ¿qué tan fácil fue usar STACK?', 1, 5, 'Muy difícil', 'Muy fácil');
  scale(form, '¿Qué tan probable es que recomiendes STACK a un amigo?', 0, 10, 'Nada probable', 'Muy probable');
  choice(form, '¿Usarías STACK para vender o cambiar tu equipo?', ['Sí', 'Tal vez', 'No']);
  form.addParagraphTextItem().setTitle('Si pudieras cambiar UNA cosa del sitio, ¿cuál sería?').setRequired(true);
  form.addParagraphTextItem().setTitle('¿Algo más que quieras contarnos? (opcional)').setRequired(false);

  const sheet = SpreadsheetApp.create('STACK · Respuestas de la encuesta');
  form.setDestination(FormApp.DestinationType.SPREADSHEET, sheet.getId());

  Logger.log('Formulario para compartir: ' + form.getPublishedUrl());
  Logger.log('Editar formulario: ' + form.getEditUrl());
  Logger.log('Hoja de respuestas: ' + sheet.getUrl());
}

function section(form, title, help) {
  form.addPageBreakItem().setTitle(title).setHelpText(help);
}
function choice(form, title, options) {
  const item = form.addMultipleChoiceItem().setTitle(title).setRequired(true);
  item.setChoices(options.map(o => item.createChoice(o)));
  return item;
}
function checkbox(form, title, options) {
  const item = form.addCheckboxItem().setTitle(title).setRequired(true);
  item.setChoices(options.map(o => item.createChoice(o)));
  return item;
}
function scale(form, title, low, high, lowLabel, highLabel) {
  return form.addScaleItem().setTitle(title).setBounds(low, high).setLabels(lowLabel, highLabel).setRequired(true);
}
