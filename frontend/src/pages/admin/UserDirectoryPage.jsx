import { useEffect, useState } from 'react';
import { Navigate } from 'react-router-dom';
import { useMutation, useQuery } from '@apollo/client/react';
import { useDispatch, useSelector } from 'react-redux';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Chip from '@mui/material/Chip';
import FormControl from '@mui/material/FormControl';
import InputLabel from '@mui/material/InputLabel';
import MenuItem from '@mui/material/MenuItem';
import Paper from '@mui/material/Paper';
import TableContainer from '@mui/material/TableContainer';
import Select from '@mui/material/Select';
import Stack from '@mui/material/Stack';
import Table from '@mui/material/Table';
import TableBody from '@mui/material/TableBody';
import TableCell from '@mui/material/TableCell';
import TableHead from '@mui/material/TableHead';
import TablePagination from '@mui/material/TablePagination';
import TableRow from '@mui/material/TableRow';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';

import UserEditorForm from '../../components/users/UserEditorForm.jsx';
import {
  DEACTIVATE_USER,
  FORCE_PASSWORD_RESET,
  REACTIVATE_USER,
  UNLOCK_USER,
  USERS,
} from '../../graphql/users.js';
import { roleLabel, ROLE_FILTER_OPTIONS, STATUS_FILTER_OPTIONS, statusLabel } from '../../usersDisplay.js';
import { selectRole } from '../../store/authSlice.js';
import {
  selectDirectory,
  selectUserError,
  selectUserFilters,
  setDirectory,
  setDirectoryPage,
  setDirectoryPageSize,
  setError,
  setFilters,
  setLoading,
  setSelectedUser,
} from '../../store/userSlice.js';

