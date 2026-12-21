const express = require("express");
const db = require("../db");
const { CATEGORIES } = require("../lib/categories");
const { findOrdenSellada } = require("./ordenes");
const { nextTicket } = require("../lib/tickets");
const { resolveView } = require("../lib/plant-views");
const { findTank, findMaterial } = require("../lib/tank-catalog");
const jwt = require("jsonwebtoken");
const { JWT_SECRET } = require("../middleware/auth");
const { normalizePin } = require("../middleware/pins");
const { TICKET_EDITOR_ROLES_DB } = require("../lib/roles");
const { createPinGuard } = require("../lib/pin-guard");

const nowUTC = () => new Date().toISOString().slice(0, 19).replace("T", " ");
const TURNOS = ["T1", "T2", "T3", "Mixto"];
const BAJA_NULL = "(`FECHA DE BAJA` IS NULL OR `FECHA DE BAJA` = '' OR `FECHA DE BAJA` = '0000-00-00')";
const REQUEST_TTL_S = 2 * 60 * 60;
const requestPinGuard = createPinGuard();
const ROLE_LABEL = { jefe_turno: "Jefe de turno", gerente: "Gerente de producción", analista: "Analista" };
/** Microbiología: los analistas entran con su PIN solo a consultar (no crean solicitudes). */
const MICRO_VIEW_ROLES_DB = ["analista"];
const MICRO_ACCESS_ROLES_DB = [...TICKET_EDITOR_ROLES_DB, ...MICRO_VIEW_ROLES_DB];
const STATUS_PASO = { pendiente: "pending", en_proceso: "in_progress", aprobado: "passed", fallido: "failed", omitido: "skipped" };
/**
 * Crear muestra (público), confirmar/restaurar desde la vista del operador y
 * listar confirmadas. Se monta en /api (OP) y /api/pt (PT).
 * GET /samples/dismissed debe montarse antes que el router de /samples.
 */
