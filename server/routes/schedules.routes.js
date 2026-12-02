import express from 'express';
import { batchWrite, execute } from '../db.js';
import { requireAuth } from '../auth.js';
import { ah, logAudit } from '../utils/audit.js';
import { getScheduleSectorId } from '../utils/domain.js';
import { getMotoristasSector } from '../utils/mappers.js';

const router = express.Router();

router.put(
  '/schedules/:key',
  requireAuth,
  ah(async (req, res) => {
    const scheduleKey = req.params.key;
    const sectorId = getScheduleSectorId(scheduleKey);
    if (!sectorId) return res.status(400).json({ error: 'Chave de escala inválida.' });

    if (req.user.role === 'operational') {
      const driverSector = await getMotoristasSector();
      if (!driverSector || driverSector.id !== sectorId) {
        return res.status(403).json({ error: 'Acesso permitido apenas à escala de Motoristas.' });
      }
    }

    const cells = req.body?.cells || {};
    const insertSql = `
      INSERT INTO schedule_cells (schedule_key, employee_id, day, entry, exit, status, notes)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `;
    const statements = [
      { sql: 'DELETE FROM schedule_cells WHERE schedule_key = ?', args: [scheduleKey] }
    ];

    for (const [cellKey, cell] of Object.entries(cells)) {
      if (!cell || typeof cell !== 'object') continue;
      const lastDash = cellKey.lastIndexOf('-');
      if (lastDash <= 0) continue;
      const employeeId = cellKey.slice(0, lastDash);
      const day = Number(cellKey.slice(lastDash + 1));
      if (!employeeId || !Number.isInteger(day) || day < 1 || day > 31) continue;
      const entry = String(cell.entry ?? cell.value ?? '');
      const exit = String(cell.exit ?? '');
      const status = String(cell.status ?? '');
      const notes = String(cell.notes ?? '');
      if (!entry && !exit && !status && !notes) continue;
      statements.push({
        sql: insertSql,
        args: [scheduleKey, employeeId, day, entry, exit, status, notes]
      });
    }

    await batchWrite(statements);

    await logAudit(req, 'UPDATE', 'schedule', scheduleKey, `Escala salva (${scheduleKey})`);
    return res.json({ ok: true });
  })
);

router.delete(
  '/schedules/:key',
  requireAuth,
  ah(async (req, res) => {
    const scheduleKey = req.params.key;
    const sectorId = getScheduleSectorId(scheduleKey);
    if (!sectorId) return res.status(400).json({ error: 'Chave de escala inválida.' });

    if (req.user.role === 'operational') {
      const driverSector = await getMotoristasSector();
      if (!driverSector || driverSector.id !== sectorId) {
        return res.status(403).json({ error: 'Acesso permitido apenas à escala de Motoristas.' });
      }
    }

    await execute('DELETE FROM schedule_cells WHERE schedule_key = ?', [scheduleKey]);
    await logAudit(req, 'DELETE', 'schedule', scheduleKey, `Escala removida (${scheduleKey})`);
    return res.json({ ok: true });
  })
);

export default router;
