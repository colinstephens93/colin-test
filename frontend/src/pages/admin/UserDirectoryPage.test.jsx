import { describe, it, expect } from 'vitest';
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Route, Routes } from 'react-router-dom';
import Typography from '@mui/material/Typography';
import UserDirectoryPage from './UserDirectoryPage.jsx';
import { renderWithProviders } from '../../test/renderWithProviders.jsx';
import { USERS } from '../../graphql/users.js';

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

const SAMPLE_USER = {
  id: 'u2',
  email: 'agent@test.com',
  name: 'Desk Agent',
  role: 'AGENT',
  status: 'ACTIVE',
  timezone: 'UTC',
  lockedAt: null,
  forceResetAt: null,
  failedLoginCount: 0,
  hasPassword: true,
  createdAt: '2026-01-01T00:00:00Z',
  updatedAt: '2026-01-01T00:00:00Z',
};

const USERS_RESULT = {
  data: {
    users: {
      totalCount: 1,
      page: 1,
      pageSize: 20,
      items: [SAMPLE_USER],
    },
  },
};

function directoryMocks() {
  return [
    {
      request: {
        query: USERS,
        variables: { page: { page: 1, pageSize: 20 } },
      },
      maxUsageCount: 3,
      result: USERS_RESULT,
    },
    {
      request: {
        query: USERS,
        variables: {
          filter: { role: 'ADMIN', status: 'ACTIVE' },
          page: { page: 1, pageSize: 1 },
        },
      },
      maxUsageCount: 3,
      result: USERS_RESULT,
    },
  ];
}

function Harness() {
  return (
    <Routes>
      <Route path="/admin/users" element={<UserDirectoryPage />} />
      <Route path="/" element={<Typography>Home shortcut</Typography>} />
    </Routes>
  );
}

describe('UserDirectoryPage', () => {
  it('redirects non-admin users', async () => {
    renderWithProviders(<Harness />, {
      preloadedState: { auth: USER_AUTH },
      initialEntries: ['/admin/users'],
    });
    await waitFor(() => {
      expect(screen.getByText('Home shortcut')).toBeInTheDocument();
    });
  });

  it('lists users for admins', async () => {
    renderWithProviders(<Harness />, {
      preloadedState: { auth: ADMIN_AUTH },
      mocks: directoryMocks(),
      initialEntries: ['/admin/users'],
    });
    await waitFor(() => {
      expect(screen.getByText('Desk Agent')).toBeInTheDocument();
    });
    expect(screen.getByText(/agent@test.com/i)).toBeInTheDocument();
  });

  it('opens create user dialog', async () => {
    const user = userEvent.setup();
    renderWithProviders(<Harness />, {
      preloadedState: { auth: ADMIN_AUTH },
      mocks: directoryMocks(),
      initialEntries: ['/admin/users'],
    });
    await waitFor(() => {
      expect(screen.getByRole('button', { name: /^create user$/i })).toBeInTheDocument();
    });
    await user.click(screen.getByRole('button', { name: /^create user$/i }));
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: /create user/i })).toBeInTheDocument();
  });
});
