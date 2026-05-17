import { describe, it, expect } from 'vitest';
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import VirtualAgentView from './VirtualAgentView.jsx';
import { renderWithProviders } from '../test/renderWithProviders.jsx';
import {
  START_VIRTUAL_AGENT_SESSION,
  VIRTUAL_AGENT_MESSAGE,
} from '../graphql/virtualAgent.js';

const USER_AUTH = {
  isAuthenticated: true,
  token: 'tok',
  user: { role: 'user', email: 'u@test.com', sub: 'u1', auth_method: 'password' },
};

const SESSION_ID = 'sess-1';

function sessionMocks(messageText, messageResult) {
  return [
    {
      request: { query: START_VIRTUAL_AGENT_SESSION },
      result: {
        data: {
          startVirtualAgentSession: {
            id: SESSION_ID,
            transcript: [
              {
                role: 'system',
                text: 'You are chatting with an automated virtual agent (not a human).',
              },
            ],
          },
        },
      },
    },
    {
      request: {
        query: VIRTUAL_AGENT_MESSAGE,
        variables: { sessionId: SESSION_ID, text: messageText },
      },
      result: { data: { virtualAgentMessage: messageResult } },
    },
  ];
}

describe('VirtualAgentView', () => {
  it('shows assistant answer with source links', async () => {
    const user = userEvent.setup();
    const mocks = sessionMocks('reset vpn', {
      answer: 'Reset the VPN from Settings.',
      flowComplete: false,
      activeFlow: null,
      sourceArticles: [{ id: 'kb-1', number: 'KB-0001', title: 'VPN reset' }],
      session: { id: SESSION_ID, outcome: null },
    });

    renderWithProviders(<VirtualAgentView />, {
      preloadedState: { auth: USER_AUTH },
      mocks,
      initialEntries: ['/kb/assistant'],
    });

    await waitFor(() => {
      expect(screen.getByText(/automated virtual agent/i)).toBeInTheDocument();
    });

    await user.type(screen.getByLabelText(/your question/i), 'reset vpn');
    await user.click(screen.getByRole('button', { name: /send/i }));

    await waitFor(() => {
      expect(screen.getByText(/Reset the VPN/i)).toBeInTheDocument();
    });
    expect(screen.getByRole('link', { name: /KB-0001: VPN reset/i })).toHaveAttribute(
      'href',
      '/kb/kb-1',
    );
    expect(
      screen.queryByRole('button', { name: /create a ticket for me/i }),
    ).not.toBeInTheDocument();
  });

  it('offers ticket creation when no source articles', async () => {
    const user = userEvent.setup();
    const mocks = sessionMocks('obscure payroll', {
      answer: 'I could not find a matching article.',
      flowComplete: false,
      activeFlow: null,
      sourceArticles: [],
      session: { id: SESSION_ID, outcome: null },
    });

    renderWithProviders(<VirtualAgentView />, {
      preloadedState: { auth: USER_AUTH },
      mocks,
      initialEntries: ['/kb/assistant'],
    });

    await waitFor(() => {
      expect(screen.getByLabelText(/your question/i)).not.toBeDisabled();
    });

    await user.type(screen.getByLabelText(/your question/i), 'obscure payroll');
    await user.click(screen.getByRole('button', { name: /send/i }));

    await waitFor(() => {
      expect(screen.getByText(/could not find/i)).toBeInTheDocument();
    });
    expect(screen.getByRole('button', { name: /create a ticket for me/i })).toBeInTheDocument();
  });
});
