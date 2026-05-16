/**
 * Allocate PRB-0001 style numbers via problem_record_number_seq.
 */
export function reserveNextProblemPublicNumber(db) {
  const row = db
    .prepare(
      `UPDATE problem_record_number_seq
       SET next_seq = next_seq + 1
       WHERE id = 1
       RETURNING next_seq AS n`,
    )
    .get();
  if (row == null || row.n == null) {
    throw new Error('problem_record_number_seq row missing (id=1)');
  }
  return `PRB-${String(row.n).padStart(4, '0')}`;
}
