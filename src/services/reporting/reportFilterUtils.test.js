import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  normalizeReportFilters,
  priorityFromGraphql,
  resolveReportWindow,
} from './reportFilterUtils.js';
import { ValidationError } from '../../errors/index.js';

describe('reportFilterUtils', () => {
  it('resolveReportWindow defaults to last 30 days with daily buckets', () => {
    const w = resolveReportWindow({});
    assert.equal(w.bucketMode, 'day');
    assert.ok(w.startIso);
    assert.ok(w.endIso);
  });

  it('uses weekly buckets for 90 day window', () => {
    const w = resolveReportWindow({ period: 'LAST_90_DAYS' });
    assert.equal(w.bucketMode, 'week');
  });

  it('CUSTOM requires both dates', () => {
    assert.throws(
      () => resolveReportWindow({ period: 'CUSTOM' }),
      ValidationError,
    );
  });

  it('maps GraphQL priority to DB code', () => {
    assert.equal(priorityFromGraphql('HIGH'), 'HIGH');
  });

  it('normalizeReportFilters applies priority filter', () => {
    const w = normalizeReportFilters({ priority: 'LOW', dateRangePreset: 'LAST_7_DAYS' });
    assert.equal(w.priorityCode, 'LOW');
    assert.equal(w.bucketMode, 'day');
  });
});
