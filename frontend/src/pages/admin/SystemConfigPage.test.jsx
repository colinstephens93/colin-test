import { describe, it, expect } from 'vitest';
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Route, Routes } from 'react-router-dom';
import Typography from '@mui/material/Typography';
import SystemConfigPage from './SystemConfigPage.jsx';
import { renderWithProviders } from '../../test/renderWithProviders.jsx';
import { SYSTEM_CONFIG } from '../../graphql/users.js';

const ADMIN_AUTH = {
  isAuthenticated: true,
  token: 'tok',
  user: {
    role: 'admin',
    email: 'a@test.com',
    sub: 'a1',
    auth_method: 'password',
  },
};

const USER_AUTH = {
  isAuthenticated: true,
  token: 'tok-u',
  user: {
    role: 'user',
    email: 'u@test.com',
    sub: 'u1',
    auth_method: 'password',
  },
};

function Harness() {
  return (
    <Routes>
      <Route path="/admin/system-config" element={<SystemConfigPage />} />
      <Route path="/" element={<Typography>Home shortcut</Typography>} />
    </Routes>
  );
}

describe('SystemConfigPage', () => {
  it('redirects non-admin users', async () => {
    renderWithProviders(<Harness />, {
      preloadedState: { auth: USER_AUTH },
      initialEntries: ['/admin/system-config'],
    });
    await waitFor(() => {
      expect(screen.getByText('Home shortcut')).toBeInTheDocument();
    });
  });

  it('shows sole-method warning when SSO-only selected', async () => {
    const user = userEvent.setup();
    renderWithProviders(<Harness />, {
      preloadedState: { auth: ADMIN_AUTH },
      mocks: [
        {
          request: { query: SYSTEM_CONFIG },
          result: {
            data: {
              systemConfig: {
                lockoutThreshold: 5,
                ssoMode: 'DISABLED',
                cognitoUserPoolId: null,
                cognitoClientId: null,
                cognitoDomain: null,
                updatedAt: '2026-01-01T00:00:00Z',
              },
            },
          },
        },
      ],
      initialEntries: ['/admin/system-config'],
    });

    await waitFor(() => {
      expect(screen.getByLabelText(/sso mode/i)).toBeInTheDocument();
    });

    await user.click(screen.getByLabelText(/sso mode/i));
    await user.click(screen.getByRole('option', { name: /sso only/i }));

    expect(
      screen.getByText(/disables username and password login/i),
    ).toBeInTheDocument();
  });
});
