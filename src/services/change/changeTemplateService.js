import { randomUUID } from 'crypto';
import { audit } from '../auditContext.js';
import { changeTypeToGraphql } from '../../constants/changeTypes.js';
import { NotFoundError, ValidationError } from '../../errors/index.js';

export function listChangeTemplates(db, { activeOnly = true } = {}) {
  const rows = db.prepare(`
    SELECT * FROM change_template
    ${activeOnly ? 'WHERE is_active = 1' : ''}
    ORDER BY name ASC
  `).all();
  return rows.map(mapTemplateGraphql);
}

export function getChangeTemplate(db, id) {
  const row = db.prepare('SELECT * FROM change_template WHERE id = ?').get(id);
  if (!row) return null;
  return mapTemplateGraphql(row);
}

export function mapTemplateGraphql(row) {
  return {
    id: row.id,
    name: row.name,
    title: row.title,
    description: row.description,
    reason: row.reason,
    riskAssessment: row.risk_assessment,
    rollbackPlan: row.rollback_plan,
    isActive: Boolean(row.is_active),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export function templatePrefill(db, templateId) {
  const t = getChangeTemplate(db, templateId);
  if (!t || !t.isActive) {
    throw new NotFoundError('Change template not found');
  }
  return {
    title: t.title,
    description: t.description,
    reason: t.reason,
    riskAssessment: t.riskAssessment,
    rollbackPlan: t.rollbackPlan,
    changeType: changeTypeToGraphql('standard'),
    templateId: t.id,
  };
}

export function createChangeTemplate(db, adminId, input) {
  if (!input.name?.trim()) throw new ValidationError('name is required');
  const id = randomUUID();
  db.prepare(`
    INSERT INTO change_template (
      id, name, title, description, reason, risk_assessment, rollback_plan, is_active
    ) VALUES (?, ?, ?, ?, ?, ?, ?, 1)
  `).run(
    id,
    input.name.trim(),
    (input.title ?? '').trim(),
    (input.description ?? '').trim(),
    (input.reason ?? '').trim(),
    input.riskAssessment ?? null,
    input.rollbackPlan ?? null,
  );
  audit(db, {
    entityType: 'ChangeTemplate',
    entityId: id,
    action: 'change_template_created',
    actorId: adminId,
    previousValues: {},
    newValues: { name: input.name.trim() },
  });
  return getChangeTemplate(db, id);
}

export function updateChangeTemplate(db, adminId, id, input) {
  const current = db.prepare('SELECT * FROM change_template WHERE id = ?').get(id);
  if (!current) throw new NotFoundError('Change template not found');

  const name = input.name !== undefined ? input.name.trim() : current.name;
  if (!name) throw new ValidationError('name cannot be empty');

  db.prepare(`
    UPDATE change_template
    SET name = ?, title = ?, description = ?, reason = ?,
        risk_assessment = ?, rollback_plan = ?,
        is_active = ?, updated_at = datetime('now')
    WHERE id = ?
  `).run(
    name,
    input.title !== undefined ? input.title.trim() : current.title,
    input.description !== undefined ? input.description.trim() : current.description,
    input.reason !== undefined ? input.reason.trim() : current.reason,
    input.riskAssessment !== undefined ? input.riskAssessment : current.risk_assessment,
    input.rollbackPlan !== undefined ? input.rollbackPlan : current.rollback_plan,
    input.isActive !== undefined ? (input.isActive ? 1 : 0) : current.is_active,
    id,
  );

  audit(db, {
    entityType: 'ChangeTemplate',
    entityId: id,
    action: 'change_template_updated',
    actorId: adminId,
    previousValues: { name: current.name, isActive: current.is_active },
    newValues: { name, isActive: input.isActive ?? current.is_active },
  });

  return getChangeTemplate(db, id);
}
