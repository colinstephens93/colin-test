export const VA_OUTCOME_RESOLVED = 'resolved';
export const VA_OUTCOME_ESCALATED = 'escalated';
export const VA_OUTCOME_ABANDONED = 'abandoned';

export function virtualAgentOutcomeToGraphql(code) {
  if (!code) return null;
  const map = {
    resolved: 'RESOLVED',
    escalated: 'ESCALATED',
    abandoned: 'ABANDONED',
  };
  return map[code] ?? null;
}

export function virtualAgentOutcomeFromGraphql(gql) {
  const map = {
    RESOLVED: VA_OUTCOME_RESOLVED,
    ESCALATED: VA_OUTCOME_ESCALATED,
    ABANDONED: VA_OUTCOME_ABANDONED,
  };
  return map[gql] ?? null;
}

export const VIRTUAL_AGENT_SYSTEM_DISCLAIMER =
  'You are chatting with an automated virtual agent (not a human). You may submit a ticket at any time if you need further help.';
