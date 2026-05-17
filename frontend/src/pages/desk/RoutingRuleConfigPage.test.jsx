import { describe, it, expect, vi } from 'vitest';
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Route, Routes } from 'react-router-dom';
import Typography from '@mui/material/Typography';
import RoutingRuleConfigPage from './RoutingRuleConfigPage.jsx';
import { renderWithProviders } from '../../test/renderWithProviders.jsx';
import { AGENT_USERS, ROUTING_RULES } from '../../graphql/routing.js';
import { TICKET_CATEGORIES } from '../../graphql/tickets.js';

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

function routingMocks() {
  return [
    {
      request: { query: ROUTING_RULES },
      result: {
        data: {
          routingRules: [
            {
              id: 'rule-1',
              isEnabled: true,
              teamName: null,
              category: { id: 'cat-hw', name: 'Hardware' },
              assignee: { id: 'ag-1', name: 'Desk Agent', email: 'agent@test.com' },
            },
          ],
        },
      },
    },
    {
      request: { query: TICKET_CATEGORIES },
      result: {
        data: {
          ticketCategories: [
            { id: 'cat-hw', name: 'Hardware', slug: 'hw', isActive: true },
            { id: 'cat-sw', name: 'Software', slug: 'sw', isActive: true },
          ],
        },
      },
    },
    {
      request: { query: AGENT_USERS },
      result: {
        data: {
          users: {
            items: [{ id: 'ag-1', name: 'Desk Agent', email: 'agent@test.com' }],
          },
        },
      },
    },
  ];
}

function Harness() {
  return (
    <Routes>
      <Route path="/desk/routing" element={<RoutingRuleConfigPage />} />
      <Route path="/" element={<Typography>Home shortcut</Typography>} />
    </Routes>
  );
}

describe('RoutingRuleConfigPage', () => {
  it('redirects non-admin users', async () => {
    renderWithProviders(<Harness />, {
      preloadedState: { auth: USER_AUTH },
      initialEntries: ['/desk/routing'],
    });
    await waitFor(() => {
      expect(screen.getByText('Home shortcut')).toBeInTheDocument();
    });
  });

  it('lists routing rules for admins', async () => {
    renderWithProviders(<Harness />, {
      preloadedState: { auth: ADMIN_AUTH },
      mocks: routingMocks(),
      initialEntries: ['/desk/routing'],
    });
    await waitFor(() => {
      expect(screen.getByText('Hardware')).toBeInTheDocument();
    });
    expect(screen.getByText(/Desk Agent/i)).toBeInTheDocument();
    expect(screen.getByText(/apply to tickets submitted after/i)).toBeInTheDocument();
  });

  it('opens create dialog', async () => {
    const user = userEvent.setup();
    renderWithProviders(<Harness />, {
      preloadedState: { auth: ADMIN_AUTH },
      mocks: routingMocks(),
      initialEntries: ['/desk/routing'],
    });
    await waitFor(() => {
      expect(screen.getByRole('button', { name: /add rule/i })).not.toBeDisabled();
    });
    await user.click(screen.getByRole('button', { name: /add rule/i }));
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(screen.getByText(/add routing rule/i)).toBeInTheDocument();
  });

  it('confirms before delete', async () => {
    const user = userEvent.setup();
    const confirmSpy = vi.spyOn(window, 'confirm').mockReturnValue(false);
    renderWithProviders(<Harness />, {
      preloadedState: { auth: ADMIN_AUTH },
      mocks: routingMocks(),
      initialEntries: ['/desk/routing'],
    });
    await waitFor(() => {
      expect(screen.getByRole('button', { name: /^delete$/i })).toBeInTheDocument();
    });
    await user.click(screen.getByRole('button', { name: /^delete$/i }));
    expect(confirmSpy).toHaveBeenCalled();
    confirmSpy.mockRestore();
  });
});
