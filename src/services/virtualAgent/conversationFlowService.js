import { randomUUID } from 'crypto';
import { audit } from '../auditContext.js';
import { ValidationError, NotFoundError } from '../../errors/index.js';

function parseJsonArray(raw, fieldName) {
  try {
    const v = JSON.parse(raw);
    if (!Array.isArray(v)) throw new Error('not array');
    return v;
  } catch {
    throw new ValidationError(`${fieldName} must be a JSON array`);
  }
}

export function validateFlowSteps(steps) {
  if (!Array.isArray(steps) || steps.length === 0) {
    throw new ValidationError('At least one conversation step is required');
  }
  for (let i = 0; i < steps.length; i += 1) {
    const s = steps[i];
    if (!s || typeof s.prompt !== 'string' || typeof s.response !== 'string') {
      throw new ValidationError(`Step ${i + 1} must include prompt and response strings`);
    }
    if (!s.response.trim()) {
      throw new ValidationError(`Step ${i + 1} response cannot be empty`);
    }
  }
  return steps.map((s) => ({
    prompt: s.prompt.trim(),
    response: s.response.trim(),
  }));
}

export function validateIntentKeywords(keywords) {
  if (!Array.isArray(keywords) || keywords.length === 0) {
    throw new ValidationError('At least one intent keyword is required');
  }
  const normalized = keywords
    .map((k) => (typeof k === 'string' ? k.trim().toLowerCase() : ''))
    .filter(Boolean);
  if (normalized.length === 0) {
    throw new ValidationError('Intent keywords cannot be empty');
  }
  return normalized;
}

function loadFlowRow(db, id) {
  return db.prepare('SELECT * FROM conversation_flow WHERE id = ?').get(id);
}

export function mapConversationFlow(row) {
  if (!row) return null;
  const keywords = parseJsonArray(row.intent_keywords, 'intentKeywords');
  const steps = parseJsonArray(row.steps, 'steps');
  return {
    id: row.id,
    name: row.name,
    description: row.description ?? '',
    intentKeywords: keywords,
    steps: steps.map((s) => ({ prompt: s.prompt, response: s.response })),
    isEnabled: row.is_enabled === 1,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export function getConversationFlow(db, id) {
  const row = loadFlowRow(db, id);
  if (!row) throw new NotFoundError(`Conversation flow ${id} not found`);
  return mapConversationFlow(row);
}

export function listConversationFlows(db) {
  return db
    .prepare('SELECT * FROM conversation_flow ORDER BY name ASC')
    .all()
    .map(mapConversationFlow);
}

export function listEnabledConversationFlows(db) {
  return db
    .prepare('SELECT * FROM conversation_flow WHERE is_enabled = 1 ORDER BY name ASC')
    .all()
    .map(mapConversationFlow);
}

export function createConversationFlow(db, adminId, input) {
  const keywords = validateIntentKeywords(input.intentKeywords);
  const steps = validateFlowSteps(input.steps);
  const id = randomUUID();
  db.prepare(
    `INSERT INTO conversation_flow
       (id, name, description, intent_keywords, steps, is_enabled, created_by)
     VALUES (?, ?, ?, ?, ?, 1, ?)`,
  ).run(
    id,
    input.name.trim(),
    (input.description ?? '').trim(),
    JSON.stringify(keywords),
    JSON.stringify(steps),
    adminId,
  );

  audit(db, {
    entityType: 'ConversationFlow',
    entityId: id,
    action: 'conversation_flow_created',
    actorId: adminId,
    newValues: { name: input.name, stepCount: steps.length },
  });

  return getConversationFlow(db, id);
}

export function updateConversationFlow(db, adminId, id, input) {
  const row = loadFlowRow(db, id);
  if (!row) throw new NotFoundError(`Conversation flow ${id} not found`);

  const name = input.name !== undefined ? input.name.trim() : row.name;
  const description = input.description !== undefined ? input.description.trim() : row.description;
  const keywords =
    input.intentKeywords !== undefined
      ? validateIntentKeywords(input.intentKeywords)
      : parseJsonArray(row.intent_keywords, 'intentKeywords');
  const steps =
    input.steps !== undefined ? validateFlowSteps(input.steps) : parseJsonArray(row.steps, 'steps');

  db.prepare(
    `UPDATE conversation_flow
     SET name = ?, description = ?, intent_keywords = ?, steps = ?, updated_at = datetime('now')
     WHERE id = ?`,
  ).run(name, description, JSON.stringify(keywords), JSON.stringify(steps), id);

  audit(db, {
    entityType: 'ConversationFlow',
    entityId: id,
    action: 'conversation_flow_updated',
    actorId: adminId,
    newValues: { name },
  });

  return getConversationFlow(db, id);
}

export function deleteConversationFlow(db, adminId, id) {
  if (!loadFlowRow(db, id)) throw new NotFoundError(`Conversation flow ${id} not found`);
  db.prepare('DELETE FROM conversation_flow WHERE id = ?').run(id);
  audit(db, {
    entityType: 'ConversationFlow',
    entityId: id,
    action: 'conversation_flow_deleted',
    actorId: adminId,
    previousValues: { id },
    newValues: {},
  });
  return true;
}

export function setConversationFlowEnabled(db, adminId, id, enabled) {
  const row = loadFlowRow(db, id);
  if (!row) throw new NotFoundError(`Conversation flow ${id} not found`);
  db.prepare(
    `UPDATE conversation_flow SET is_enabled = ?, updated_at = datetime('now') WHERE id = ?`,
  ).run(enabled ? 1 : 0, id);

  audit(db, {
    entityType: 'ConversationFlow',
    entityId: id,
    action: enabled ? 'conversation_flow_enabled' : 'conversation_flow_disabled',
    actorId: adminId,
    newValues: { isEnabled: enabled },
  });

  return getConversationFlow(db, id);
}

/** @param {{ prompt: string; response: string }} step */
export function formatFlowStepMessage(step) {
  const prompt = (step.prompt ?? '').trim();
  const response = (step.response ?? '').trim();
  if (prompt && prompt !== response) {
    return `${prompt}\n\n${response}`;
  }
  return response;
}
