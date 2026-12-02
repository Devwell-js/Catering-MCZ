import express from 'express';
import { z } from 'zod';
import { queryAll, queryGet, execute, withTransaction, uid } from '../db.js';
import { requireAuth, requireAdmin } from '../auth.js';
import { ah, logAudit } from '../utils/audit.js';
import { isValidCPF, normalizeCpfDigits } from '../utils/domain.js';
import { canOperationalAccessEmployee, getMotoristasSector, mapEmployee } from '../utils/mappers.js';
import { parseWithSchema } from '../utils/validation.js';

const router = express.Router();

const employeeSchema = z.object({
  name: z.string({ error: 'Informe o nome.' }).trim().min(1, 'Informe o nome.'),
  role: z.string().optional().default(''),
  sectorId: z.string().optional().default(''),
  entry: z.string().optional().default(''),
  exit: z.string().optional().default(''),
  status: z.string().optional().default('ativo'),
  notes: z.string().optional().default(''),
  cpf: z.string().optional().default(''),
  admission: z.string().optional().default(''),
  periodicDate: z.string().optional().default(''),
  birthDate: z.string().optional().default(''),
  sex: z.string().optional().default(''),
  maritalStatus: z.string().optional().default(''),
  street: z.string().optional().default(''),
  houseNumber: z.string().optional().default(''),
  neighborhood: z.string().optional().default(''),
  city: z.string().optional().default(''),
  address: z.string().optional().default(''),
  addressFull: z.string().optional().default(''),
  cep: z.string().optional().default(''),
  dependents: z.string().optional().default('Não'),
  dependentsList: z.array(z.string()).optional().default([]),
  hasChildren: z.string().optional().default('Não'),
  childrenList: z
    .array(
      z.object({
        name: z.string().optional().default(''),
        age: z.union([z.string(), z.number()]).optional().default('')
      })
    )
    .optional()
    .default([]),
  cnhType: z.string().optional().default(''),
  cnhExpiry: z.string().optional().default(''),
  phone: z.string().optional().default(''),
  email: z.string().optional().default(''),
  emergencyContactName: z.string().optional().default(''),
  emergencyContactPhone: z.string().optional().default(''),
  emergencyContactAddress: z.string().optional().default(''),
  sortOrder: z.number().optional()
});

const sosSchema = z.object({
  emergencyContactName: z.string().optional().default(''),
  emergencyContactPhone: z.string().optional().default(''),
  emergencyContactAddress: z.string().optional().default('')
});

const reorderSchema = z.object({
  orderedIds: z.array(z.string().min(1)).min(1, 'Informe a lista de colaboradores.')
});

async function findEmployeeByCpfDigits(digits, excludeId = '') {
  if (!digits) return null;
  const rows = await queryAll("SELECT id, name, cpf FROM employees WHERE cpf != ''");
  return rows.find((r) => r.id !== excludeId && normalizeCpfDigits(r.cpf) === digits) || null;
}

