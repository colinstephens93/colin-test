import { randomUUID } from 'crypto';
import { audit } from '../auditContext.js';
import { dispatch, Events } from '../notificationDispatcher.js';
import { reserveNextProblemPublicNumber } from '../../db/problem-number.js';
import {
  isProblemReadOnlyStatus,
  problemStatusToGraphql,
} from '../../constants/problemStatuses.js';
import { ForbiddenError, NotFoundError, ValidationError } from '../../errors/index.js';
import { rebuildProblemFts } from './problemFtsSync.js';
import { searchProblemIds } from './problemSearchService.js';
import {
  assertCanEditProblem,
  assertCanMutateProblem,
  assertTransition,
  assertTransitionFields,
} from './problemStatusService.js';

const PROBLEM_COLUMNS = `
  p.id, p.public_number, p.title, p.description, p.category_id, p.status,
  p.creator_id, p.owner_id, p.root_cause, p.workaround, p.resolution_description,
  p.status_changed_at, p.status_changed_by, p.created_at, p.updated_at
`;

function loadUser(db, id) {
  if (!id) return null;
  return db.prepare('SELECT id, email, name FROM users WHERE id = ?').get(id);
}

function loadCategory(db, categoryId) {
  return db.prepare(
    'SELECT id, name, slug, is_active FROM ticket_category WHERE id = ?',
  ).get(categoryId);
}

function assertActiveCategory(db, categoryId) {
  const cat = loadCategory(db, categoryId);
  if (!cat || !cat.is_active) {
    throw new ValidationError('categoryId must reference an active ticket category');
  }
}

function loadProblemRow(db, id) {
  return db.prepare(`SELECT ${PROBLEM_COLUMNS} FROM problem_record p WHERE p.id = ?`).get(id);
}

function loadLinkedTickets(db, problemId) {
  return db.prepare(`
    SELECT t.id, t.public_number, t.title, ts.code AS status_code
    FROM ticket_problem tp
    INNER JOIN ticket t ON t.id = tp.ticket_id
    INNER JOIN ticket_status ts ON ts.id = t.status_id
    WHERE tp.problem_id = ?
    ORDER BY tp.linked_at DESC
  `).all(problemId);
}

