/**
 * Categorías de muestras. Cada una usa sus propias tablas; los nombres salen
 * solo de este mapa fijo (nunca de datos del usuario) porque se interpolan en SQL.
 */
const CATEGORIES = {
  op: {
    id: "op",
    label: "Orden de Producción",
    muestras: "muestras",
    pasos: "pasos_muestra",
    historial: "historial_muestras",
    registro: "Registo_ccr",
    chat: "chat_messages",
    selladas: "ordenes_selladas",
    kind: "order",
    codePrefix: "OP-",
    eventPrefix: "",
    roomPrefix: "",
    enabled: true,
  },
  // Tanques de producto (antes "Producto Terminado"; las tablas pt_* y la ruta /api/pt se conservan).
  // Sin código de orden ni etapas: planta (mfg.plantas) + tanque (mfg.tanques), guardado en codigo_reactor.
  pt: {
    id: "pt",
    label: "Tanques de Producto",
    kind: "tank",
    muestras: "pt_muestras",
    pasos: "pt_pasos_muestra",
    historial: "pt_historial_muestras",
    registro: "pt_registro_ccr",
    chat: "pt_chat_messages",
    selladas: "pt_ordenes_selladas",
    codePrefix: "TQ-",
    eventPrefix: "pt:",
    roomPrefix: "pt:",
    // PT_ENABLED=0 en el .env la apaga
    enabled: process.env.PT_ENABLED !== "0",
  },
  // Microbiología: sin planta, orden ni etapas. La solicita el jefe de turno con su PIN;
  // material del catálogo y lote (3XXXXXXX, en registro.lote). planta = fixedPlant en todas.
  micro: {
    id: "micro",
    label: "Microbiología",
    kind: "micro",
    muestras: "micro_muestras",
    pasos: "micro_pasos_muestra",
    historial: "micro_historial_muestras",
    registro: "micro_registro_ccr",
    chat: "micro_chat_messages",
    selladas: "micro_ordenes_selladas",
    codePrefix: "MB-",
    eventPrefix: "micro:",
    roomPrefix: "micro:",
    fixedPlant: "MICROBIOLOGIA",
    // MICRO_ENABLED=0 en el .env la apaga
    enabled: process.env.MICRO_ENABLED !== "0",
  },
};

function getCategory(id) {
  return CATEGORIES[id] || CATEGORIES.op;
}

module.exports = { CATEGORIES, getCategory };
