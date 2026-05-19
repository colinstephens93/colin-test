import { useEffect, useState } from 'react';
import { useMutation, useQuery } from '@apollo/client/react';
import { useDispatch, useSelector } from 'react-redux';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import FormControl from '@mui/material/FormControl';
import InputLabel from '@mui/material/InputLabel';
import MenuItem from '@mui/material/MenuItem';
import Paper from '@mui/material/Paper';
import Select from '@mui/material/Select';
import Stack from '@mui/material/Stack';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';

import { UPDATE_MY_PROFILE, USER } from '../../graphql/users.js';
import { roleLabel, timezoneOptions } from '../../usersDisplay.js';
import { selectUser } from '../../store/authSlice.js';
import { setProfileSaved } from '../../store/userSlice.js';

export default function UserProfilePage() {
  const dispatch = useDispatch();
  const authUser = useSelector(selectUser);

  const [name, setName] = useState('');
  const [timezone, setTimezone] = useState('UTC');
  const [localError, setLocalError] = useState('');
  const [saved, setSaved] = useState(false);

  const { data, loading } = useQuery(USER, {
    skip: !authUser?.sub,
    variables: { id: authUser.sub },
  });

  const profile = data?.user;

  useEffect(() => {
    if (profile) {
      setName(profile.name ?? '');
      setTimezone(profile.timezone || 'UTC');
    }
  }, [profile]);

  const [updateProfile, { loading: saving }] = useMutation(UPDATE_MY_PROFILE, {
    onCompleted: (res) => {
      setSaved(true);
      dispatch(setProfileSaved(true));
      setLocalError('');
      const u = res.updateMyProfile;
      if (u) {
        setName(u.name);
        setTimezone(u.timezone || 'UTC');
      }
    },
    onError: (e) => {
      setLocalError(e.message ?? 'Could not save profile.');
      setSaved(false);
    },
  });

  async function handleSubmit(ev) {
    ev.preventDefault();
    setSaved(false);
    setLocalError('');
    await updateProfile({
      variables: {
        input: {
          name: name.trim(),
          timezone,
        },
      },
    });
  }

  const timezones = timezoneOptions();

  return (
    <Box sx={{ p: { xs: 2, md: 4 }, maxWidth: 560, mx: 'auto' }}>
      <Typography variant="h4" fontWeight={700} gutterBottom>
        My profile
      </Typography>
      <Typography variant="body2" color="text.secondary" sx={{ mb: 3 }}>
        Update your display name and timezone. Email and role changes require an administrator.
      </Typography>

      {saved ? (
        <Alert severity="success" sx={{ mb: 2 }} onClose={() => setSaved(false)}>
          Profile saved.
        </Alert>
      ) : null}
      {localError ? <Alert severity="error" sx={{ mb: 2 }}>{localError}</Alert> : null}

      <Paper component="form" variant="outlined" onSubmit={handleSubmit} sx={{ p: 3 }}>
        <Stack spacing={2}>
          <TextField
            label="Display name"
            value={name}
            onChange={(e) => setName(e.target.value)}
            required
            fullWidth
            disabled={loading && !profile}
          />

          <FormControl fullWidth disabled={loading && !profile}>
            <InputLabel id="tz-label">Timezone</InputLabel>
            <Select
              labelId="tz-label"
              label="Timezone"
              value={timezone}
              onChange={(e) => setTimezone(e.target.value)}
            >
              {timezones.map((tz) => (
                <MenuItem key={tz} value={tz}>
                  {tz}
                </MenuItem>
              ))}
            </Select>
          </FormControl>

          <TextField
            label="Email"
            value={profile?.email ?? authUser?.email ?? ''}
            fullWidth
            disabled
            helperText="Contact a Help Desk Admin to change your email."
          />

          <TextField
            label="Role"
            value={roleLabel(profile?.role ?? (authUser?.role?.toUpperCase() ?? ''))}
            fullWidth
            disabled
            helperText="Contact a Help Desk Admin to change your role."
          />

          <Button type="submit" variant="contained" disabled={saving || (loading && !profile)}>
            {saving ? 'Saving…' : 'Save profile'}
          </Button>
        </Stack>
      </Paper>
    </Box>
  );
}