export function mapProblemGraphql(db, row) {
  if (!row) return null;
  const category = loadCategory(db, row.category_id);
  const creator = loadUser(db, row.creator_id);
  const owner = loadUser(db, row.owner_id);
  const linkedTickets = loadLinkedTickets(db, row.id);

  return {
    id: row.id,
    publicNumber: row.public_number,
    title: row.title,
    description: row.description,
    status: problemStatusToGraphql(row.status),
    category: category
      ? {
        id: category.id,
        name: category.name,
        slug: category.slug,
        isActive: Boolean(category.is_active),
      }
      : { id: row.category_id, name: '', slug: null, isActive: false },
    creator: creator
      ? { id: creator.id, email: creator.email, name: creator.name }
      : { id: row.creator_id, email: '', name: '' },
    owner: owner
      ? { id: owner.id, email: owner.email, name: owner.name }
      : null,
    rootCause: row.root_cause,
    workaround: row.workaround,
    resolutionDescription: row.resolution_description,
    statusChangedAt: row.status_changed_at,
    linkedTickets: linkedTickets.map((t) => ({
      id: t.id,
      publicNumber: t.public_number,
      number: t.public_number,
      title: t.title,
      status: t.status_code,
    })),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export function getProblemRecord(db, id) {
  return mapProblemGraphql(db, loadProblemRow(db, id));
}

export function listProblemRecords(db, { search, filter, page } = {}) {
  const result = searchProblemIds(db, { search, filter, page });
  const items = result.ids
    .map((id) => mapProblemGraphql(db, loadProblemRow(db, id)))
    .filter(Boolean);
  return {
    items,
    totalCount: result.totalCount,
    page: result.page,
    pageSize: result.pageSize,
  };
}

export function createProblemRecord(db, actor, input) {
  assertCanMutateProblem(actor);
  if (!input.title?.trim() || !input.description?.trim() || !input.categoryId) {
    throw new ValidationError('title, description, and categoryId are required');
  }
  assertActiveCategory(db, input.categoryId);

  const id = randomUUID();
  let publicNumber;
  db.exec('BEGIN IMMEDIATE');
  try {
    publicNumber = reserveNextProblemPublicNumber(db);
    db.prepare(`
      INSERT INTO problem_record (
        id, public_number, title, description, category_id, status, creator_id
      ) VALUES (?, ?, ?, ?, ?, 'Open', ?)
    `).run(
      id,
      publicNumber,
      input.title.trim(),
      input.description.trim(),
      input.categoryId,
      actor.id,
    );
    db.exec('COMMIT');
  } catch (e) {
    db.exec('ROLLBACK');
    throw e;
  }

  rebuildProblemFts(db, id);
  audit(db, {
    entityType: 'ProblemRecord',
    entityId: id,
    action: 'problem_created',
    actorId: actor.id,
    previousValues: {},
    newValues: { publicNumber, title: input.title.trim() },
  });

  return getProblemRecord(db, id);
}

export function updateProblemRecord(db, actor, id, input) {
  assertCanMutateProblem(actor);
  const row = loadProblemRow(db, id);
  if (!row) throw new NotFoundError('Problem record not found');
  assertCanEditProblem(row);

  const title = input.title !== undefined ? input.title.trim() : row.title;
  const description = input.description !== undefined ? input.description.trim() : row.description;
  if (!title || !description) {
    throw new ValidationError('title and description cannot be empty');
  }

  db.prepare(`
    UPDATE problem_record
    SET title = ?, description = ?,
        workaround = COALESCE(?, workaround),
        root_cause = COALESCE(?, root_cause),
        updated_at = datetime('now')
    WHERE id = ?
  `).run(
    title,
    description,
    input.workaround !== undefined ? input.workaround : null,
    input.rootCause !== undefined ? input.rootCause : null,
    id,
  );

  rebuildProblemFts(db, id);
  audit(db, {
    entityType: 'ProblemRecord',
    entityId: id,
    action: 'problem_updated',
    actorId: actor.id,
    previousValues: { title: row.title },
    newValues: { title },
  });

  return getProblemRecord(db, id);
}

function applyStatusChange(db, id, toStatus, actorId, fields = {}) {
  db.prepare(`
    UPDATE problem_record
    SET status = ?,
        root_cause = COALESCE(?, root_cause),
        workaround = COALESCE(?, workaround),
        resolution_description = COALESCE(?, resolution_description),
        status_changed_at = datetime('now'),
        status_changed_by = ?,
        updated_at = datetime('now')
    WHERE id = ?
  `).run(
    toStatus,
    fields.rootCause ?? null,
    fields.workaround ?? null,
    fields.resolutionDescription ?? null,
    actorId,
    id,
  );
}

export function transitionProblemStatus(db, actor, id, toStatus, fields = {}) {
  assertCanMutateProblem(actor);
  const row = loadProblemRow(db, id);
  if (!row) throw new NotFoundError('Problem record not found');
  if (isProblemReadOnlyStatus(row.status)) {
    throw new ForbiddenError('Use reopenProblem for Resolved or Closed records');
  }

  assertTransition(row.status, toStatus);
  assertTransitionFields(toStatus, {
    rootCause: fields.rootCause ?? row.root_cause,
    resolutionDescription: fields.resolutionDescription ?? row.resolution_description,
  });

  const previousStatus = row.status;
  applyStatusChange(db, id, toStatus, actor.id, fields);

  audit(db, {
    entityType: 'ProblemRecord',
    entityId: id,
    action: 'problem_status_changed',
    actorId: actor.id,
    previousValues: { status: previousStatus },
    newValues: { status: toStatus },
  });

  if (toStatus === 'Resolved') {
    notifyProblemResolved(db, id, row.public_number);
  }

  return getProblemRecord(db, id);
}

export function reopenProblem(db, actor, id) {
  assertCanMutateProblem(actor);
  const row = loadProblemRow(db, id);
  if (!row) throw new NotFoundError('Problem record not found');
  if (!isProblemReadOnlyStatus(row.status)) {
    throw new ValidationError('Only Resolved or Closed problems can be reopened');
  }

  applyStatusChange(db, id, 'Open', actor.id, {});
  audit(db, {
    entityType: 'ProblemRecord',
    entityId: id,
    action: 'problem_reopened',
    actorId: actor.id,
    previousValues: { status: row.status },
    newValues: { status: 'Open' },
  });

  return getProblemRecord(db, id);
}

export function assignProblemOwner(db, adminId, problemId, agentId) {
  const agent = db.prepare(
    `SELECT id, role, status FROM users WHERE id = ?`,
  ).get(agentId);
  if (!agent || agent.status !== 'active' || agent.role !== 'agent') {
    throw new ValidationError('Owner must be an active service desk agent');
  }

  const row = loadProblemRow(db, problemId);
  if (!row) throw new NotFoundError('Problem record not found');

  db.prepare(`
    UPDATE problem_record SET owner_id = ?, updated_at = datetime('now') WHERE id = ?
  `).run(agentId, problemId);

  audit(db, {
    entityType: 'ProblemRecord',
    entityId: problemId,
    action: 'problem_owner_assigned',
    actorId: adminId,
    previousValues: { ownerId: row.owner_id },
    newValues: { ownerId: agentId },
  });

  dispatch(Events.PROBLEM_ASSIGNED, {
    problemId,
    publicNumber: row.public_number,
    ownerId: agentId,
  });

  return getProblemRecord(db, problemId);
}

function notifyProblemResolved(db, problemId, publicNumber) {
  const tickets = db.prepare(`
    SELECT t.id, t.submitter_ref, t.assigned_to
    FROM ticket_problem tp
    INNER JOIN ticket t ON t.id = tp.ticket_id
    WHERE tp.problem_id = ?
  `).all(problemId);

  dispatch(Events.PROBLEM_RESOLVED, {
    problemId,
    publicNumber,
    tickets: tickets.map((t) => ({
      ticketId: t.id,
      submitterId: t.submitter_ref,
      assignedTo: t.assigned_to,
    })),
  });
}

export function linkTicketToProblem(db, actor, problemId, ticketId) {
  assertCanMutateProblem(actor);
  const problem = loadProblemRow(db, problemId);
  if (!problem) throw new NotFoundError('Problem record not found');

  const ticket = db.prepare(
    'SELECT id, public_number, submitter_ref, assigned_to FROM ticket WHERE id = ?',
  ).get(ticketId);
  if (!ticket) throw new NotFoundError('Ticket not found');

  const linkId = randomUUID();
  try {
    db.prepare(`
      INSERT INTO ticket_problem (id, ticket_id, problem_id, linked_by_user_id)
      VALUES (?, ?, ?, ?)
    `).run(linkId, ticketId, problemId, actor.id);
  } catch (e) {
    if (String(e.message).includes('UNIQUE')) {
      throw new ValidationError('Ticket is already linked to this problem');
    }
    throw e;
  }

  audit(db, {
    entityType: 'ProblemRecord',
    entityId: problemId,
    action: 'problem_ticket_linked',
    actorId: actor.id,
    previousValues: {},
    newValues: { ticketId, ticketPublicNumber: ticket.public_number },
  });

  dispatch(Events.PROBLEM_LINKED_TO_TICKET, {
    problemId,
    problemNumber: problem.public_number,
    ticketId,
    ticketPublicNumber: ticket.public_number,
    submitterId: ticket.submitter_ref,
    assignedTo: ticket.assigned_to,
  });

  return getProblemRecord(db, problemId);
}

export function unlinkTicketFromProblem(db, actor, problemId, ticketId) {
  assertCanMutateProblem(actor);
  const problem = loadProblemRow(db, problemId);
  if (!problem) throw new NotFoundError('Problem record not found');

  const info = db.prepare(
    'DELETE FROM ticket_problem WHERE problem_id = ? AND ticket_id = ?',
  ).run(problemId, ticketId);
  if (!info.changes) throw new NotFoundError('Ticket link not found');

  audit(db, {
    entityType: 'ProblemRecord',
    entityId: problemId,
    action: 'problem_ticket_unlinked',
    actorId: actor.id,
    previousValues: { ticketId },
    newValues: {},
  });

  return getProblemRecord(db, problemId);
}

export function mapTicketProblemLinksForGraphql(db, ticketId) {
  return db.prepare(`
    SELECT p.id, p.public_number, p.title, p.status, p.workaround
    FROM ticket_problem tp
    INNER JOIN problem_record p ON p.id = tp.problem_id
    WHERE tp.ticket_id = ?
    ORDER BY tp.linked_at DESC
  `).all(ticketId).map((r) => ({
    id: r.id,
    number: r.public_number,
    publicNumber: r.public_number,
    title: r.title,
    status: problemStatusToGraphql(r.status),
    workaround: r.workaround,
  }));
}
