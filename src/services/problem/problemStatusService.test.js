import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  assertTransition,
  assertTransitionFields,
} from './problemStatusService.js';

describe('problemStatusService', () => {
  it('allows open to under investigation', () => {
    assert.doesNotThrow(() => assertTransition('Open', 'Under Investigation'));
  });

  it('requires root cause for known error', () => {
    assert.throws(
      () => assertTransitionFields('Known Error', { rootCause: '' }),
    );
  });

  it('requires resolution for resolved', () => {
    assert.throws(
      () => assertTransitionFields('Resolved', { resolutionDescription: '  ' }),
    );
  });
});
