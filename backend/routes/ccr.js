const express = require("express");
const db = require("../db");
const { authMiddleware } = require("../middleware/auth");
const { CATEGORIES } = require("../lib/categories");
const { viewSql, sharedReactorCodes } = require("../lib/plant-views");
const { TANK_PLANTS_SQL, listTanks, listMaterials } = require("../lib/tank-catalog");

/** Vista de planta de cada fila del catálogo (ver lib/plant-views.js). */
const CATALOG_VIEW = viewSql("`PLANTA`", "`CODIGO RECURSO`");

/** Identidad del reactor: la descripción; si viene vacía, el propio CODIGO RECURSO. */
const reactorKey = (alias = "") => {
  const p = alias ? `${alias}.` : "";
  return `COALESCE(NULLIF(TRIM(${p}\`DESCRIPCION REACTOR\`), ''), ${p}\`CODIGO RECURSO\`)`;
};
const REACTOR_KEY = reactorKey();
/** Orden natural por nombre: Q-1, Q-1-2, Q-2, Q-10… (no alfabético puro). */
const reactorCollator = new Intl.Collator("es", { numeric: true, sensitivity: "base" });

function createCcrRouter(T = CATEGORIES.op) {
  const router = express.Router();
  const isTank = T.kind === "tank";
  const isMicro = T.kind === "micro";
  const catalogPlantsSql = isMicro ? `SELECT '${T.fixedPlant}' AS planta` : isTank ? TANK_PLANTS_SQL : `
            SELECT ${CATALOG_VIEW} AS planta
            FROM mfg.materiales
            WHERE \`PLANTA\` IS NOT NULL AND TRIM(\`PLANTA\`) <> ''`;

  // GET /api/ccr/plantas — unión de plantas en muestras (Registo_ccr) y catálogo (materiales)
  // Devuelve { planta, activas } = órdenes/tickets visibles en /ordenes/:planta
  // (mismo criterio que PublicStatus: agrupa por codigo_orden, toma la fase más nueva,
  //  excluye canceladas y confirmadas/terminadas por el operador).
  // Si ?counts=1 no se envía, se mantiene compatibilidad y devuelve solo strings.
  router.get("/plantas", async (req, res) => {
    try {
      const withCounts = req.query.counts === "1";
      const [rows] = await db.execute(`
        SELECT
          x.planta                                           AS planta,
          COALESCE(c.activas, 0)                             AS activas
        FROM (
          SELECT MIN(planta) AS planta FROM (
            SELECT TRIM(rc.planta) AS planta
            FROM \`${T.registro}\` rc
            WHERE rc.planta IS NOT NULL AND TRIM(rc.planta) <> ''
            UNION ALL
            ${catalogPlantsSql}
          ) AS raw
          GROUP BY UPPER(TRIM(planta))
        ) AS x
        LEFT JOIN (
          SELECT planta_key, COUNT(*) AS activas
          FROM (
            SELECT
              UPPER(TRIM(rc.planta)) AS planta_key,
              COALESCE(
                NULLIF(TRIM(rc.codigo_orden), ''),
                CONCAT('ID-', m.id)
              ) AS order_key,
              SUBSTRING_INDEX(
                GROUP_CONCAT(COALESCE(m.confirmado_operador, 0) ORDER BY m.fase DESC, m.id DESC),
                ',', 1
              ) AS rep_confirmado,
              SUBSTRING_INDEX(
                GROUP_CONCAT(m.estado ORDER BY m.fase DESC, m.id DESC),
                ',', 1
              ) AS rep_estado
            FROM \`${T.muestras}\` m
            INNER JOIN \`${T.registro}\` rc ON rc.muestra_id = m.id
            WHERE rc.planta IS NOT NULL AND TRIM(rc.planta) <> ''
            GROUP BY
              UPPER(TRIM(rc.planta)),
              COALESCE(NULLIF(TRIM(rc.codigo_orden), ''), CONCAT('ID-', m.id))
          ) AS g
          WHERE CAST(g.rep_confirmado AS UNSIGNED) = 0
            AND g.rep_estado <> 'cancelada'
          GROUP BY planta_key
        ) AS c ON c.planta_key = UPPER(TRIM(x.planta))
        ORDER BY x.planta
      `);
      if (withCounts) {
        res.json(rows.map(r => ({ planta: r.planta, activas: Number(r.activas) || 0 })).filter(r => r.planta));
      } else {
        res.json(rows.map(r => r.planta).filter(Boolean));
      }
    } catch (e) {
      console.error(e);
      res.status(500).json({ error: "Error al obtener plantas" });
    }
  });

  // GET /api/ccr/reactores?planta=X
  router.get("/reactores", async (req, res) => {
    try {
      const { planta } = req.query;
      if (isMicro) return res.json([]);
      if (isTank) return res.json(planta ? await listTanks(db, planta) : []);
      // Un mismo reactor puede tener varios CODIGO RECURSO (ej. V-472: C20101R2 y C20111R1):
      // se agrupa por planta + descripción para mostrarlo una sola vez.
      let query = `
        SELECT
          MIN(\`CODIGO RECURSO\`)      AS codigo,
          MIN(\`DESCRIPCION REACTOR\`) AS nombre,
          ${CATALOG_VIEW}              AS planta
        FROM mfg.materiales
        WHERE \`CODIGO RECURSO\` IS NOT NULL AND \`CODIGO RECURSO\` != ''
      `;
      const params = [];
      if (planta) {
        query += ` AND ${CATALOG_VIEW} = ?`;
        params.push(planta);
      }
      query += ` GROUP BY ${CATALOG_VIEW}, ${REACTOR_KEY}`;
      const [rows] = await db.execute(query, params);
      const sharedCodes = sharedReactorCodes(planta).filter((c) => !rows.some((r) => r.codigo === c));
      if (sharedCodes.length) {
        const [shared] = await db.execute(
          `SELECT \`CODIGO RECURSO\` AS codigo, MIN(\`DESCRIPCION REACTOR\`) AS nombre
           FROM mfg.materiales WHERE \`CODIGO RECURSO\` IN (${sharedCodes.map(() => "?").join(",")})
           GROUP BY \`CODIGO RECURSO\``,
          sharedCodes
        );
        rows.push(...shared.map((r) => ({ ...r, planta })));
      }
      rows.sort((a, b) => reactorCollator.compare(a.nombre || a.codigo, b.nombre || b.codigo));
      res.json(rows);
    } catch (e) {
      console.error(e);
      res.status(500).json({ error: "Error al obtener reactores" });
    }
  });

  // GET /api/ccr/materiales?reactor=X
  router.get("/materiales", async (req, res) => {
    try {
      const { reactor } = req.query;
      if (isTank || isMicro) return res.json(await listMaterials(db));
      if (!reactor) return res.status(400).json({ error: "Reactor requerido" });
      // Incluye los materiales de todos los CODIGO RECURSO que comparten planta y descripción del reactor
      const [rows] = await db.execute(`
        SELECT
          m.\`CODIGO\`                   AS codigo,
          MIN(m.\`DESCRIPCION\`)         AS nombre,
          MIN(${viewSql("m.`PLANTA`", "m.`CODIGO RECURSO`")}) AS planta,
          MIN(m.\`CODIGO RECURSO\`)      AS codigo_reactor,
          MIN(m.\`DESCRIPCION REACTOR\`) AS nombre_reactor
        FROM mfg.materiales m
        INNER JOIN (
          SELECT DISTINCT \`PLANTA\` AS planta, ${REACTOR_KEY} AS rkey
          FROM mfg.materiales
          WHERE \`CODIGO RECURSO\` = ?
        ) sel ON sel.planta <=> m.\`PLANTA\` AND sel.rkey = ${reactorKey("m")}
        WHERE LENGTH(m.\`CODIGO\`) = 8
          AND m.\`CODIGO\` REGEXP '^[0-9]{8}$'
        GROUP BY m.\`CODIGO\`
        ORDER BY m.\`CODIGO\`
      `, [reactor]);
      res.json(rows);
    } catch (e) {
      console.error(e);
      res.status(500).json({ error: "Error al obtener materiales" });
    }
  });

  // GET /api/ccr/empleados?q=123  — búsqueda parcial por número
  router.get("/empleados", async (req, res) => {
    try {
      const { q } = req.query;
      if (!q || !/^\d{1,4}$/.test(q)) return res.json([]);
      const [rows] = await db.execute(`
        SELECT
          \`NUMERO DE EMPLEADO\` AS numero,
          \`NOMBRE\`             AS nombre,
          \`APELLIDO\`           AS apellido
        FROM descripciones_1.master
        WHERE \`NUMERO DE EMPLEADO\` LIKE ?
          AND (\`FECHA DE BAJA\` IS NULL
               OR  \`FECHA DE BAJA\` = ''
               OR  \`FECHA DE BAJA\` = '0000-00-00')
        ORDER BY \`NUMERO DE EMPLEADO\`
        LIMIT 8
      `, [`${q}%`]);
      res.json(rows);
    } catch (e) {
      console.error(e);
      res.status(500).json({ error: "Error al buscar empleados" });
    }
  });

  // GET /api/ccr/empleado/:numero — búsqueda exacta
  router.get("/empleado/:numero", async (req, res) => {
    try {
      const { numero } = req.params;
      if (!/^\d{1,4}$/.test(numero)) {
        return res.status(400).json({ error: "Número de empleado inválido" });
      }
      const [rows] = await db.execute(`
        SELECT
          \`NUMERO DE EMPLEADO\` AS numero,
          \`NOMBRE\`             AS nombre,
          \`APELLIDO\`           AS apellido
        FROM descripciones_1.master
        WHERE \`NUMERO DE EMPLEADO\` = ?
          AND (\`FECHA DE BAJA\` IS NULL
               OR  \`FECHA DE BAJA\` = ''
               OR  \`FECHA DE BAJA\` = '0000-00-00')
        LIMIT 1
      `, [numero]);
      if (!rows.length) return res.status(404).json({ error: "Empleado no encontrado" });
      res.json(rows[0]);
    } catch (e) {
      console.error(e);
      res.status(500).json({ error: "Error al buscar empleado" });
    }
  });

  // GET /api/ccr/notificaciones — muestras no leídas (noti=1)
  router.get("/notificaciones", authMiddleware(["analyst", "admin"]), async (req, res) => {
    try {
      const [rows] = await db.execute(`
        SELECT m.id, m.codigo AS code, m.nombre_producto AS product_name,
               m.creado_en AS created_at,
               rc.nombre_material, rc.codigo_orden
        FROM \`${T.registro}\` rc
        JOIN \`${T.muestras}\` m ON m.id = rc.muestra_id
        WHERE rc.noti = 1
        ORDER BY m.creado_en DESC
      `);
      res.json(rows);
    } catch (e) {
      console.error(e);
      res.status(500).json({ error: "Error al obtener notificaciones" });
    }
  });

  // PUT /api/ccr/notificaciones/leer — marcar como leídas (noti=0)
  router.put("/notificaciones/leer", authMiddleware(["analyst", "admin"]), async (req, res) => {
    try {
      const { ids } = req.body;
      if (!Array.isArray(ids) || ids.length === 0)
        return res.status(400).json({ error: "ids requeridos" });
      const placeholders = ids.map(() => "?").join(",");
      const [result] = await db.execute(
        `UPDATE \`${T.registro}\` SET noti = 0 WHERE noti = 1 AND muestra_id IN (${placeholders})`,
        ids
      );
      if (result.affectedRows) {
        req.app.get("io")?.emit(`${T.eventPrefix}notifications-read`, { ids: ids.map(Number) });
      }
      res.json({ ok: true });
    } catch (e) {
      console.error(e);
      res.status(500).json({ error: "Error al marcar leídas" });
    }
  });

  return router;
}

module.exports = { createCcrRouter };
