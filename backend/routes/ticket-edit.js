const express = require("express");
const jwt = require("jsonwebtoken");
const db = require("../db");
const { JWT_SECRET } = require("../middleware/auth");
const { normalizePin } = require("../middleware/pins");
const { CATEGORIES } = require("../lib/categories");
const { resolveView } = require("../lib/plant-views");
const { findTank, findMaterial } = require("../lib/tank-catalog");
const { TICKET_EDITOR_ROLES_DB } = require("../lib/roles");
const { createPinGuard } = require("../lib/pin-guard");

const nowUTC = () => new Date().toISOString().slice(0, 19).replace("T", " ");

const EDIT_TTL_S = 10 * 60;
const pinGuard = createPinGuard();

const TURNOS = ["T1", "T2", "T3", "Mixto"];
// Plantas que reciben órdenes que no empiezan con 3 (en el formulario se habilita con una casilla)
const PLANTAS_ORDEN_LIBRE = ["ENVASADOS"];
const ROLE_LABEL = { jefe_turno: "Jefe de turno", gerente: "Gerente de producción" };
const BAJA_NULL = "(`FECHA DE BAJA` IS NULL OR `FECHA DE BAJA` = '' OR `FECHA DE BAJA` = '0000-00-00')";

const normName = (s = "") => String(s).normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();
const isIngreso = (name) => ["ingreso", "toma de muestra"].includes(normName(name));
const clean = (v) => (v == null ? "" : String(v).trim());
// Las notas del historial van una línea por cambio ("Campo: antes → ahora"): los saltos de línea de un texto se vuelven " / "
const oneLine = (s) => clean(s).replace(/\s*\n+\s*/g, " / ");
// Datos de la orden (se comparten entre sus etapas); el resto es de cada etapa
const ORDER_COLS = ["codigo_orden", "planta", "codigo_reactor", "nombre_reactor", "codigo_material", "nombre_material"];

class EditError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

/**
 * Corrección / eliminación de tickets (error de dedo del operador) por jefe de turno / gerente.
 * Público con PIN:
 *   POST /:id/edit-auth → token 10 min; PUT /:id/edit guarda.
 *     Editar se permite en cualquier etapa y estado (también completados, cancelados y órdenes terminadas).
 *     Orden, planta, reactor y material son de la orden: se cambian en todas sus etapas (y en la orden sellada).
 *     Turno, empleado y comentarios son de la etapa editada.
 *   POST /:id/delete    → PIN; solo en la etapa 1 y mientras todos los pasos (salvo Ingreso) sigan pendientes.
 * Cada edición queda en el historial (ticket_editado, una línea "Campo: antes → ahora" por cambio).
 * Se monta en {base}/samples/public.
 */