function createLifecycleRouter(T = CATEGORIES.op, { broadcast } = {}) {
  const router = express.Router();
  const ev = (name) => T.eventPrefix + name;
  const isMicro = T.kind === "micro";

  /**
   * Usuario (jefe de turno / gerente) del token de solicitud, o null si falta o venció.
   * Un acceso de solo vista (analista) devuelve { viewOnly: true }.
   */
  async function requestOwner(req) {
    const token = req.get("x-request-token");
    if (!token) return null;
    try {
      const p = jwt.verify(token, JWT_SECRET);
      if (p.purpose !== "sample-request" || p.cat !== T.id) return null;
      if (p.view) return { viewOnly: true };
      const [[owner]] = await db.execute(
        `SELECT id, nombre FROM usuarios WHERE id=? AND activo=1 AND rol IN (${TICKET_EDITOR_ROLES_DB.map(() => "?").join(",")})`,
        [p.by, ...TICKET_EDITOR_ROLES_DB]
      );
      return owner || null;
    } catch {
      return null;
    }
  }

  // Microbiología: el jefe de turno / gerente entra y crea solicitudes; el analista entra solo a consultar (PIN → token de 2 h)
  router.post("/new-sample/auth", async (req, res) => {
    if (!isMicro) return res.status(404).json({ error: "No disponible" });
    const ip = req.ip || "?";
    try {
      const blockedMs = requestPinGuard.blockedFor(ip);
      if (blockedMs) {
        return res.status(429).json({ error: `Demasiados intentos. Espera ${Math.ceil(blockedMs / 1000)} s.` });
      }
      const pin = normalizePin(req.body?.pin);
      if (!pin) return res.status(400).json({ error: "Ingresa el PIN" });
      // Si un PIN se repite entre roles, gana el que puede registrar solicitudes
      const marks = MICRO_ACCESS_ROLES_DB.map(() => "?").join(",");
      const [[owner]] = await db.execute(
        `SELECT id, nombre, rol FROM usuarios WHERE contrasena=? AND activo=1 AND rol IN (${marks})
         ORDER BY FIELD(rol, ${marks}) LIMIT 1`,
        [pin, ...MICRO_ACCESS_ROLES_DB, ...MICRO_ACCESS_ROLES_DB]
      );
      if (!owner) {
        requestPinGuard.registerFail(ip);
        return res.status(401).json({ error: "PIN incorrecto o sin permiso para entrar a Microbiología" });
      }
      requestPinGuard.reset(ip);
      const readOnly = MICRO_VIEW_ROLES_DB.includes(owner.rol);
      const payload = { purpose: "sample-request", cat: T.id, by: owner.id };
      if (readOnly) payload.view = true;
      const token = jwt.sign(payload, JWT_SECRET, { expiresIn: REQUEST_TTL_S });
      res.json({
        token,
        expires_at: new Date(Date.now() + REQUEST_TTL_S * 1000).toISOString(),
        editor: { name: owner.nombre, role: ROLE_LABEL[owner.rol] || owner.rol },
        read_only: readOnly,
      });
    } catch (e) {
      console.error(e);
      res.status(500).json({ error: "Error del servidor" });
    }
  });

  router.post("/new-sample", async (req, res) => {
    const { description, fases, comentarios } = req.body;
    let { grupo_turno, numero_empleado, nombre_empleado, apellido_empleado } = req.body;
    let { product_name, batch, planta: plantaRaw, codigo_reactor, nombre_reactor, codigo_material, nombre_material, codigo_orden } = req.body;
    let solicitante = null;

    try {
      if (isMicro) {
        // Sin planta, orden ni etapas: lo pide el jefe de turno con material del catálogo y lote
        solicitante = await requestOwner(req);
        if (!solicitante) return res.status(401).json({ error: "Tu acceso a Microbiología venció. Ingresa el PIN otra vez.", pin_required: true });
        if (solicitante.viewOnly) return res.status(403).json({ error: "Tu acceso a Microbiología es solo de consulta: no puedes registrar solicitudes.", read_only: true });
        grupo_turno = String(grupo_turno || "").trim();
        if (!TURNOS.includes(grupo_turno)) return res.status(400).json({ error: "Selecciona el turno" });
        numero_empleado = String(numero_empleado || "").trim();
        if (!/^\d{1,4}$/.test(numero_empleado)) return res.status(400).json({ error: "Número de empleado inválido" });
        const [[emp]] = await db.execute(
          `SELECT \`NOMBRE\` AS nombre, \`APELLIDO\` AS apellido FROM descripciones_1.master
           WHERE \`NUMERO DE EMPLEADO\` = ? AND ${BAJA_NULL} LIMIT 1`,
          [numero_empleado]
        );
        if (!emp) return res.status(400).json({ error: "Empleado no encontrado o dado de baja" });
        nombre_empleado = emp.nombre;
        apellido_empleado = emp.apellido;
        if (!/^\d{8}$/.test(String(codigo_material || "").trim())) {
          return res.status(400).json({ error: "El código de material debe tener 8 dígitos" });
        }
        const material = await findMaterial(db, codigo_material);
        if (!material) return res.status(400).json({ error: "Material no encontrado en el catálogo" });
        // El lote va en codigo_reactor / nombre_reactor (como el tanque en Tanques de Producto)
        const lote = String(req.body.lote || "").trim();
        if (!/^3\d{7}$/.test(lote)) return res.status(400).json({ error: "El lote debe tener 8 dígitos y empezar con 3" });
        codigo_orden = null;
        codigo_reactor = lote;
        nombre_reactor = lote;
        codigo_material = material.codigo;
        nombre_material = material.nombre;
        product_name = material.nombre;
        batch = material.codigo;
      }
      if (!product_name) return res.status(400).json({ error: "Nombre de producto requerido" });

      if (T.kind === "tank") {
        // Sin orden ni etapas; tanque y material salen del catálogo
        codigo_orden = null;
        const tank = await findTank(db, plantaRaw, codigo_reactor);
        if (!tank) return res.status(400).json({ error: "Tanque no encontrado en esa planta" });
        const material = await findMaterial(db, codigo_material);
        if (!material) return res.status(400).json({ error: "Material no encontrado en el catálogo" });
        plantaRaw = tank.planta;
        codigo_reactor = tank.tanque;
        nombre_reactor = tank.tanque;
        codigo_material = material.codigo;
        nombre_material = material.nombre;
        product_name = material.nombre;
        batch = material.codigo;
      }
      const planta = T.fixedPlant || (T.kind === "tank" ? plantaRaw : resolveView(plantaRaw, codigo_reactor));

      // Bloquear si la orden ya fue terminada
      if (codigo_orden) {
        const sellada = await findOrdenSellada(String(codigo_orden).trim(), T);
        if (sellada) {
          return res.status(409).json({
            error: `La orden ${codigo_orden} ya fue terminada y no se puede volver a registrar.`,
            sellada: true,
          });
        }
      }

      // Bloquear si ya existe una fase activa (no confirmada) para este numero de orden
      if (codigo_orden) {
        const [[activeRow]] = await db.execute(
          `SELECT m.id, m.estado, m.fase
           FROM \`${T.muestras}\` m
           JOIN \`${T.registro}\` rc ON rc.muestra_id = m.id
           WHERE rc.codigo_orden = ?
             AND m.estado NOT IN ('cancelada', 'completada', 'rechazada')
           LIMIT 1`,
          [codigo_orden]
        );
        if (activeRow) {
          return res.status(409).json({
            error: `La orden ${codigo_orden} tiene la etapa ${activeRow.fase || 1} activa. Debe completarse antes de registrar una nueva etapa.`,
          });
        }
      }

      // Una orden pertenece a la planta de su última etapa no cancelada (una cancelada por error no la retiene)
      if (codigo_orden && T.kind === "order") {
        const [[vigente]] = await db.execute(
          `SELECT m.fase, rc.planta
           FROM \`${T.muestras}\` m
           JOIN \`${T.registro}\` rc ON rc.muestra_id = m.id
           WHERE rc.codigo_orden = ? AND m.estado <> 'cancelada'
           ORDER BY m.fase DESC, m.id DESC
           LIMIT 1`,
          [codigo_orden]
        );
        const norm = (p) => String(p || "").trim().toUpperCase();
        if (vigente && norm(vigente.planta) !== norm(planta)) {
          return res.status(409).json({
            error: `La orden ${codigo_orden} ya está registrada en ${vigente.planta} (etapa ${vigente.fase || 1}). No se puede registrar en otra planta.`,
            otra_planta: true,
          });
        }
      }

      // Calcular número de fase si viene codigo_orden (independiente de reintentos)
      let fase = 1;
      if (codigo_orden) {
        const [[maxRow]] = await db.execute(
          `SELECT MAX(m.fase) as max_fase
           FROM \`${T.muestras}\` m
           JOIN \`${T.registro}\` rc ON rc.muestra_id = m.id
           WHERE rc.codigo_orden = ?`,
          [codigo_orden]
        );
        if (maxRow?.max_fase) fase = Number(maxRow.max_fase) + 1;
      }

      // Fase 2+ hereda el ticket de la primera fase de la orden; fase 1 toma el siguiente consecutivo
      let ticket = null;
      if (codigo_orden && fase > 1) {
        const [[firstRow]] = await db.execute(
          `SELECT COALESCE(NULLIF(m.ticket, 0), m.id) AS ticket
           FROM \`${T.muestras}\` m
           JOIN \`${T.registro}\` rc ON rc.muestra_id = m.id
           WHERE rc.codigo_orden = ?
           ORDER BY m.id ASC
           LIMIT 1`,
          [codigo_orden]
        );
        if (firstRow?.ticket) ticket = Number(firstRow.ticket);
      }
      if (!ticket) ticket = await nextTicket(T);

      const [result] = await db.execute(
        `INSERT INTO \`${T.muestras}\` (codigo, nombre_producto, lote, descripcion, asignado_a, creado_por, creado_en, fase, ticket) VALUES (?,?,?,?,?,?,?,?,?)`,
        [`${T.codePrefix}0`, product_name, batch || null, description || null, null, null, nowUTC(), fase, ticket]
      );
      const sampleId = result.insertId;
      const code = `${T.codePrefix}${sampleId}`;
      await db.execute(`UPDATE \`${T.muestras}\` SET codigo=? WHERE id=?`, [code, sampleId]);

      const [stepTypes] = await db.execute(
        "SELECT id, nombre FROM tipos_paso WHERE activo=1 ORDER BY orden"
      );
      if (stepTypes.length) {
        const values = stepTypes.map(st => [sampleId, st.id]);
        await db.query(`INSERT INTO \`${T.pasos}\` (muestra_id, tipo_paso_id) VALUES ?`, [values]);
        const ingreso = stepTypes.find(st => st.nombre === "Ingreso");
        if (ingreso) {
          await db.execute(
            `UPDATE \`${T.pasos}\` SET estado='aprobado', completado_en=? WHERE muestra_id=? AND tipo_paso_id=?`,
            [nowUTC(), sampleId, ingreso.id]
          );
        }
      }

      await db.execute(
        `INSERT INTO \`${T.historial}\` (muestra_id, accion, estado_nuevo, realizado_por, realizado_en) VALUES (?,?,?,?,?)`,
        [sampleId, "muestra_creada", "pendiente", solicitante?.id ?? null, nowUTC()]
      );

      const [[sample]] = await db.execute(`SELECT * FROM \`${T.muestras}\` WHERE id=?`, [sampleId]);

      const [stepsRaw] = await db.execute(`
        SELECT pm.id, pm.muestra_id, pm.estado, pm.notas,
               tp.nombre as step_name, tp.orden as order_index, tp.color
        FROM \`${T.pasos}\` pm
        JOIN tipos_paso tp ON pm.tipo_paso_id = tp.id
        WHERE pm.muestra_id = ?
        ORDER BY tp.orden
      `, [sampleId]);

      const steps = stepsRaw.map(r => ({
        id:          r.id,
        sample_id:   r.muestra_id,
        status:      STATUS_PASO[r.estado] || r.estado,
        step_name:   r.step_name,
        order_index: r.order_index,
        color:       r.color,
        notes:       r.notas || null,
      }));

      const fullSample = {
        id: sample.id, code: sample.codigo, product_name: sample.nombre_producto,
        batch: sample.lote, description: sample.descripcion, status: "pending",
        attempt: sample.intento, fase: sample.fase || 1, assigned_to: sample.asignado_a,
        created_by: sample.creado_por, created_at: sample.creado_en, updated_at: sample.actualizado_en,
        ticket,
        codigo_orden: codigo_orden || null, grupo_turno: grupo_turno || null,
        numero_empleado: numero_empleado || null, nombre_empleado: nombre_empleado || null,
        apellido_empleado: apellido_empleado || null, planta: planta || null,
        codigo_reactor: codigo_reactor || null, nombre_reactor: nombre_reactor || null,
        codigo_material: codigo_material || null, nombre_material: nombre_material || null,
        fases: fases || null, comentarios: comentarios || null, steps,
        solicitado_por: solicitante?.nombre || null,
      };

      if (grupo_turno && numero_empleado) {
        await db.execute(
          `INSERT INTO \`${T.registro}\`
            (muestra_id, grupo_turno, codigo_orden, numero_empleado, nombre_empleado, apellido_empleado,
             planta, codigo_reactor, nombre_reactor, codigo_material, nombre_material, fases, comentarios, noti)
           VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,1)`,
          [
            sampleId, grupo_turno, codigo_orden || null, numero_empleado,
            nombre_empleado || null, apellido_empleado || null, planta || null,
            codigo_reactor || null, nombre_reactor || null, codigo_material || null,
            nombre_material || null, fases || null, comentarios || null,
          ]
        );
      }

      const payload = { id: fullSample.id, code: fullSample.code, product_name: fullSample.product_name, created_at: fullSample.created_at };
      if (broadcast) broadcast(ev("new-sample"), payload);
      req.app.get("io")?.emit(ev("new-sample"), payload);

      res.status(201).json(fullSample);
    } catch (e) {
      console.error(e);
      res.status(500).json({ error: "Error al crear muestra" });
    }
  });

  // Confirmar/descartar muestra desde la vista pública del operador (NO sella la orden)
  router.post("/samples/:id/dismiss", async (req, res) => {
    const { id } = req.params;
    try {
      await db.execute(
        `UPDATE \`${T.muestras}\` SET confirmado_operador=1, confirmado_en=? WHERE id=?`,
        [nowUTC(), id]
      );
      const [[ccr]] = await db.execute(
        `SELECT codigo_orden FROM \`${T.registro}\` WHERE muestra_id = ? LIMIT 1`,
        [id]
      );
      req.app.get("io")?.emit(ev("sample-dismissed"), { id: Number(id), codigo_orden: ccr?.codigo_orden || null });
      res.json({ ok: true, codigo_orden: ccr?.codigo_orden || null, sellada: false });
    } catch (e) {
      console.error("Error en dismiss:", e.message);
      res.status(500).json({ error: "Error al confirmar muestra" });
    }
  });

  // Restaurar muestra: deshacer la confirmación del operador (y el Terminar de su orden)
  router.post("/samples/:id/restore", async (req, res) => {
    const { id } = req.params;
    try {
      await db.execute(
        `UPDATE \`${T.muestras}\` SET confirmado_operador=0, confirmado_en=NULL WHERE id=?`,
        [id]
      );
      const [[ccr]] = await db.execute(
        `SELECT codigo_orden FROM \`${T.registro}\` WHERE muestra_id = ? LIMIT 1`,
        [id]
      );
      const codigo = String(ccr?.codigo_orden || "").trim();
      let reabierta = false;
      if (codigo) {
        const [[latest]] = await db.execute(
          `SELECT m.id FROM \`${T.muestras}\` m
           JOIN \`${T.registro}\` rc ON rc.muestra_id = m.id
           WHERE rc.codigo_orden = ?
           ORDER BY m.fase DESC, m.id DESC
           LIMIT 1`,
          [codigo]
        );
        if (latest && Number(latest.id) === Number(id)) {
          const [del] = await db.execute(`DELETE FROM \`${T.selladas}\` WHERE codigo_orden = ?`, [codigo]);
          reabierta = del.affectedRows > 0;
        }
      }
      req.app.get("io")?.emit(ev("sample-restored"), { id: Number(id), codigo_orden: codigo || null });
      res.json({ ok: true, codigo_orden: codigo || null, reabierta });
    } catch (e) {
      console.error("Error en restore:", e.message);
      res.status(500).json({ error: "Error al restaurar muestra" });
    }
  });

  // Obtener lista de IDs ya confirmados por el operador
  router.get("/samples/dismissed", async (req, res) => {
    try {
      const [rows] = await db.execute(`SELECT id FROM \`${T.muestras}\` WHERE confirmado_operador=1`);
      res.json(rows.map(r => r.id));
    } catch (e) {
      res.status(500).json({ error: "Error al obtener confirmados" });
    }
  });

  // Huella de los datos: cambia si se vacían/reinician las tablas (los IDs se reutilizan)
  // para que cada navegador descarte los IDs confirmados/fijados que tenga guardados.
  router.get("/samples/data-epoch", async (req, res) => {
    try {
      const [[first]] = await db.execute(
        `SELECT id, creado_en FROM \`${T.muestras}\` ORDER BY id ASC LIMIT 1`
      );
      const epoch = first ? `${first.id}-${new Date(first.creado_en).getTime()}` : "empty";
      res.set("Cache-Control", "no-store").json({ epoch });
    } catch (e) {
      res.status(500).json({ error: "Error al obtener la huella de datos" });
    }
  });

  return router;
}

module.exports = { createLifecycleRouter };
