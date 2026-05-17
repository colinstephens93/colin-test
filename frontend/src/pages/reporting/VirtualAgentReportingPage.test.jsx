import { describe, it, expect } from 'vitest';
import { screen, waitFor } from '@testing-library/react';
import { Route, Routes } from 'react-router-dom';
import Typography from '@mui/material/Typography';
import VirtualAgentReportingPage from './VirtualAgentReportingPage.jsx';
import { renderWithProviders } from '../../test/renderWithProviders.jsx';
import { VIRTUAL_AGENT_SESSION_REPORT } from '../../graphql/virtualAgent.js';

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
      <Route path="/reporting/virtual-agent" element={<VirtualAgentReportingPage />} />
      <Route path="/" element={<Typography>Home shortcut</Typography>} />
    </Routes>
  );
}

describe('VirtualAgentReportingPage', () => {
  it('redirects non-admin users', async () => {
    renderWithProviders(<Harness />, {
      preloadedState: { auth: USER_AUTH },
      initialEntries: ['/reporting/virtual-agent'],
    });
    await waitFor(() => {
      expect(screen.getByText('Home shortcut')).toBeInTheDocument();
    });
  });

  it('shows session metrics for admins', async () => {
    renderWithProviders(<Harness />, {
      preloadedState: { auth: ADMIN_AUTH },
      mocks: [
        {
          request: {
            query: VIRTUAL_AGENT_SESSION_REPORT,
            variables: { period: 'LAST_30_DAYS' },
          },
          result: {
            data: {
              virtualAgentSessions: {
                period: 'LAST_30_DAYS',
                totalSessions: 42,
                resolvedCount: 20,
                escalatedCount: 12,
                abandonedCount: 10,
                selfResolutionRate: 0.476,
              },
            },
          },
        },
      ],
      initialEntries: ['/reporting/virtual-agent'],
    });

    await waitFor(() => {
      expect(screen.getByText('42')).toBeInTheDocument();
    });
    expect(screen.getByText(/47\.6%/)).toBeInTheDocument();
  });
});