function createTicketEditRouter(T = CATEGORIES.op, { broadcast } = {}) {
  const router = express.Router();
  const ev = (name) => T.eventPrefix + name;
  const isTank = T.kind === "tank";
  const isMicro = T.kind === "micro";

  /** Muestra + registro (cualquier etapa y estado); lanza EditError si no existe. `conn` con FOR UPDATE dentro de la transacción. */
  async function loadTicket(conn, sampleId, { lock = false } = {}) {
    const forUpdate = lock ? " FOR UPDATE" : "";
    const [[sample]] = await conn.execute(
      `SELECT id, estado, fase, ticket, nombre_producto, lote FROM \`${T.muestras}\` WHERE id=?${forUpdate}`,
      [sampleId]
    );
    if (!sample) throw new EditError(404, "Ticket no encontrado");
    const [[reg]] = await conn.execute(`SELECT * FROM \`${T.registro}\` WHERE muestra_id=?${forUpdate}`, [sampleId]);
    if (!reg) throw new EditError(400, "Este ticket no tiene datos de registro para corregir");
    return { sample, reg };
  }

  /** Eliminar: solo etapa 1, sin avanzar (salvo Ingreso) y con la orden sin terminar; lanza EditError si no. */
  async function loadDeletable(conn, sampleId, { lock = false } = {}) {
    const forUpdate = lock ? " FOR UPDATE" : "";
    const [[sample]] = await conn.execute(
      `SELECT id, estado, fase, ticket, nombre_producto, lote FROM \`${T.muestras}\` WHERE id=?${forUpdate}`,
      [sampleId]
    );
    if (!sample) throw new EditError(404, "Ticket no encontrado");
    if (["cancelada", "completada", "rechazada"].includes(sample.estado)) {
      throw new EditError(409, "Este ticket ya no se puede eliminar");
    }
    if ((Number(sample.fase) || 1) > 1) {
      throw new EditError(409, "Solo se pueden eliminar tickets en la etapa 1");
    }
    const [steps] = await conn.execute(
      `SELECT pm.estado, tp.nombre FROM \`${T.pasos}\` pm JOIN tipos_paso tp ON tp.id = pm.tipo_paso_id
       WHERE pm.muestra_id=?${forUpdate}`,
      [sampleId]
    );
    if (steps.some((s) => !isIngreso(s.nombre) && s.estado !== "pendiente")) {
      throw new EditError(409, "El ticket ya avanzó (Entrega, Análisis o Resultado) y no se puede eliminar");
    }
    const [[reg]] = await conn.execute(`SELECT * FROM \`${T.registro}\` WHERE muestra_id=?${forUpdate}`, [sampleId]);
    if (!reg) throw new EditError(400, "Este ticket no tiene datos de registro para corregir");
    if (reg.codigo_orden) {
      const [[sellada]] = await conn.execute(
        `SELECT 1 AS x FROM \`${T.selladas}\` WHERE codigo_orden=? LIMIT 1`,
        [reg.codigo_orden]
      );
      if (sellada) throw new EditError(409, "La orden ya fue terminada");
    }
    return { sample, reg };
  }

  function readEditToken(req, sampleId) {
    const token = req.get("x-edit-token");
    if (!token) throw new EditError(401, "Ingresa el PIN del jefe de turno o gerente");
    try {
      const p = jwt.verify(token, JWT_SECRET);
      if (p.purpose === "edit-ticket" && p.cat === T.id && Number(p.sampleId) === Number(sampleId)) return p;
    } catch {
      // vencido o inválido
    }
    throw new EditError(401, "El permiso de edición venció. Vuelve a ingresar el PIN.");
  }

  const sendError = (res, e) => {
    if (e instanceof EditError) return res.status(e.status).json({ error: e.message });
    console.error(e);
    return res.status(500).json({ error: "Error del servidor" });
  };

  router.post("/:id/edit-auth", async (req, res) => {
    const ip = req.ip || "?";
    try {
      const sampleId = Number(req.params.id);
      const blockedMs = pinGuard.blockedFor(ip);
      if (blockedMs) {
        return res.status(429).json({ error: `Demasiados intentos. Espera ${Math.ceil(blockedMs / 1000)} s.` });
      }
      const pin = normalizePin(req.body?.pin);
      if (!pin) return res.status(400).json({ error: "Ingresa el PIN" });

      await loadTicket(db, sampleId);

      const [[owner]] = await db.execute(
        `SELECT id, nombre, rol FROM usuarios WHERE contrasena=? AND activo=1 AND rol IN (${TICKET_EDITOR_ROLES_DB.map(() => "?").join(",")}) LIMIT 1`,
        [pin, ...TICKET_EDITOR_ROLES_DB]
      );
      if (!owner) {
        pinGuard.registerFail(ip);
        return res.status(401).json({ error: "PIN incorrecto o sin permiso para editar tickets" });
      }
      pinGuard.reset(ip);

      const token = jwt.sign(
        { purpose: "edit-ticket", cat: T.id, sampleId, by: owner.id },
        JWT_SECRET,
        { expiresIn: EDIT_TTL_S }
      );
      res.json({
        token,
        expires_at: new Date(Date.now() + EDIT_TTL_S * 1000).toISOString(),
        editor: { name: owner.nombre, role: ROLE_LABEL[owner.rol] || owner.rol },
      });
    } catch (e) {
      sendError(res, e);
    }
  });

  router.put("/:id/edit", async (req, res) => {
    const sampleId = Number(req.params.id);
    let conn;
    try {
      const auth = readEditToken(req, sampleId);
      const body = req.body || {};
      conn = await db.getConnection();
      await conn.beginTransaction();
      const { sample, reg } = await loadTicket(conn, sampleId, { lock: true });

      // Etapas de la misma orden (solo OP): comparten orden, planta, reactor y material
      const ordenActual = !isTank && !isMicro ? clean(reg.codigo_orden) : "";
      let stageIds = [sampleId];
      if (ordenActual) {
        const [rows] = await conn.execute(
          `SELECT muestra_id FROM \`${T.registro}\` WHERE codigo_orden=? FOR UPDATE`,
          [ordenActual]
        );
        stageIds = [...new Set([sampleId, ...rows.map((r) => Number(r.muestra_id))])];
      }

      const next = {};
      const changes = [];
      const has = (k) => Object.prototype.hasOwnProperty.call(body, k);

      if (has("grupo_turno") && clean(body.grupo_turno) !== clean(reg.grupo_turno)) {
        const turno = clean(body.grupo_turno);
        if (!TURNOS.includes(turno)) throw new EditError(400, "Turno inválido");
        next.grupo_turno = turno;
        changes.push(`Turno: ${clean(reg.grupo_turno) || "—"} → ${turno}`);
      }

      if (has("numero_empleado") && clean(body.numero_empleado) !== clean(reg.numero_empleado)) {
        const numero = clean(body.numero_empleado);
        if (!/^\d{1,4}$/.test(numero)) throw new EditError(400, "Número de empleado inválido");
        const [[emp]] = await conn.execute(
          `SELECT \`NOMBRE\` AS nombre, \`APELLIDO\` AS apellido FROM descripciones_1.master
           WHERE \`NUMERO DE EMPLEADO\` = ? AND ${BAJA_NULL} LIMIT 1`,
          [numero]
        );
        if (!emp) throw new EditError(400, "Empleado no encontrado o dado de baja");
        Object.assign(next, { numero_empleado: numero, nombre_empleado: emp.nombre, apellido_empleado: emp.apellido });
        changes.push(`Empleado: ${clean(reg.numero_empleado) || "—"} → ${numero}`);
      }

      if ((isTank || isMicro) && has("codigo_orden") && clean(body.codigo_orden) !== clean(reg.codigo_orden)) {
        throw new EditError(400, isTank ? "Los tickets de tanque no llevan código de orden" : "Estos tickets no llevan código de orden");
      }
      if (!isTank && !isMicro && has("codigo_orden") && clean(body.codigo_orden) !== clean(reg.codigo_orden)) {
        const orden = clean(body.codigo_orden);
        const inicioLibre = PLANTAS_ORDEN_LIBRE.includes(clean(reg.planta).toUpperCase());
        if (!(inicioLibre ? /^\d{8}$/ : /^3\d{7}$/).test(orden)) {
          throw new EditError(400, inicioLibre
            ? "El código de orden debe tener 8 dígitos"
            : "El código de orden debe tener 8 dígitos y empezar con 3");
        }
        const [[used]] = await conn.execute(
          `SELECT 1 AS x FROM \`${T.registro}\` WHERE codigo_orden=? AND muestra_id NOT IN (${stageIds.map(() => "?").join(",")}) LIMIT 1`,
          [orden, ...stageIds]
        );
        if (used) throw new EditError(409, `La orden ${orden} ya pertenece a otro ticket`);
        const [[sellada]] = await conn.execute(`SELECT 1 AS x FROM \`${T.selladas}\` WHERE codigo_orden=? LIMIT 1`, [orden]);
        if (sellada) throw new EditError(409, `La orden ${orden} ya fue terminada`);
        next.codigo_orden = orden;
        changes.push(`Orden: ${clean(reg.codigo_orden) || "—"} → ${orden}`);
      }

      const reactorChanged = has("codigo_reactor") && clean(body.codigo_reactor) !== clean(reg.codigo_reactor);
      const materialChanged = has("codigo_material") && clean(body.codigo_material) !== clean(reg.codigo_material);
      const plantaPedida = has("planta") ? clean(body.planta) : "";
      const plantaChanged = !isTank && !isMicro && !!plantaPedida && plantaPedida !== clean(reg.planta);
      if (isMicro) {
        // Microbiología: el lote va en codigo_reactor / nombre_reactor
        if (reactorChanged) {
          const lote = clean(body.codigo_reactor);
          if (!/^3\d{7}$/.test(lote)) throw new EditError(400, "El lote debe tener 8 dígitos y empezar con 3");
          Object.assign(next, { codigo_reactor: lote, nombre_reactor: lote });
          changes.push(`Lote: ${clean(reg.codigo_reactor) || "—"} → ${lote}`);
        }
        if (materialChanged) {
          if (!/^\d{8}$/.test(clean(body.codigo_material))) throw new EditError(400, "El código de material debe tener 8 dígitos");
          const material = await findMaterial(conn, clean(body.codigo_material));
          if (!material) throw new EditError(400, "Material no encontrado en el catálogo");
          Object.assign(next, { codigo_material: material.codigo, nombre_material: material.nombre });
          changes.push(`Material: ${clean(reg.codigo_material) || "—"} → ${material.codigo}`);
        }
      } else if (isTank && (reactorChanged || materialChanged)) {
        const tanque = clean(has("codigo_reactor") ? body.codigo_reactor : reg.codigo_reactor);
        const codigoMaterial = clean(has("codigo_material") ? body.codigo_material : reg.codigo_material);
        if (!/^\d{8}$/.test(codigoMaterial)) throw new EditError(400, "El código de material debe tener 8 dígitos");
        if (reactorChanged) {
          const tank = await findTank(conn, reg.planta, tanque);
          if (!tank) throw new EditError(400, "Tanque no encontrado en esa planta");
          Object.assign(next, { codigo_reactor: tank.tanque, nombre_reactor: tank.tanque });
          changes.push(`Tanque: ${clean(reg.codigo_reactor) || "—"} → ${tank.tanque}`);
        }
        if (materialChanged) {
          const material = await findMaterial(conn, codigoMaterial);
          if (!material) throw new EditError(400, "Material no encontrado en el catálogo");
          Object.assign(next, { codigo_material: material.codigo, nombre_material: material.nombre });
          changes.push(`Material: ${clean(reg.codigo_material) || "—"} → ${material.codigo}`);
        }
      } else if (reactorChanged || materialChanged || plantaChanged) {
        const codigoReactor = clean(has("codigo_reactor") ? body.codigo_reactor : reg.codigo_reactor);
        const codigoMaterial = clean(has("codigo_material") ? body.codigo_material : reg.codigo_material);
        if (!codigoReactor) throw new EditError(400, "Selecciona el reactor");
        if (!/^\d{8}$/.test(codigoMaterial)) throw new EditError(400, "El código de material debe tener 8 dígitos");

        const [[reactor]] = await conn.execute(
          "SELECT `PLANTA` AS planta, `DESCRIPCION REACTOR` AS nombre FROM mfg.materiales WHERE `CODIGO RECURSO`=? LIMIT 1",
          [codigoReactor]
        );
        if (!reactor) throw new EditError(400, "Reactor no encontrado en el catálogo");
        const [[material]] = await conn.execute(
          `SELECT MIN(m.\`DESCRIPCION\`) AS nombre
           FROM mfg.materiales m
           INNER JOIN (
             SELECT DISTINCT \`PLANTA\` AS planta,
                    COALESCE(NULLIF(TRIM(\`DESCRIPCION REACTOR\`), ''), \`CODIGO RECURSO\`) AS rkey
             FROM mfg.materiales WHERE \`CODIGO RECURSO\` = ?
           ) sel ON sel.planta <=> m.\`PLANTA\`
                AND sel.rkey = COALESCE(NULLIF(TRIM(m.\`DESCRIPCION REACTOR\`), ''), m.\`CODIGO RECURSO\`)
           WHERE m.\`CODIGO\` = ?`,
          [codigoReactor, codigoMaterial]
        );
        if (!material?.nombre) throw new EditError(400, "Ese material no corresponde al reactor elegido");

        const planta = resolveView(reactor.planta, codigoReactor, plantaPedida || reg.planta);
        if (clean(planta) !== clean(reg.planta)) {
          next.planta = planta;
          changes.push(`Planta: ${clean(reg.planta) || "—"} → ${planta}`);
        }
        if (reactorChanged) {
          Object.assign(next, { codigo_reactor: codigoReactor, nombre_reactor: reactor.nombre || codigoReactor });
          changes.push(`Reactor: ${clean(reg.nombre_reactor) || clean(reg.codigo_reactor) || "—"} → ${reactor.nombre || codigoReactor}`);
        }
        if (materialChanged || reactorChanged) {
          Object.assign(next, { codigo_material: codigoMaterial, nombre_material: material.nombre });
          if (materialChanged) changes.push(`Material: ${clean(reg.codigo_material) || "—"} → ${codigoMaterial}`);
        }
      }

      if (has("comentarios") && clean(body.comentarios) !== clean(reg.comentarios)) {
        const comentarios = clean(body.comentarios).slice(0, 1000);
        next.comentarios = comentarios || null;
        changes.push(`Comentarios: ${oneLine(reg.comentarios) || "—"} → ${oneLine(comentarios) || "—"}`);
      }

      if (!changes.length) throw new EditError(400, "No hay cambios para guardar");

      // Datos de la etapa → solo esta muestra; datos de la orden → todas sus etapas
      const update = async (cols, ids) => {
        if (!cols.length) return;
        await conn.execute(
          `UPDATE \`${T.registro}\` SET ${cols.map((c) => `\`${c}\`=?`).join(", ")} WHERE muestra_id IN (${ids.map(() => "?").join(",")})`,
          [...cols.map((c) => next[c]), ...ids]
        );
      };
      const orderCols = Object.keys(next).filter((c) => ORDER_COLS.includes(c));
      await update(Object.keys(next).filter((c) => !ORDER_COLS.includes(c)), [sampleId]);
      await update(orderCols, stageIds);
      if (next.codigo_material) {
        await conn.execute(
          `UPDATE \`${T.muestras}\` SET nombre_producto=?, lote=? WHERE id IN (${stageIds.map(() => "?").join(",")})`,
          [next.nombre_material || next.codigo_material, next.codigo_material, ...stageIds]
        );
      }
      // Orden ya terminada: el sello sigue a la orden (número, planta y reactor)
      if (ordenActual && (next.codigo_orden || next.planta || next.nombre_reactor)) {
        const sel = {};
        if (next.codigo_orden) sel.codigo_orden = next.codigo_orden;
        if (next.planta) sel.planta = next.planta;
        if (next.nombre_reactor) sel.reactor = next.nombre_reactor;
        const selCols = Object.keys(sel);
        await conn.execute(
          `UPDATE \`${T.selladas}\` SET ${selCols.map((c) => `\`${c}\`=?`).join(", ")} WHERE codigo_orden=?`,
          [...selCols.map((c) => sel[c]), ordenActual]
        );
      }

      // Evidencia: una línea "Campo: antes → ahora" por cambio (+ alcance si tocó otras etapas)
      const notes = [...changes];
      if (orderCols.length && stageIds.length > 1) notes.push(`Aplicado a las ${stageIds.length} etapas de la orden`);
      await conn.execute(
        `INSERT INTO \`${T.historial}\` (muestra_id, accion, estado_anterior, estado_nuevo, notas, realizado_por, realizado_en) VALUES (?,?,?,?,?,?,?)`,
        [sampleId, "ticket_editado", sample.estado, sample.estado, notes.join("\n"), auth.by, nowUTC()]
      );
      await conn.commit();

      const ids = orderCols.length ? stageIds : [sampleId];
      const payload = { id: sampleId, ids, changes: notes };
      const io = req.app.get("io");
      io?.emit(ev("sample-edited"), payload);
      io?.emit(ev("display-changed"), { reason: "ticket-edit", id: sampleId });
      if (broadcast) broadcast(ev("sample-edited"), payload);

      res.json({ success: true, changes: notes, ids });
    } catch (e) {
      if (conn) await conn.rollback().catch(() => {});
      sendError(res, e);
    } finally {
      conn?.release();
    }
  });

  /** Eliminar ticket capturado por error: solo etapa 1 sin avanzar + PIN de jefe/gerente. */
  router.post("/:id/delete", async (req, res) => {
    const ip = req.ip || "?";
    let conn;
    try {
      const sampleId = Number(req.params.id);
      const blockedMs = pinGuard.blockedFor(ip);
      if (blockedMs) {
        return res.status(429).json({ error: `Demasiados intentos. Espera ${Math.ceil(blockedMs / 1000)} s.` });
      }
      const pin = normalizePin(req.body?.pin);
      if (!pin) return res.status(400).json({ error: "Ingresa el PIN" });

      const [[owner]] = await db.execute(
        `SELECT id, nombre, rol FROM usuarios WHERE contrasena=? AND activo=1 AND rol IN (${TICKET_EDITOR_ROLES_DB.map(() => "?").join(",")}) LIMIT 1`,
        [pin, ...TICKET_EDITOR_ROLES_DB]
      );
      if (!owner) {
        pinGuard.registerFail(ip);
        return res.status(401).json({ error: "PIN incorrecto o sin permiso para eliminar tickets" });
      }
      pinGuard.reset(ip);

      conn = await db.getConnection();
      await conn.beginTransaction();
      const { sample } = await loadDeletable(conn, sampleId, { lock: true });
      const ticket = sample.ticket || sample.id;

      await conn.execute(`DELETE FROM \`${T.pasos}\` WHERE muestra_id=?`, [sampleId]);
      await conn.execute(`DELETE FROM \`${T.historial}\` WHERE muestra_id=?`, [sampleId]);
      await conn.execute(`DELETE FROM \`${T.chat}\` WHERE muestra_id=?`, [sampleId]);
      await conn.execute(`DELETE FROM \`${T.registro}\` WHERE muestra_id=?`, [sampleId]);
      await conn.execute(`DELETE FROM \`${T.muestras}\` WHERE id=?`, [sampleId]);
      await conn.commit();

      const payload = {
        id: sampleId,
        ticket,
        deleted_by: owner.id,
        editor: { name: owner.nombre, role: ROLE_LABEL[owner.rol] || owner.rol },
      };
      const io = req.app.get("io");
      io?.emit(ev("sample-deleted"), payload);
      io?.emit(ev("display-changed"), { reason: "ticket-delete", id: sampleId });
      if (broadcast) broadcast(ev("sample-deleted"), payload);

      res.json({ success: true, id: sampleId, ticket });
    } catch (e) {
      if (conn) await conn.rollback().catch(() => {});
      sendError(res, e);
    } finally {
      conn?.release();
    }
  });

  return router;
}

module.exports = { createTicketEditRouter };
