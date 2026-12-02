import { queryAll, queryGet, isRemoteDb } from '../db.js';
import { parseJsonArray } from './domain.js';

export function mapSector(row) {
  return {
    id: row.id,
    name: row.name,
    active: Boolean(Number(row.active)),
    deleted: Boolean(Number(row.deleted)),
    order: Number(row.sort_order)
  };
}

export function mapEmployee(row) {
  return {
    id: row.id,
    name: row.name,
    role: row.role || '',
    sectorId: row.sector_id || '',
    entry: row.entry_time || '',
    exit: row.exit_time || '',
    status: row.status || 'ativo',
    notes: row.notes || '',
    cpf: row.cpf || '',
    admission: row.admission || '',
    periodicDate: row.periodic_date || '',
    birthDate: row.birth_date || '',
    sex: row.sex || '',
    maritalStatus: row.marital_status || '',
    street: row.street || '',
    houseNumber: row.house_number || '',
    neighborhood: row.neighborhood || '',
    city: row.city || '',
    address: row.address || '',
    addressFull: row.address_full || '',
    cep: row.cep || '',
    dependents: row.dependents || 'Não',
    dependentsList: parseJsonArray(row.dependents_list),
    hasChildren: row.has_children || 'Não',
    childrenList: parseJsonArray(row.children_list),
    cnhType: row.cnh_type || '',
    cnhExpiry: row.cnh_expiry || '',
    phone: row.phone || '',
    email: row.email || '',
    emergencyContactName: row.emergency_contact_name || '',
    emergencyContactPhone: row.emergency_contact_phone || '',
    emergencyContactAddress: row.emergency_contact_address || '',
    sortOrder: Number(row.sort_order || 0),
    createdAt: row.created_at || '',
    updatedAt: row.updated_at || ''
  };
}

export async function getMotoristasSector() {
  const sectors = await queryAll('SELECT id, name, active, deleted, sort_order FROM sectors');
  return sectors.find((s) => {
    const n = s.name.trim().toLocaleLowerCase('pt-BR');
    return Number(s.active) === 1 && Number(s.deleted) === 0 && (n === 'motoristas' || n === 'motorista');
  });
}

export async function canOperationalAccessEmployee(employeeId) {
  const driverSector = await getMotoristasSector();
  if (!driverSector) return false;
  const emp = await queryGet('SELECT sector_id FROM employees WHERE id = ?', [employeeId]);
  return Boolean(emp && emp.sector_id === driverSector.id);
}

export function buildLeaveScheduleStatements(employeeId, sectorId, start, end, leaveType) {
  if (!sectorId || !start || !end) return [];
  const label = leaveType === 'Férias' ? 'Férias' : 'Atestado';
  const status = leaveType === 'Férias' ? 'ferias' : 'atestado';
  const [sy, sm, sd] = start.split('-').map(Number);
  const [ey, em, ed] = end.split('-').map(Number);
  if (!sy || !ey) return [];
  const current = new Date(Date.UTC(sy, sm - 1, sd));
  const last = new Date(Date.UTC(ey, em - 1, ed));
  const sql = `
    INSERT INTO schedule_cells (schedule_key, employee_id, day, entry, exit, status, notes)
    VALUES (?, ?, ?, ?, ?, ?, '')
    ON CONFLICT(schedule_key, employee_id, day) DO UPDATE SET
      entry = excluded.entry,
      exit = excluded.exit,
      status = excluded.status
  `;
  const statements = [];
  while (current <= last) {
    const year = current.getUTCFullYear();
    const month = current.getUTCMonth() + 1;
    const day = current.getUTCDate();
    const key = `${year}-${String(month).padStart(2, '0')}-${sectorId}`;
    statements.push({ sql, args: [key, employeeId, day, label, label, status] });
    current.setUTCDate(current.getUTCDate() + 1);
  }
  return statements;
}

export async function syncLeaveToSchedules(tx, employeeId, sectorId, start, end, leaveType) {
  const statements = buildLeaveScheduleStatements(employeeId, sectorId, start, end, leaveType);
  for (const st of statements) {
    await tx.run(st.sql, st.args);
  }
}

