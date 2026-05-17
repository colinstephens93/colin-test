import { gql } from '@apollo/client';

export const CONVERSATION_FLOWS = gql`
  query ConversationFlows {
    conversationFlows {
      id
      name
      description
      intentKeywords
      steps {
        prompt
        response
      }
      isEnabled
    }
  }
`;

export const VIRTUAL_AGENT_SESSION_REPORT = gql`
  query VirtualAgentSessionReport($period: ReportPeriod!) {
    virtualAgentSessions(period: $period) {
      period
      totalSessions
      resolvedCount
      escalatedCount
      abandonedCount
      selfResolutionRate
    }
  }
`;

export const START_VIRTUAL_AGENT_SESSION = gql`
  mutation StartVirtualAgentSession {
    startVirtualAgentSession {
      id
      transcript {
        role
        text
      }
    }
  }
`;

export const VIRTUAL_AGENT_MESSAGE = gql`
  mutation VirtualAgentMessage($sessionId: ID!, $text: String!) {
    virtualAgentMessage(sessionId: $sessionId, text: $text) {
      answer
      flowComplete
      activeFlow {
        id
        name
      }
      sourceArticles {
        id
        number
        title
      }
      session {
        id
        outcome
      }
    }
  }
`;

export const PREPARE_VIRTUAL_AGENT_ESCALATION = gql`
  mutation PrepareVirtualAgentEscalation($sessionId: ID!) {
    prepareVirtualAgentEscalation(sessionId: $sessionId) {
      suggestedTicket {
        title
        description
      }
      session {
        id
        outcome
      }
    }
  }
`;

export const MARK_VIRTUAL_AGENT_SELF_RESOLVED = gql`
  mutation MarkVirtualAgentSelfResolved($sessionId: ID!, $articleId: ID!) {
    markVirtualAgentSelfResolved(sessionId: $sessionId, articleId: $articleId) {
      id
      outcome
    }
  }
`;

export const ABANDON_VIRTUAL_AGENT_SESSION = gql`
  mutation AbandonVirtualAgentSession($sessionId: ID!) {
    abandonVirtualAgentSession(sessionId: $sessionId) {
      id
      outcome
    }
  }
`;

export const CREATE_CONVERSATION_FLOW = gql`
  mutation CreateConversationFlow($input: CreateConversationFlowInput!) {
    createConversationFlow(input: $input) {
      id
    }
  }
`;

export const UPDATE_CONVERSATION_FLOW = gql`
  mutation UpdateConversationFlow($id: ID!, $input: UpdateConversationFlowInput!) {
    updateConversationFlow(id: $id, input: $input) {
      id
    }
  }
`;

export const DELETE_CONVERSATION_FLOW = gql`
  mutation DeleteConversationFlow($id: ID!) {
    deleteConversationFlow(id: $id)
  }
`;

export const ENABLE_CONVERSATION_FLOW = gql`
  mutation EnableConversationFlow($id: ID!) {
    enableConversationFlow(id: $id) {
      id
      isEnabled
    }
  }
`;

export const DISABLE_CONVERSATION_FLOW = gql`
  mutation DisableConversationFlow($id: ID!) {
    disableConversationFlow(id: $id) {
      id
      isEnabled
    }
  }
`;
