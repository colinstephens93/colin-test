import { gql } from '@apollo/client';

export const ROUTING_RULES = gql`
  query RoutingRules {
    routingRules {
      id
      isEnabled
      teamName
      category {
        id
        name
      }
      assignee {
        id
        name
        email
      }
    }
  }
`;

export const AGENT_USERS = gql`
  query AgentUsers {
    users(filter: { role: AGENT, status: ACTIVE }, page: { page: 1, pageSize: 200 }) {
      items {
        id
        name
        email
      }
    }
  }
`;

export const CREATE_ROUTING_RULE = gql`
  mutation CreateRoutingRule($input: CreateRoutingRuleInput!) {
    createRoutingRule(input: $input) {
      id
    }
  }
`;

export const UPDATE_ROUTING_RULE = gql`
  mutation UpdateRoutingRule($id: ID!, $input: UpdateRoutingRuleInput!) {
    updateRoutingRule(id: $id, input: $input) {
      id
    }
  }
`;

export const DELETE_ROUTING_RULE = gql`
  mutation DeleteRoutingRule($id: ID!) {
    deleteRoutingRule(id: $id)
  }
`;

export const ENABLE_ROUTING_RULE = gql`
  mutation EnableRoutingRule($id: ID!) {
    enableRoutingRule(id: $id) {
      id
      isEnabled
    }
  }
`;

export const DISABLE_ROUTING_RULE = gql`
  mutation DisableRoutingRule($id: ID!) {
    disableRoutingRule(id: $id) {
      id
      isEnabled
    }
  }
`;