export default function UserDirectoryPage() {
  const dispatch = useDispatch();
  const role = useSelector(selectRole);
  const filters = useSelector(selectUserFilters);
  const directory = useSelector(selectDirectory);
  const storeError = useSelector(selectUserError);

  const [editorOpen, setEditorOpen] = useState(false);
  const [editingUser, setEditingUser] = useState(null);
  const [searchInput, setSearchInput] = useState(filters.search);

  const isAdmin = role === 'admin';

  const queryFilter = {};
  if (filters.search) queryFilter.search = filters.search;
  if (filters.role) queryFilter.role = filters.role;
  if (filters.status) queryFilter.status = filters.status;

  const { data, loading, refetch } = useQuery(USERS, {
    skip: !isAdmin,
    variables: {
      ...(Object.keys(queryFilter).length > 0 ? { filter: queryFilter } : {}),
      page: { page: directory.page, pageSize: directory.pageSize },
    },
    fetchPolicy: 'network-only',
  });

  const { data: adminCountData } = useQuery(USERS, {
    skip: !isAdmin,
    variables: {
      filter: { role: 'ADMIN', status: 'ACTIVE' },
      page: { page: 1, pageSize: 1 },
    },
    fetchPolicy: 'cache-first',
  });

  useEffect(() => {
    dispatch(setLoading({ directory: loading }));
  }, [loading, dispatch]);

  useEffect(() => {
    if (data?.users) {
      dispatch(setDirectory(data.users));
    }
  }, [data, dispatch]);

  const [deactivateUser] = useMutation(DEACTIVATE_USER, {
    onCompleted: () => refetch(),
    onError: (e) => dispatch(setError(e.message)),
  });

  const [reactivateUser] = useMutation(REACTIVATE_USER, {
    onCompleted: () => refetch(),
    onError: (e) => dispatch(setError(e.message)),
  });

  const [forcePasswordReset] = useMutation(FORCE_PASSWORD_RESET, {
    onCompleted: () => refetch(),
    onError: (e) => dispatch(setError(e.message)),
  });

  const [unlockUser] = useMutation(UNLOCK_USER, {
    onCompleted: () => refetch(),
    onError: (e) => dispatch(setError(e.message)),
  });

  const items = directory.items;
  const activeAdminCount = adminCountData?.users?.totalCount ?? 0;

  if (!isAdmin) {
    return <Navigate to="/" replace />;
  }

  function applySearch() {
    dispatch(setFilters({ search: searchInput.trim() }));
  }

  function openCreate() {
    setEditingUser(null);
    dispatch(setSelectedUser(null));
    setEditorOpen(true);
  }

  function openEdit(user) {
    setEditingUser(user);
    dispatch(setSelectedUser(user));
    setEditorOpen(true);
  }

  function closeEditor() {
    setEditorOpen(false);
    setEditingUser(null);
  }

  async function handleDeactivate(user) {
    if (!window.confirm(`Deactivate ${user.name}? They will not be able to sign in.`)) return;
    dispatch(setError(null));
    await deactivateUser({ variables: { id: user.id } });
  }

  async function handleReactivate(user) {
    dispatch(setError(null));
    await reactivateUser({ variables: { id: user.id } });
  }

  async function handleForceReset(user) {
    if (!window.confirm(`Force password reset for ${user.name}?`)) return;
    dispatch(setError(null));
    await forcePasswordReset({ variables: { id: user.id } });
  }

  async function handleUnlock(user) {
    dispatch(setError(null));
    await unlockUser({ variables: { id: user.id } });
  }

  function isSoleActiveAdmin(user) {
    return user.role === 'ADMIN' && user.status === 'ACTIVE' && activeAdminCount <= 1;
  }

  return (
    <Box sx={{ p: { xs: 2, md: 4 }, maxWidth: 1100, mx: 'auto' }}>
      <Typography variant="h4" fontWeight={700} gutterBottom>
        User directory
      </Typography>
      <Typography variant="body2" color="text.secondary" sx={{ mb: 3 }}>
        Manage accounts, roles, and access. Accounts are never permanently deleted.
      </Typography>

      {storeError ? (
        <Alert severity="error" sx={{ mb: 2 }} onClose={() => dispatch(setError(null))}>
          {storeError}
        </Alert>
      ) : null}

      <Stack direction={{ xs: 'column', md: 'row' }} spacing={2} sx={{ mb: 2 }} useFlexGap>
        <TextField
          label="Search name or email"
          value={searchInput}
          onChange={(e) => setSearchInput(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') applySearch();
          }}
          size="small"
          sx={{ minWidth: 220 }}
        />
        <Button variant="outlined" onClick={applySearch}>
          Search
        </Button>
        <FormControl size="small" sx={{ minWidth: 160 }}>
          <InputLabel id="filter-role">Role</InputLabel>
          <Select
            labelId="filter-role"
            label="Role"
            value={filters.role}
            onChange={(e) => dispatch(setFilters({ role: e.target.value }))}
          >
            {ROLE_FILTER_OPTIONS.map((opt) => (
              <MenuItem key={opt.value || 'all'} value={opt.value}>
                {opt.label}
              </MenuItem>
            ))}
          </Select>
        </FormControl>
        <FormControl size="small" sx={{ minWidth: 160 }}>
          <InputLabel id="filter-status">Status</InputLabel>
          <Select
            labelId="filter-status"
            label="Status"
            value={filters.status}
            onChange={(e) => dispatch(setFilters({ status: e.target.value }))}
          >
            {STATUS_FILTER_OPTIONS.map((opt) => (
              <MenuItem key={opt.value || 'all'} value={opt.value}>
                {opt.label}
              </MenuItem>
            ))}
          </Select>
        </FormControl>
        <Box sx={{ flex: 1 }} />
        <Button variant="contained" onClick={openCreate}>
          Create user
        </Button>
      </Stack>

      <Paper variant="outlined">
        <TableContainer>
        <Table size="small">
          <TableHead>
            <TableRow>
              <TableCell>Name</TableCell>
              <TableCell>Email</TableCell>
              <TableCell>Role</TableCell>
              <TableCell>Status</TableCell>
              <TableCell align="right">Actions</TableCell>
            </TableRow>
          </TableHead>
          <TableBody>
            {items.length === 0 && !loading ? (
              <TableRow>
                <TableCell colSpan={5}>
                  <Typography variant="body2" color="text.secondary">
                    No users match your filters.
                  </Typography>
                </TableCell>
              </TableRow>
            ) : (
              items.map((user) => (
                <TableRow key={user.id}>
                  <TableCell>{user.name}</TableCell>
                  <TableCell>{user.email}</TableCell>
                  <TableCell>{roleLabel(user.role)}</TableCell>
                  <TableCell>
                    <Stack direction="row" spacing={0.5} useFlexGap sx={{ flexWrap: 'wrap' }}>
                      <Chip
                        size="small"
                        label={statusLabel(user.status)}
                        color={user.status === 'ACTIVE' ? 'success' : 'default'}
                      />
                      {user.lockedAt ? (
                        <Chip size="small" label="Locked" color="warning" variant="outlined" />
                      ) : null}
                    </Stack>
                  </TableCell>
                  <TableCell align="right">
                    <Stack direction="row" spacing={0.5} useFlexGap sx={{ justifyContent: 'flex-end', flexWrap: 'wrap' }}>
                      <Button size="small" onClick={() => openEdit(user)}>
                        Edit
                      </Button>
                      {user.status === 'ACTIVE' ? (
                        <Button
                          size="small"
                          color="warning"
                          disabled={isSoleActiveAdmin(user)}
                          onClick={() => handleDeactivate(user)}
                        >
                          Deactivate
                        </Button>
                      ) : (
                        <Button size="small" onClick={() => handleReactivate(user)}>
                          Reactivate
                        </Button>
                      )}
                      <Button size="small" onClick={() => handleForceReset(user)}>
                        Reset password
                      </Button>
                      {user.lockedAt ? (
                        <Button size="small" onClick={() => handleUnlock(user)}>
                          Unlock
                        </Button>
                      ) : null}
                    </Stack>
                  </TableCell>
                </TableRow>
              ))
            )}
          </TableBody>
        </Table>
        </TableContainer>
        <TablePagination
          count={directory.totalCount}
          page={directory.page - 1}
          onPageChange={(_e, newPage) => dispatch(setDirectoryPage(newPage + 1))}
          rowsPerPage={directory.pageSize}
          onRowsPerPageChange={(e) => dispatch(setDirectoryPageSize(parseInt(e.target.value, 10)))}
          rowsPerPageOptions={[10, 20, 50]}
        />
      </Paper>

      <UserEditorForm
        open={editorOpen}
        onClose={closeEditor}
        editingUser={editingUser}
        activeAdminCount={activeAdminCount}
        onSaved={() => refetch()}
      />
    </Box>
  );
}
