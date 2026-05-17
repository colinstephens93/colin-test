import { auditAiAction } from '../auditContext.js';
import { SYSTEM_AI_USER_ID } from '../../constants/systemUsers.js';
import { CLASSIFICATION_CONFIDENCE_THRESHOLD } from '../../constants/classificationConfig.js';
import { suggestTicketCategoryFromText } from './ticketClassificationService.js';
import { applyRouting } from '../routing/routingService.js';

/**
 * @param {import('node:sqlite').DatabaseSync} db
 * @param {string | null | undefined} priorityCode
 */
function priorityIdForCode(db, priorityCode) {
  if (!priorityCode) return null;
  const row = db.prepare('SELECT id FROM ticket_priority WHERE code = ? AND is_active = 1').get(priorityCode);
  return row?.id ?? null;
}

/**
 * Post-create classification + routing (WO #40). Non-fatal — logs and returns on failure.
 *
 * @param {import('node:sqlite').DatabaseSync} db write pool
 * @param {import('./llmClient.js').LLMClient} llmClient
 * @param {string} ticketId
 * @param {{ title: string, description?: string }} text
 */
export async function runPostCreateClassificationAndRouting(db, llmClient, ticketId, { title, description = '' }) {
  const ticket = db.prepare('SELECT id, category_id FROM ticket WHERE id = ?').get(ticketId);
  if (!ticket || ticket.category_id) return;

  try {
    const result = await suggestTicketCategoryFromText(llmClient, db, title, description);

    const suggestedPriorityId = priorityIdForCode(db, result.suggestedPriority);
    if (suggestedPriorityId != null || result.suggestedPriorityConfidence != null) {
      db.prepare(
        `UPDATE ticket
         SET ai_suggested_priority_id = ?,
             ai_suggested_priority_confidence = ?,
             updated_at = datetime('now')
         WHERE id = ?`,
      ).run(suggestedPriorityId, result.suggestedPriorityConfidence ?? null, ticketId);

      auditAiAction(db, {
        entityType: 'Ticket',
        entityId: ticketId,
        action: 'priority_suggested',
        actorId: SYSTEM_AI_USER_ID,
        newValues: {
          suggestedPriority: result.suggestedPriority ?? null,
          suggestedPriorityConfidence: result.suggestedPriorityConfidence ?? null,
        },
        aiConfidence: result.suggestedPriorityConfidence ?? null,
        aiFeature: 'classification',
      });
    }

    if (result.confidence < CLASSIFICATION_CONFIDENCE_THRESHOLD) {
      db.prepare(
        `UPDATE ticket SET needs_manual_triage = 1, updated_at = datetime('now') WHERE id = ?`,
      ).run(ticketId);

      auditAiAction(db, {
        entityType: 'Ticket',
        entityId: ticketId,
        action: 'classification_needs_triage',
        actorId: SYSTEM_AI_USER_ID,
        newValues: {
          categoryId: result.categoryId,
          categoryName: result.categoryName,
          confidence: result.confidence,
          threshold: CLASSIFICATION_CONFIDENCE_THRESHOLD,
        },
        aiConfidence: result.confidence,
        aiFeature: 'classification',
      });
      return;
    }

    db.prepare(
      `UPDATE ticket
       SET category_id = ?, needs_manual_triage = 0, updated_at = datetime('now')
       WHERE id = ?`,
    ).run(result.categoryId, ticketId);

    auditAiAction(db, {
      entityType: 'Ticket',
      entityId: ticketId,
      action: 'category_auto_assigned',
      actorId: SYSTEM_AI_USER_ID,
      previousValues: { categoryId: null },
      newValues: {
        categoryId: result.categoryId,
        categoryName: result.categoryName,
      },
      aiConfidence: result.confidence,
      aiFeature: 'classification',
    });

    applyRouting(db, ticketId, result.categoryId);
  } catch (err) {
    const msg =
      typeof err === 'object' && err !== null && 'message' in err
        ? String(/** @type {{ message?: unknown }} */ (err).message)
        : String(err);
    console.error(
      JSON.stringify({
        level: 'warn',
        msg: 'ticket_intake_classification_failed',
        ticketId,
        error: msg.slice(0, 500),
      }),
    );
  }
}
