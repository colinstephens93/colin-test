import { useEffect, useMemo, useState } from 'react';
import { useMutation } from '@apollo/client/react';
import { useDispatch, useSelector } from 'react-redux';
import Alert from '@mui/material/Alert';
import Button from '@mui/material/Button';
import Dialog from '@mui/material/Dialog';
import DialogActions from '@mui/material/DialogActions';
import DialogContent from '@mui/material/DialogContent';
import DialogTitle from '@mui/material/DialogTitle';
import FormControl from '@mui/material/FormControl';
import InputLabel from '@mui/material/InputLabel';
import MenuItem from '@mui/material/MenuItem';
import Select from '@mui/material/Select';
import Stack from '@mui/material/Stack';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';

import { CREATE_USER, UPDATE_USER } from '../../graphql/users.js';
import { ROLE_OPTIONS } from '../../usersDisplay.js';
import { selectUser } from '../../store/authSlice.js';
import { clearSelectedUser, setFieldErrors, setError } from '../../store/userSlice.js';

function mapGraphqlError(message) {
  const errors = {};
  if (!message) return errors;
  const lower = message.toLowerCase();
  if (lower.includes('email')) errors.email = message;
  if (lower.includes('name')) errors.name = message;
  if (lower.includes('role') || lower.includes('administrator')) errors.role = message;
  if (lower.includes('password')) errors.password = message;
  return errors;
}

export default function UserEditorForm({
  open,
  onClose,
  editingUser,
  activeAdminCount,
  onSaved,
}) {
  const dispatch = useDispatch();
  const currentUser = useSelector(selectUser);

  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [role, setRole] = useState('USER');
  const [password, setPassword] = useState('');
  const [localError, setLocalError] = useState('');

  const isSelf = editingUser && currentUser?.sub === editingUser.id;
  const isCreate = !editingUser;

  const isSoleActiveAdmin = useMemo(() => {
    if (!editingUser || editingUser.role !== 'ADMIN' || editingUser.status !== 'ACTIVE') {
      return false;
    }
    return activeAdminCount <= 1;
  }, [editingUser, activeAdminCount]);

  useEffect(() => {
    if (!open) return;
    setLocalError('');
    dispatch(setFieldErrors({}));
    if (editingUser) {
      setName(editingUser.name ?? '');
      setEmail(editingUser.email ?? '');
      setRole(editingUser.role ?? 'USER');
      setPassword('');
    } else {
      setName('');
      setEmail('');
      setRole('USER');
      setPassword('');
    }
  }, [open, editingUser, dispatch]);

  const [createUser, { loading: creating }] = useMutation(CREATE_USER, {
    onCompleted: () => {
      dispatch(clearSelectedUser());
      onSaved?.();
      onClose();
    },
    onError: (e) => {
      const msg = e.message ?? 'Could not create user.';
      setLocalError(msg);
      dispatch(setFieldErrors(mapGraphqlError(msg)));
    },
  });

  const [updateUser, { loading: updating }] = useMutation(UPDATE_USER, {
    onCompleted: () => {
      dispatch(clearSelectedUser());
      onSaved?.();
      onClose();
    },
    onError: (e) => {
      const msg = e.message ?? 'Could not update user.';
      setLocalError(msg);
      dispatch(setFieldErrors(mapGraphqlError(msg)));
    },
  });

  async function handleSubmit(ev) {
    ev.preventDefault();
    setLocalError('');
    dispatch(setError(null));
    dispatch(setFieldErrors({}));

    if (!name.trim()) {
      setLocalError('Name is required.');
      return;
    }
    if (isCreate && !email.trim()) {
      setLocalError('Email is required.');
      return;
    }

    if (isCreate) {
      await createUser({
        variables: {
          input: {
            name: name.trim(),
            email: email.trim(),
            role,
            password: password.trim() || undefined,
          },
        },
      });
      return;
    }

    const input = { name: name.trim() };
    if (!isSelf) {
      input.email = email.trim();
      if (!isSoleActiveAdmin) {
        input.role = role;
      }
    }

    await updateUser({
      variables: { id: editingUser.id, input },
    });
  }

  const saving = creating || updating;

  return (
    <Dialog open={open} onClose={onClose} maxWidth="sm" fullWidth>
      <form onSubmit={handleSubmit}>
        <DialogTitle>{isCreate ? 'Create user' : 'Edit user'}</DialogTitle>
        <DialogContent>
          <Stack spacing={2} sx={{ mt: 1 }}>
            {isSoleActiveAdmin ? (
              <Alert severity="info">
                This is the only active Help Desk Admin. Role downgrade and deactivation are
                disabled to preserve admin access.
              </Alert>
            ) : null}
            {isSelf && !isCreate ? (
              <Alert severity="info">
                You cannot change your own email or role here. Contact another administrator for
                those changes.
              </Alert>
            ) : null}
            {localError ? <Alert severity="error">{localError}</Alert> : null}

            <TextField
              label="Full name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              required
              fullWidth
            />

            <TextField
              label="Email"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required={isCreate}
              disabled={!isCreate && isSelf}
              fullWidth
              helperText={
                !isCreate && isSelf
                  ? 'Managed by an administrator'
                  : undefined
              }
            />

            <FormControl fullWidth disabled={!isCreate && (isSelf || isSoleActiveAdmin)}>
              <InputLabel id="user-role-label">Role</InputLabel>
              <Select
                labelId="user-role-label"
                label="Role"
                value={role}
                onChange={(e) => setRole(e.target.value)}
              >
                {ROLE_OPTIONS.map((opt) => (
                  <MenuItem key={opt.value} value={opt.value}>
                    {opt.label}
                  </MenuItem>
                ))}
              </Select>
            </FormControl>

            {isCreate ? (
              <TextField
                label="Initial password (optional)"
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                fullWidth
                helperText="Leave blank to require password reset on first login."
              />
            ) : null}

            {!isCreate && editingUser?.forceResetAt ? (
              <Typography variant="body2" color="warning.main">
                Password reset required on next login.
              </Typography>
            ) : null}
          </Stack>
        </DialogContent>
        <DialogActions>
          <Button variant="text" onClick={onClose} type="button">
            Cancel
          </Button>
          <Button type="submit" variant="contained" disabled={saving}>
            {saving ? 'Saving…' : isCreate ? 'Create' : 'Save'}
          </Button>
        </DialogActions>
      </form>
    </Dialog>
  );
}
