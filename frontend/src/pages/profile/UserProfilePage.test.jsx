import { describe, it, expect } from 'vitest';
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import UserProfilePage from './UserProfilePage.jsx';
import { renderWithProviders } from '../../test/renderWithProviders.jsx';
import { UPDATE_MY_PROFILE, USER } from '../../graphql/users.js';

const USER_AUTH = {
  isAuthenticated: true,
  token: 'tok',
  user: {
    role: 'user',
    email: 'u@test.com',
    sub: 'u1',
    auth_method: 'password',
  },
};

describe('UserProfilePage', () => {
  it('loads profile and saves changes', async () => {
    const user = userEvent.setup();
    const mocks = [
      {
        request: { query: USER, variables: { id: 'u1' } },
        result: {
          data: {
            user: {
              id: 'u1',
              email: 'u@test.com',
              name: 'Test User',
              role: 'USER',
              status: 'ACTIVE',
              timezone: 'UTC',
              lockedAt: null,
              forceResetAt: null,
              failedLoginCount: 0,
              hasPassword: true,
              createdAt: '2026-01-01T00:00:00Z',
              updatedAt: '2026-01-01T00:00:00Z',
            },
          },
        },
      },
      {
        request: {
          query: UPDATE_MY_PROFILE,
          variables: { input: { name: 'Updated Name', timezone: 'UTC' } },
        },
        result: {
          data: {
            updateMyProfile: {
              id: 'u1',
              email: 'u@test.com',
              name: 'Updated Name',
              role: 'USER',
              status: 'ACTIVE',
              timezone: 'UTC',
              lockedAt: null,
              forceResetAt: null,
              failedLoginCount: 0,
              hasPassword: true,
              createdAt: '2026-01-01T00:00:00Z',
              updatedAt: '2026-01-02T00:00:00Z',
            },
          },
        },
      },
    ];

    renderWithProviders(<UserProfilePage />, {
      preloadedState: { auth: USER_AUTH },
      mocks,
    });

    await waitFor(() => {
      expect(screen.getByDisplayValue('Test User')).toBeInTheDocument();
    });

    await user.clear(screen.getByLabelText(/display name/i));
    await user.type(screen.getByLabelText(/display name/i), 'Updated Name');
    await user.click(screen.getByRole('button', { name: /save profile/i }));

    await waitFor(() => {
      expect(screen.getByText(/profile saved/i)).toBeInTheDocument();
    });
  });
});
