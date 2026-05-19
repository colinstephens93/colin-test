import { createSlice } from '@reduxjs/toolkit';

const initialState = {
  directory: {
    items: [],
    totalCount: 0,
    page: 1,
    pageSize: 20,
  },
  filters: {
    search: '',
    role: '',
    status: '',
  },
  selectedUser: null,
  systemConfig: null,
  fieldErrors: {},
  loading: {
    directory: false,
    user: false,
    profile: false,
    config: false,
    mutation: false,
  },
  error: null,
  profileSaved: false,
};

const userSlice = createSlice({
  name: 'user',
  initialState,
  reducers: {
    setFilters(state, action) {
      state.filters = { ...state.filters, ...action.payload };
      state.directory.page = 1;
    },
    setDirectoryPage(state, action) {
      state.directory.page = action.payload;
    },
    setDirectoryPageSize(state, action) {
      state.directory.pageSize = action.payload;
      state.directory.page = 1;
    },
    setDirectory(state, action) {
      const { items, totalCount, page, pageSize } = action.payload;
      state.directory.items = items ?? [];
      state.directory.totalCount = totalCount ?? 0;
      state.directory.page = page ?? state.directory.page;
      state.directory.pageSize = pageSize ?? state.directory.pageSize;
    },
    setSelectedUser(state, action) {
      state.selectedUser = action.payload;
    },
    clearSelectedUser(state) {
      state.selectedUser = null;
      state.fieldErrors = {};
    },
    setSystemConfig(state, action) {
      state.systemConfig = action.payload;
    },
    setFieldErrors(state, action) {
      state.fieldErrors = action.payload ?? {};
    },
    setLoading(state, action) {
      state.loading = { ...state.loading, ...action.payload };
    },
    setError(state, action) {
      state.error = action.payload;
    },
    clearError(state) {
      state.error = null;
    },
    setProfileSaved(state, action) {
      state.profileSaved = action.payload;
    },
    resetUserState() {
      return initialState;
    },
  },
});

export const {
  setFilters,
  setDirectoryPage,
  setDirectoryPageSize,
  setDirectory,
  setSelectedUser,
  clearSelectedUser,
  setSystemConfig,
  setFieldErrors,
  setLoading,
  setError,
  clearError,
  setProfileSaved,
  resetUserState,
} = userSlice.actions;

export const selectUserFilters = (state) => state.user.filters;
export const selectDirectory = (state) => state.user.directory;
export const selectSelectedUser = (state) => state.user.selectedUser;
export const selectSystemConfig = (state) => state.user.systemConfig;
export const selectUserFieldErrors = (state) => state.user.fieldErrors;
export const selectUserLoading = (state) => state.user.loading;
export const selectUserError = (state) => state.user.error;
export const selectProfileSaved = (state) => state.user.profileSaved;

export default userSlice.reducer;
