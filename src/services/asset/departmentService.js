import { randomUUID } from 'crypto';
import { ValidationError } from '../../errors/index.js';
import { audit } from '../auditContext.js';

export function listDepartments(db) {
  return db.prepare(
    `SELECT id, name, created_at FROM department ORDER BY name ASC`,
  ).all().map((r) => ({
    id: r.id,
    name: r.name,
    createdAt: r.created_at,
  }));
}

export function createDepartment(db, actorId, name) {
  const trimmed = (name ?? '').trim();
  if (!trimmed) throw new ValidationError('Department name is required');
  const id = randomUUID();
  try {
    db.prepare(
      `INSERT INTO department (id, name, created_by) VALUES (?, ?, ?)`,
    ).run(id, trimmed, actorId);
  } catch (e) {
    if (String(e.message).includes('UNIQUE')) {
      throw new ValidationError('Department name already exists');
    }
    throw e;
  }
  audit(db, {
    entityType: 'Department',
    entityId: id,
    action: 'department_created',
    actorId,
    previousValues: {},
    newValues: { name: trimmed },
  });
  return { id, name: trimmed, createdAt: new Date().toISOString() };
}

export function updateDepartment(db, actorId, id, name) {
  const trimmed = (name ?? '').trim();
  if (!trimmed) throw new ValidationError('Department name is required');
  const prev = db.prepare('SELECT name FROM department WHERE id = ?').get(id);
  if (!prev) throw new ValidationError('Department not found');
  try {
    db.prepare('UPDATE department SET name = ? WHERE id = ?').run(trimmed, id);
  } catch (e) {
    if (String(e.message).includes('UNIQUE')) {
      throw new ValidationError('Department name already exists');
    }
    throw e;
  }
  audit(db, {
    entityType: 'Department',
    entityId: id,
    action: 'department_renamed',
    actorId,
    previousValues: { name: prev.name },
    newValues: { name: trimmed },
  });
  return { id, name: trimmed };
}
