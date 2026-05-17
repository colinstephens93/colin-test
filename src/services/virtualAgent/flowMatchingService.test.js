import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { matchConversationFlow } from './flowMatchingService.js';

describe('flowMatchingService', () => {
  const flows = [
    {
      id: 'f1',
      name: 'Password',
      intentKeywords: ['password', 'reset'],
      steps: [{ prompt: '', response: 'Reset steps' }],
      isEnabled: true,
    },
    {
      id: 'f2',
      name: 'VPN',
      intentKeywords: ['vpn'],
      steps: [{ prompt: '', response: 'VPN steps' }],
      isEnabled: true,
    },
  ];

  it('matches longest keyword first', () => {
    const hit = matchConversationFlow('I need to reset my password please', flows);
    assert.equal(hit?.id, 'f1');
  });

  it('returns null when no keyword matches', () => {
    assert.equal(matchConversationFlow('payroll question', flows), null);
  });
});
