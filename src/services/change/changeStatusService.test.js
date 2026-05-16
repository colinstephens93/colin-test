import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  assertCanEditChange,
  assertTransition,
  submitTargetStatus,
} from './changeStatusService.js';

describe('changeStatusService', () => {
  it('submitTargetStatus maps types', () => {
    assert.equal(submitTargetStatus('standard'), 'Approved');
    assert.equal(submitTargetStatus('normal'), 'Under Review');
  });

  it('allows draft to approved for standard path', () => {
    assert.doesNotThrow(() => assertTransition('Draft', 'Approved'));
  });

  it('requestor can edit draft', () => {
    const row = { status: 'Draft', requestor_id: 'u1' };
    assert.doesNotThrow(() => assertCanEditChange(row, { id: 'u1', role: 'agent' }));
  });

  it('blocks non-requestor draft edit', () => {
    const row = { status: 'Draft', requestor_id: 'u1' };
    assert.throws(() => assertCanEditChange(row, { id: 'u2', role: 'agent' }));
  });
});
