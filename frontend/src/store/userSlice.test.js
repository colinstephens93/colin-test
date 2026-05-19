import { describe, it, expect } from 'vitest';
import userReducer, {
  setDirectory,
  setFilters,
  setDirectoryPage,
  selectDirectory,
  selectUserFilters,
} from './userSlice.js';

describe('userSlice', () => {
  it('updates filters and resets page', () => {
    const state = userReducer(undefined, setFilters({ search: 'ada' }));
    expect(selectUserFilters({ user: state }).search).toBe('ada');
    expect(selectDirectory({ user: state }).page).toBe(1);
  });

  it('stores directory results', () => {
    const state = userReducer(
      undefined,
      setDirectory({
        items: [{ id: 'u1' }],
        totalCount: 1,
        page: 2,
        pageSize: 20,
      }),
    );
    const dir = selectDirectory({ user: state });
    expect(dir.items).toHaveLength(1);
    expect(dir.totalCount).toBe(1);
    expect(dir.page).toBe(2);
  });

  it('changes page', () => {
    const state = userReducer(undefined, setDirectoryPage(3));
    expect(selectDirectory({ user: state }).page).toBe(3);
  });
});