router.post(
  '/employees',
  requireAuth,
  ah(async (req, res) => {
    const parsed = parseWithSchema(employeeSchema, req.body);
    if (!parsed.ok) return res.status(400).json({ error: parsed.error });

    const body = parsed.data;
    if (!isValidCPF(body.cpf)) {
      return res.status(400).json({ error: 'CPF inválido. Verifique os números informados.' });
    }
    const cpfDigits = normalizeCpfDigits(body.cpf);
    const dupCpf = await findEmployeeByCpfDigits(cpfDigits);
    if (dupCpf) {
      return res
        .status(409)
        .json({ error: `Já existe um colaborador cadastrado com este CPF (${dupCpf.name}).` });
    }

    const isOp = req.user.role === 'operational';
    const driverSector = isOp ? await getMotoristasSector() : null;
    if (isOp && !driverSector) {
      return res.status(400).json({ error: 'O setor Motoristas não está cadastrado.' });
    }

    const sectorId = isOp ? driverSector.id : body.sectorId;
    const role = isOp ? 'MOTORISTA' : body.role.trim();
    const status = isOp ? 'ativo' : body.status || 'ativo';

    const address = [body.street, body.houseNumber || '', body.neighborhood, body.city]
      .filter(Boolean)
      .join(', ');
    const addressFull = body.addressFull || `${address}${body.cep ? ` - CEP ${body.cep}` : ''}`;

    const id = uid('e');
    const now = new Date().toISOString();

    const maxSortRow = await queryGet('SELECT COALESCE(MAX(sort_order), 0) AS max_order FROM employees');
    const nextSortOrder =
      typeof body.sortOrder === 'number' ? body.sortOrder : Number(maxSortRow?.max_order || 0) + 1;

    await execute(
      `INSERT INTO employees (
        id, name, role, sector_id, entry_time, exit_time, status, notes, cpf, admission,
        periodic_date, birth_date, sex, marital_status, street, house_number, neighborhood,
        city, address, address_full, cep, dependents, dependents_list, has_children,
        children_list, cnh_type, cnh_expiry, phone, email,
        emergency_contact_name, emergency_contact_phone, emergency_contact_address, sort_order,
        created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        id,
        body.name,
        role,
        sectorId,
        body.entry,
        body.exit,
        status,
        body.notes,
        body.cpf,
        body.admission,
        body.periodicDate,
        body.birthDate,
        body.sex,
        body.maritalStatus,
        body.street,
        body.houseNumber,
        body.neighborhood,
        body.city,
        address,
        addressFull,
        body.cep,
        body.dependents,
        JSON.stringify(body.dependentsList),
        body.hasChildren,
        JSON.stringify(body.childrenList),
        body.cnhType,
        body.cnhExpiry,
        body.phone,
        body.email,
        body.emergencyContactName,
        body.emergencyContactPhone,
        body.emergencyContactAddress,
        nextSortOrder,
        now,
        now
      ]
    );

    const created = await queryGet('SELECT * FROM employees WHERE id = ?', [id]);
    await logAudit(req, 'CREATE', 'employee', id, `Colaborador cadastrado: ${body.name}`);
    return res.status(201).json(mapEmployee(created));
  })
);

router.put(
  '/employees/reorder',
  requireAuth,
  ah(async (req, res) => {
    const parsed = parseWithSchema(reorderSchema, req.body);
    if (!parsed.ok) return res.status(400).json({ error: parsed.error });
    const { orderedIds } = parsed.data;

    if (req.user.role === 'operational') {
      for (const id of orderedIds) {
        if (!(await canOperationalAccessEmployee(id))) {
          return res
            .status(403)
            .json({ error: 'Acesso permitido apenas para colaboradores do setor Motoristas.' });
        }
      }
    }

    const now = new Date().toISOString();
    await withTransaction(async (tx) => {
      for (let i = 0; i < orderedIds.length; i++) {
        await tx.run('UPDATE employees SET sort_order = ?, updated_at = ? WHERE id = ?', [
          i + 1,
          now,
          orderedIds[i]
        ]);
      }
    });

    await logAudit(req, 'UPDATE', 'employee', 'reorder', 'Ordem dos colaboradores na escala atualizada');
    return res.json({ ok: true });
  })
);

router.patch(
  '/employees/:id/sos',
  requireAuth,
  ah(async (req, res) => {
    const existing = await queryGet('SELECT * FROM employees WHERE id = ?', [req.params.id]);
    if (!existing) return res.status(404).json({ error: 'Colaborador não encontrado.' });

    if (req.user.role === 'operational' && !(await canOperationalAccessEmployee(req.params.id))) {
      return res
        .status(403)
        .json({ error: 'Acesso permitido apenas para colaboradores do setor Motoristas.' });
    }

    const parsed = parseWithSchema(sosSchema, req.body);
    if (!parsed.ok) return res.status(400).json({ error: parsed.error });

    const { emergencyContactName, emergencyContactPhone, emergencyContactAddress } = parsed.data;
    const now = new Date().toISOString();

    await execute(
      `UPDATE employees SET
        emergency_contact_name = ?,
        emergency_contact_phone = ?,
        emergency_contact_address = ?,
        updated_at = ?
      WHERE id = ?`,
      [
        emergencyContactName.trim(),
        emergencyContactPhone.trim(),
        emergencyContactAddress.trim(),
        now,
        req.params.id
      ]
    );

    const updated = await queryGet('SELECT * FROM employees WHERE id = ?', [req.params.id]);
    await logAudit(req, 'UPDATE', 'employee', req.params.id, `Contato SOS atualizado: ${existing.name}`);
    return res.json(mapEmployee(updated));
  })
);

router.put(
  '/employees/:id',
  requireAuth,
  requireAdmin,
  ah(async (req, res) => {
    const existing = await queryGet('SELECT * FROM employees WHERE id = ?', [req.params.id]);
    if (!existing) return res.status(404).json({ error: 'Colaborador não encontrado.' });

    const parsed = parseWithSchema(employeeSchema, req.body);
    if (!parsed.ok) return res.status(400).json({ error: parsed.error });

    const body = parsed.data;
    if (!isValidCPF(body.cpf)) {
      return res.status(400).json({ error: 'CPF inválido. Verifique os números informados.' });
    }
    const cpfDigits = normalizeCpfDigits(body.cpf);
    const dupCpf = await findEmployeeByCpfDigits(cpfDigits, req.params.id);
    if (dupCpf) {
      return res
        .status(409)
        .json({ error: `Já existe outro colaborador cadastrado com este CPF (${dupCpf.name}).` });
    }

    const address = [body.street, body.houseNumber || '', body.neighborhood, body.city]
      .filter(Boolean)
      .join(', ');
    const addressFull = body.addressFull || `${address}${body.cep ? ` - CEP ${body.cep}` : ''}`;
    const now = new Date().toISOString();

    await execute(
      `UPDATE employees SET
        name = ?, role = ?, sector_id = ?, entry_time = ?, exit_time = ?, status = ?, notes = ?,
        cpf = ?, admission = ?, periodic_date = ?, birth_date = ?, sex = ?, marital_status = ?,
        street = ?, house_number = ?, neighborhood = ?, city = ?, address = ?, address_full = ?,
        cep = ?, dependents = ?, dependents_list = ?, has_children = ?, children_list = ?,
        cnh_type = ?, cnh_expiry = ?, phone = ?, email = ?,
        emergency_contact_name = ?, emergency_contact_phone = ?, emergency_contact_address = ?,
        updated_at = ?
      WHERE id = ?`,
      [
        body.name,
        body.role.trim(),
        body.sectorId,
        body.entry,
        body.exit,
        body.status || 'ativo',
        body.notes,
        body.cpf,
        body.admission,
        body.periodicDate,
        body.birthDate,
        body.sex,
        body.maritalStatus,
        body.street,
        body.houseNumber,
        body.neighborhood,
        body.city,
        address,
        addressFull,
        body.cep,
        body.dependents,
        JSON.stringify(body.dependentsList),
        body.hasChildren,
        JSON.stringify(body.childrenList),
        body.cnhType,
        body.cnhExpiry,
        body.phone,
        body.email,
        body.emergencyContactName,
        body.emergencyContactPhone,
        body.emergencyContactAddress,
        now,
        req.params.id
      ]
    );

    const updated = await queryGet('SELECT * FROM employees WHERE id = ?', [req.params.id]);
    await logAudit(req, 'UPDATE', 'employee', req.params.id, `Colaborador atualizado: ${body.name}`);
    return res.json(mapEmployee(updated));
  })
);

router.delete(
  '/employees/:id',
  requireAuth,
  requireAdmin,
  ah(async (req, res) => {
    const existing = await queryGet('SELECT id, name FROM employees WHERE id = ?', [req.params.id]);
    if (!existing) return res.status(404).json({ error: 'Colaborador não encontrado.' });

    const historyTables = [
      'leaves',
      'notices',
      'delays',
      'overtime',
      'compensations',
      'courses',
      'credentials',
      'schedule_cells'
    ];
    for (const table of historyTables) {
      const found = await queryGet(`SELECT 1 AS ok FROM ${table} WHERE employee_id = ? LIMIT 1`, [
        req.params.id
      ]);
      if (found) {
        return res.status(409).json({
          error:
            'Este colaborador possui histórico registrado (escalas, férias, atrasos, cursos ou credenciais). Inative o cadastro em vez de excluir.',
          hasHistory: true
        });
      }
    }

    await execute('DELETE FROM employees WHERE id = ?', [req.params.id]);
    await logAudit(req, 'DELETE', 'employee', req.params.id, `Colaborador excluído: ${existing.name}`);
    return res.json({ ok: true });
  })
);

export default router;
