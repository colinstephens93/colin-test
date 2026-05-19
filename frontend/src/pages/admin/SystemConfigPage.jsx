import { useEffect, useState } from 'react';
import { Navigate } from 'react-router-dom';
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

import { SYSTEM_CONFIG, UPDATE_SYSTEM_CONFIG } from '../../graphql/users.js';
import { SSO_MODE_OPTIONS } from '../../usersDisplay.js';
import { selectRole } from '../../store/authSlice.js';
import { setError, setSystemConfig } from '../../store/userSlice.js';

export default function SystemConfigPage() {
  const dispatch = useDispatch();
  const role = useSelector(selectRole);
  const isAdmin = role === 'admin';

  const [lockoutThreshold, setLockoutThreshold] = useState('5');
  const [ssoMode, setSsoMode] = useState('DISABLED');
  const [cognitoUserPoolId, setCognitoUserPoolId] = useState('');
  const [cognitoClientId, setCognitoClientId] = useState('');
  const [cognitoDomain, setCognitoDomain] = useState('');
  const [localError, setLocalError] = useState('');
  const [saved, setSaved] = useState(false);

  const { data, loading, refetch } = useQuery(SYSTEM_CONFIG, { skip: !isAdmin });

  useEffect(() => {
    const cfg = data?.systemConfig;
    if (!cfg) return;
    dispatch(setSystemConfig(cfg));
    setLockoutThreshold(String(cfg.lockoutThreshold ?? 5));
    setSsoMode(cfg.ssoMode ?? 'DISABLED');
    setCognitoUserPoolId(cfg.cognitoUserPoolId ?? '');
    setCognitoClientId(cfg.cognitoClientId ?? '');
    setCognitoDomain(cfg.cognitoDomain ?? '');
  }, [data, dispatch]);

  const [updateConfig, { loading: saving }] = useMutation(UPDATE_SYSTEM_CONFIG, {
    onCompleted: (res) => {
      setSaved(true);
      setLocalError('');
      dispatch(setSystemConfig(res.updateSystemConfig));
      refetch();
    },
    onError: (e) => {
      const msg = e.message ?? 'Could not save configuration.';
      setLocalError(msg);
      dispatch(setError(msg));
    },
  });

  if (!isAdmin) {
    return <Navigate to="/" replace />;
  }

  const cognitoRequired = ssoMode !== 'DISABLED';

  async function handleSubmit(ev) {
    ev.preventDefault();
    setLocalError('');
    setSaved(false);

    const threshold = parseInt(lockoutThreshold, 10);
    if (!Number.isFinite(threshold) || threshold < 1) {
      setLocalError('Lockout threshold must be at least 1.');
      return;
    }

    if (cognitoRequired) {
      if (!cognitoUserPoolId.trim() || !cognitoClientId.trim() || !cognitoDomain.trim()) {
        setLocalError('All Cognito fields are required when SSO is enabled.');
        return;
      }
    }

    await updateConfig({
      variables: {
        input: {
          lockoutThreshold: threshold,
          ssoMode,
          cognitoUserPoolId: cognitoRequired ? cognitoUserPoolId.trim() : null,
          cognitoClientId: cognitoRequired ? cognitoClientId.trim() : null,
          cognitoDomain: cognitoRequired ? cognitoDomain.trim() : null,
        },
      },
    });
  }

  return (
    <Box sx={{ p: { xs: 2, md: 4 }, maxWidth: 640, mx: 'auto' }}>
      <Typography variant="h4" fontWeight={700} gutterBottom>
        System &amp; SSO settings
      </Typography>
      <Typography variant="body2" color="text.secondary" sx={{ mb: 3 }}>
        Configure account lockout and Amazon Cognito single sign-on.
      </Typography>

      {ssoMode === 'SOLE_METHOD' ? (
        <Alert severity="warning" sx={{ mb: 2 }}>
          SSO-only mode disables username and password login for all users. Ensure Cognito is
          configured before saving.
        </Alert>
      ) : null}

      {saved ? (
        <Alert severity="success" sx={{ mb: 2 }} onClose={() => setSaved(false)}>
          Settings saved.
        </Alert>
      ) : null}
      {localError ? <Alert severity="error" sx={{ mb: 2 }}>{localError}</Alert> : null}

      <Paper component="form" variant="outlined" onSubmit={handleSubmit} sx={{ p: 3 }}>
        <Stack spacing={2}>
          <TextField
            label="Account lockout threshold"
            type="number"
            inputProps={{ min: 1 }}
            value={lockoutThreshold}
            onChange={(e) => setLockoutThreshold(e.target.value)}
            helperText="Failed login attempts before an account is locked."
            fullWidth
            disabled={loading}
          />

          <FormControl fullWidth disabled={loading}>
            <InputLabel id="sso-mode-label">SSO mode</InputLabel>
            <Select
              labelId="sso-mode-label"
              label="SSO mode"
              value={ssoMode}
              onChange={(e) => setSsoMode(e.target.value)}
            >
              {SSO_MODE_OPTIONS.map((opt) => (
                <MenuItem key={opt.value} value={opt.value}>
                  {opt.label}
                </MenuItem>
              ))}
            </Select>
          </FormControl>

          {cognitoRequired ? (
            <>
              <TextField
                label="Cognito User Pool ID"
                value={cognitoUserPoolId}
                onChange={(e) => setCognitoUserPoolId(e.target.value)}
                required
                fullWidth
              />
              <TextField
                label="Cognito Client ID"
                value={cognitoClientId}
                onChange={(e) => setCognitoClientId(e.target.value)}
                required
                fullWidth
              />
              <TextField
                label="Cognito domain"
                value={cognitoDomain}
                onChange={(e) => setCognitoDomain(e.target.value)}
                required
                fullWidth
                helperText="Hosted UI domain for OAuth redirects."
              />
            </>
          ) : null}

          <Button type="submit" variant="contained" disabled={saving || loading}>
            {saving ? 'Saving…' : 'Save settings'}
          </Button>
        </Stack>
      </Paper>
    </Box>
  );
}