export async function buildState(userRole = 'admin') {
  const [
    adminUser,
    lastBackupRow,
    sectorRows,
    employeeRows,
    courseRows,
    credentialRows,
    scheduleRows
  ] = await Promise.all([
    queryGet("SELECT username FROM users WHERE role = 'admin' LIMIT 1"),
    queryGet("SELECT value FROM app_meta WHERE key = 'lastBackup'"),
    queryAll('SELECT id, name, active, deleted, sort_order FROM sectors ORDER BY sort_order ASC'),
    queryAll('SELECT * FROM employees ORDER BY sort_order ASC, name ASC'),
    queryAll('SELECT * FROM courses'),
    queryAll('SELECT * FROM credentials'),
    queryAll('SELECT * FROM schedule_cells')
  ]);

  const sectors = sectorRows.map(mapSector);
  const allEmployees = employeeRows.map(mapEmployee);
  const empNameById = new Map(allEmployees.map((e) => [e.id, e.name]));
  const allCourses = courseRows.map((c) => ({
    id: c.id,
    name: c.name,
    employeeId: c.employee_id,
    start: c.start_date,
    expiry: c.expiry_date,
    createdAt: c.created_at || '',
    updatedAt: c.updated_at || ''
  }));
  const allCredentials = credentialRows.map((q) => ({
    id: q.id,
    employeeId: q.employee_id,
    employeeName: empNameById.get(q.employee_id) || '',
    date: q.date,
    type: q.type,
    expiry: q.expiry_date || '',
    createdAt: q.created_at || '',
    updatedAt: q.updated_at || ''
  }));

  const schedules = {};
  for (const cell of scheduleRows) {
    if (!schedules[cell.schedule_key]) {
      schedules[cell.schedule_key] = { rows: {}, cells: {} };
    }
    const obj = { entry: cell.entry || '', exit: cell.exit || '' };
    if (cell.status) obj.status = cell.status;
    if (cell.notes) obj.notes = cell.notes;
    schedules[cell.schedule_key].cells[`${cell.employee_id}-${Number(cell.day)}`] = obj;
  }

  if (userRole === 'operational') {
    const driverSector = sectors.find((s) => {
      const n = s.name.trim().toLocaleLowerCase('pt-BR');
      return s.active && !s.deleted && (n === 'motoristas' || n === 'motorista');
    });
    const driverSectorId = driverSector?.id || '';
    const employees = driverSectorId ? allEmployees.filter((e) => e.sectorId === driverSectorId) : [];
    const empIds = new Set(employees.map((e) => e.id));
    const filteredSchedules = {};
    if (driverSectorId) {
      for (const [key, val] of Object.entries(schedules)) {
        if (key.endsWith(`-${driverSectorId}`)) {
          filteredSchedules[key] = val;
        }
      }
    }
    return {
      settings: {
        username: adminUser?.username || 'Cateringmcz',
        lastBackup: '',
        storageMode: isRemoteDb ? 'turso' : 'local'
      },
      sectors,
      employees,
      schedules: filteredSchedules,
      leaves: [],
      notices: [],
      compensations: [],
      overtime: [],
      reminders: [],
      courses: allCourses.filter((c) => empIds.has(c.employeeId)),
      credentials: allCredentials,
      delays: []
    };
  }

  const [
    leaveRows,
    noticeRows,
    compensationRows,
    overtimeRows,
    delayRows,
    reminderRows
  ] = await Promise.all([
    queryAll('SELECT * FROM leaves'),
    queryAll('SELECT * FROM notices'),
    queryAll('SELECT * FROM compensations'),
    queryAll('SELECT * FROM overtime'),
    queryAll('SELECT * FROM delays'),
    queryAll('SELECT * FROM reminders')
  ]);

  const leaves = leaveRows.map((l) => ({
    id: l.id,
    type: l.type === 'Dispensa médica' ? 'Atestado' : l.type,
    employeeId: l.employee_id,
    sectorId: l.sector_id || '',
    start: l.start_date,
    end: l.end_date,
    returnDate: l.return_date || '',
    notes: l.notes || '',
    createdAt: l.created_at || '',
    updatedAt: l.updated_at || ''
  }));

  const notices = noticeRows.map((n) => ({
    id: n.id,
    employeeId: n.employee_id,
    sectorId: n.sector_id || '',
    type: n.type,
    start: n.start_date,
    end: n.end_date,
    notes: n.notes || '',
    createdAt: n.created_at || '',
    updatedAt: n.updated_at || ''
  }));

  const compensations = compensationRows.map((c) => ({
    id: c.id,
    employeeId: c.employee_id,
    sectorId: c.sector_id || '',
    holiday: c.holiday || '',
    workDate: c.work_date || '',
    hours: Number(c.hours) || 0,
    leaveDate: c.leave_date || '',
    status: c.status || 'pendente',
    notes: c.notes || '',
    createdAt: c.created_at || '',
    updatedAt: c.updated_at || ''
  }));

  const overtime = overtimeRows.map((o) => ({
    id: o.id,
    sourceDelayId: o.source_delay_id || '',
    employeeId: o.employee_id,
    employeeName: o.employee_name || '',
    sectorId: o.sector_id || '',
    date: o.date,
    expected: o.expected_time || '',
    actual: o.actual_time || '',
    manualHours: Number(o.manual_hours) || 0,
    reason: o.reason || '',
    notes: o.notes || '',
    status: o.status || 'pendente',
    createdAt: o.created_at || '',
    updatedAt: o.updated_at || ''
  }));

  const delays = delayRows.map((d) => ({
    id: d.id,
    employeeId: d.employee_id,
    employeeName: d.employee_name || '',
    date: d.date,
    expectedEntry: d.expected_entry || '',
    expectedExit: d.expected_exit || '',
    actualEntry: d.actual_entry || '',
    actualExit: d.actual_exit || '',
    entryLate: Number(d.entry_late) || 0,
    exitEarly: Number(d.exit_early) || 0,
    exitLate: Number(d.exit_late) || 0,
    overtimeMinutes: Number(d.overtime_minutes) || 0,
    nightMinutes: Number(d.night_minutes) || 0,
    nightHours: Number(d.night_hours) || 0,
    createdAt: d.created_at || '',
    updatedAt: d.updated_at || ''
  }));

  const reminders = reminderRows.map((r) => ({
    id: r.id,
    title: r.title,
    text: r.text || r.title,
    date: r.date || '',
    done: Boolean(Number(r.done)),
    notes: r.notes || '',
    manual: Boolean(Number(r.manual)),
    createdAt: r.created_at || '',
    updatedAt: r.updated_at || ''
  }));

  return {
    settings: {
      username: adminUser?.username || 'Cateringmcz',
      lastBackup: lastBackupRow?.value || '',
      storageMode: isRemoteDb ? 'turso' : 'local'
    },
    sectors,
    employees: allEmployees,
    schedules,
    leaves,
    notices,
    compensations,
    overtime,
    reminders,
    courses: allCourses,
    credentials: allCredentials,
    delays
  };
}
