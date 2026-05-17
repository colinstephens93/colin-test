import { describe, it, expect, vi } from 'vitest';
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Route, Routes } from 'react-router-dom';
import Typography from '@mui/material/Typography';
import ConversationFlowConfigPage from './ConversationFlowConfigPage.jsx';
import { renderWithProviders } from '../../test/renderWithProviders.jsx';
import { CONVERSATION_FLOWS } from '../../graphql/virtualAgent.js';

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

function flowMocks() {
  return [
    {
      request: { query: CONVERSATION_FLOWS },
      result: {
        data: {
          conversationFlows: [
            {
              id: 'flow-1',
              name: 'Password reset',
              description: 'Guided reset',
              intentKeywords: ['password', 'reset'],
              steps: [{ prompt: 'Which system?', response: 'Use SSO portal.' }],
              isEnabled: true,
            },
          ],
        },
      },
    },
  ];
}

function Harness() {
  return (
    <Routes>
      <Route path="/desk/conversation-flows" element={<ConversationFlowConfigPage />} />
      <Route path="/" element={<Typography>Home shortcut</Typography>} />
    </Routes>
  );
}

describe('ConversationFlowConfigPage', () => {
  it('redirects non-admin users', async () => {
    renderWithProviders(<Harness />, {
      preloadedState: { auth: USER_AUTH },
      initialEntries: ['/desk/conversation-flows'],
    });
    await waitFor(() => {
      expect(screen.getByText('Home shortcut')).toBeInTheDocument();
    });
  });

  it('lists conversation flows for admins', async () => {
    renderWithProviders(<Harness />, {
      preloadedState: { auth: ADMIN_AUTH },
      mocks: flowMocks(),
      initialEntries: ['/desk/conversation-flows'],
    });
    await waitFor(() => {
      expect(screen.getByText('Password reset')).toBeInTheDocument();
    });
    expect(screen.getByText('reset', { selector: '.MuiChip-label' })).toBeInTheDocument();
  });

  it('opens create dialog', async () => {
    const user = userEvent.setup();
    renderWithProviders(<Harness />, {
      preloadedState: { auth: ADMIN_AUTH },
      mocks: flowMocks(),
      initialEntries: ['/desk/conversation-flows'],
    });
    await waitFor(() => {
      expect(screen.getByRole('button', { name: /add flow/i })).not.toBeDisabled();
    });
    await user.click(screen.getByRole('button', { name: /add flow/i }));
    expect(screen.getByRole('dialog')).toBeInTheDocument();
  });

  it('confirms before delete', async () => {
    const user = userEvent.setup();
    const confirmSpy = vi.spyOn(window, 'confirm').mockReturnValue(false);
    renderWithProviders(<Harness />, {
      preloadedState: { auth: ADMIN_AUTH },
      mocks: flowMocks(),
      initialEntries: ['/desk/conversation-flows'],
    });
    await waitFor(() => {
      expect(screen.getByRole('button', { name: /^delete$/i })).toBeInTheDocument();
    });
    await user.click(screen.getByRole('button', { name: /^delete$/i }));
    expect(confirmSpy).toHaveBeenCalled();
    confirmSpy.mockRestore();
  });
});
