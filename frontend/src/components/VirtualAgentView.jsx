import { useEffect, useState } from 'react';
import { Link as RouterLink, useNavigate } from 'react-router-dom';
import { useMutation } from '@apollo/client/react';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Chip from '@mui/material/Chip';
import Paper from '@mui/material/Paper';
import Stack from '@mui/material/Stack';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';
import { CREATE_TICKET } from '../graphql/tickets.js';
import {
  ABANDON_VIRTUAL_AGENT_SESSION,
  MARK_VIRTUAL_AGENT_SELF_RESOLVED,
  PREPARE_VIRTUAL_AGENT_ESCALATION,
  START_VIRTUAL_AGENT_SESSION,
  VIRTUAL_AGENT_MESSAGE,
} from '../graphql/virtualAgent.js';

/**
 * @typedef {{ role: 'user' | 'assistant'; text: string; sources?: { id: string; number: string; title: string }[] }} ChatMessage
 */

export default function VirtualAgentView() {
  const navigate = useNavigate();
  const [sessionId, setSessionId] = useState(null);
  const [sessionStarting, setSessionStarting] = useState(true);
  const [disclaimer, setDisclaimer] = useState('');
  const [input, setInput] = useState('');
  const [messages, setMessages] = useState(/** @type {ChatMessage[]} */ ([]));
  const [activeFlow, setActiveFlow] = useState(null);
  const [flowComplete, setFlowComplete] = useState(false);
  const [lastSourceArticles, setLastSourceArticles] = useState([]);
  const [sessionClosed, setSessionClosed] = useState(false);
  const [localError, setLocalError] = useState('');

  const [showEscalationForm, setShowEscalationForm] = useState(false);
  const [escalationTitle, setEscalationTitle] = useState('');
  const [escalationDescription, setEscalationDescription] = useState('');
  const [ticketConfirmation, setTicketConfirmation] = useState(null);

  const [startSession] = useMutation(START_VIRTUAL_AGENT_SESSION, {
    onCompleted: (data) => {
      const s = data.startVirtualAgentSession;
      setSessionId(s.id);
      const sys = s.transcript?.find((t) => t.role === 'system');
      setDisclaimer(sys?.text ?? 'You are chatting with an automated virtual agent.');
      setSessionStarting(false);
    },
    onError: () => {
      setSessionStarting(false);
      setDisclaimer('You are chatting with an automated virtual agent (not a human).');
    },
  });

  const [sendMessage, { loading: sending }] = useMutation(VIRTUAL_AGENT_MESSAGE);

  const [prepareEscalation, { loading: preparingEscalation }] = useMutation(
    PREPARE_VIRTUAL_AGENT_ESCALATION,
  );

  const [markResolved, { loading: resolving }] = useMutation(MARK_VIRTUAL_AGENT_SELF_RESOLVED);

  const [abandonSession] = useMutation(ABANDON_VIRTUAL_AGENT_SESSION);

  const [createTicket, { loading: creatingTicket }] = useMutation(CREATE_TICKET, {
    onCompleted: (res) => {
      const t = res.createTicket;
      setTicketConfirmation({ id: t.id, publicNumber: t.publicNumber });
      setShowEscalationForm(false);
      setSessionClosed(true);
      setLocalError('');
    },
    onError: (e) => setLocalError(e.message ?? 'Could not create ticket.'),
  });

  useEffect(() => {
    startSession();
  }, [startSession]);

  async function handleSend(ev) {
    ev.preventDefault();
    const text = input.trim();
    if (!text || !sessionId || sessionClosed || showEscalationForm) return;

    setInput('');
    setMessages((prev) => [...prev, { role: 'user', text }]);
    setLocalError('');

    try {
      const res = await sendMessage({ variables: { sessionId, text } });
      const payload = res.data?.virtualAgentMessage;
      if (!payload?.answer) return;

      setMessages((prev) => [
        ...prev,
        {
          role: 'assistant',
          text: payload.answer,
          sources: payload.sourceArticles ?? [],
        },
      ]);
      setActiveFlow(payload.activeFlow ?? null);
      setFlowComplete(Boolean(payload.flowComplete));
      setLastSourceArticles(payload.sourceArticles ?? []);
    } catch {
      setMessages((prev) => [
        ...prev,
        {
          role: 'assistant',
          text:
            'The virtual agent is temporarily unavailable. Try KB search or submit a ticket for help from an agent.',
          sources: [],
        },
      ]);
    }
  }

  function handleSkipToManual() {
    if (sessionId && !sessionClosed) {
      abandonSession({ variables: { sessionId } }).catch(() => {});
    }
    navigate('/tickets/submit');
  }

  async function handleStartEscalation() {
    if (!sessionId) return;
    setLocalError('');
    try {
      const res = await prepareEscalation({ variables: { sessionId } });
      const draft = res.data?.prepareVirtualAgentEscalation?.suggestedTicket;
      if (draft) {
        setEscalationTitle(draft.title);
        setEscalationDescription(draft.description);
        setShowEscalationForm(true);
        setSessionClosed(true);
      }
    } catch (e) {
      setLocalError(e.message ?? 'Could not prepare escalation.');
    }
  }

  async function handleSubmitEscalationTicket(ev) {
    ev.preventDefault();
    if (!escalationTitle.trim() || !escalationDescription.trim()) {
      setLocalError('Title and description are required.');
      return;
    }
    await createTicket({
      variables: {
        input: {
          title: escalationTitle.trim(),
          description: escalationDescription.trim(),
          priority: 'MEDIUM',
          virtualAgentSessionId: sessionId,
        },
      },
    });
  }

  async function handleSelfResolve(articleId) {
    if (!sessionId) return;
    setLocalError('');
    try {
      await markResolved({ variables: { sessionId, articleId } });
      setSessionClosed(true);
    } catch (e) {
      setLocalError(e.message ?? 'Could not record self-resolution.');
    }
  }

  const showEscalateOffer =
    !sessionClosed &&
    !showEscalationForm &&
    messages.length > 0 &&
    (flowComplete ||
      (messages[messages.length - 1]?.role === 'assistant' &&
        (messages[messages.length - 1]?.sources?.length ?? 0) === 0));

  if (ticketConfirmation) {
    return (
      <Paper variant="outlined" sx={{ p: 3 }}>
        <Typography variant="h6" fontWeight={600} gutterBottom>
          Ticket created
        </Typography>
        <Typography variant="body2" gutterBottom>
          Ticket #{ticketConfirmation.publicNumber} is in the queue.
        </Typography>
        <Button variant="contained" component={RouterLink} to={`/tickets/${ticketConfirmation.id}`}>
          View ticket
        </Button>
      </Paper>
    );
  }

  if (sessionClosed && !showEscalationForm) {
    return (
      <Paper variant="outlined" sx={{ p: 3 }}>
        <Typography variant="body1" gutterBottom>
          This virtual agent session is closed. You can start a new conversation or submit a ticket
          manually.
        </Typography>
        <Stack direction="row" spacing={1} sx={{ mt: 2 }}>
          <Button variant="outlined" onClick={() => window.location.reload()}>
            New session
          </Button>
          <Button variant="contained" component={RouterLink} to="/tickets/submit">
            Submit a ticket
          </Button>
        </Stack>
      </Paper>
    );
  }

  return (
    <Stack spacing={2}>
      <Alert severity="info">{disclaimer}</Alert>

      {activeFlow && !flowComplete ? (
        <Chip label={`Guided flow: ${activeFlow.name}`} color="primary" variant="outlined" />
      ) : null}

      {flowComplete ? (
        <Alert severity="success">
          Guided flow complete. Mark your issue resolved or create a ticket if you still need help.
        </Alert>
      ) : null}

      <Typography variant="body2" color="text.secondary">
        {activeFlow
          ? 'Follow the guided steps below. You can skip to manual ticket submission at any time.'
          : 'Ask a question in natural language. Answers use published KB articles when available.'}{' '}
        <Typography component={RouterLink} to="/kb" variant="body2" color="primary">
          KB search
        </Typography>
      </Typography>

      {localError ? (
        <Alert severity="error" onClose={() => setLocalError('')}>
          {localError}
        </Alert>
      ) : null}

      <Paper
        variant="outlined"
        sx={{
          minHeight: 280,
          maxHeight: 420,
          overflow: 'auto',
          p: 2,
          bgcolor: 'grey.50',
        }}
      >
        {sessionStarting ? (
          <Typography variant="body2" color="text.secondary">
            Starting session…
          </Typography>
        ) : messages.length === 0 ? (
          <Typography variant="body2" color="text.secondary">
            Describe your issue, for example: &quot;I need a password reset&quot;
          </Typography>
        ) : (
          <Stack spacing={2}>
            {messages.map((m, idx) => (
              <Box
                key={`${m.role}-${idx}`}
                sx={{
                  alignSelf: m.role === 'user' ? 'flex-end' : 'flex-start',
                  maxWidth: '85%',
                }}
              >
                <Paper
                  elevation={0}
                  sx={{
                    p: 1.5,
                    bgcolor: m.role === 'user' ? 'primary.main' : 'background.paper',
                    color: m.role === 'user' ? 'primary.contrastText' : 'text.primary',
                  }}
                >
                  <Typography variant="body2" sx={{ whiteSpace: 'pre-wrap' }}>
                    {m.text}
                  </Typography>
                </Paper>
                {m.role === 'assistant' && m.sources && m.sources.length > 0 ? (
                  <Stack spacing={0.5} sx={{ mt: 1 }}>
                    <Typography variant="caption" color="text.secondary">
                      Sources
                    </Typography>
                    {m.sources.map((a) => (
                      <Typography
                        key={a.id}
                        component={RouterLink}
                        to={`/kb/${a.id}`}
                        variant="body2"
                        color="primary"
                      >
                        {a.number}: {a.title}
                      </Typography>
                    ))}
                  </Stack>
                ) : null}
              </Box>
            ))}
          </Stack>
        )}
      </Paper>

      {lastSourceArticles.length > 0 && !sessionClosed && !showEscalationForm ? (
        <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap>
          {lastSourceArticles.map((a) => (
            <Button
              key={a.id}
              size="small"
              variant="outlined"
              disabled={resolving}
              onClick={() => handleSelfResolve(a.id)}
            >
              Resolved via {a.number}
            </Button>
          ))}
        </Stack>
      ) : null}

      {showEscalateOffer ? (
        <Button
          variant="outlined"
          color="secondary"
          onClick={handleStartEscalation}
          disabled={preparingEscalation}
        >
          {preparingEscalation ? 'Preparing…' : 'Create a ticket for me'}
        </Button>
      ) : null}

      {showEscalationForm ? (
        <Paper component="form" variant="outlined" onSubmit={handleSubmitEscalationTicket} sx={{ p: 2 }}>
          <Typography variant="subtitle1" fontWeight={600} gutterBottom>
            Review ticket before submission
          </Typography>
          <Stack spacing={2}>
            <TextField
              label="Title"
              fullWidth
              value={escalationTitle}
              onChange={(e) => setEscalationTitle(e.target.value)}
            />
            <TextField
              label="Description"
              fullWidth
              multiline
              minRows={4}
              value={escalationDescription}
              onChange={(e) => setEscalationDescription(e.target.value)}
            />
            <Stack direction="row" spacing={1}>
              <Button type="submit" variant="contained" disabled={creatingTicket}>
                {creatingTicket ? 'Submitting…' : 'Submit ticket'}
              </Button>
              <Button variant="text" onClick={() => setShowEscalationForm(false)}>
                Cancel
              </Button>
            </Stack>
          </Stack>
        </Paper>
      ) : (
        <Paper component="form" variant="outlined" onSubmit={handleSend} sx={{ p: 2 }}>
          <Stack direction="row" spacing={1} sx={{ alignItems: 'flex-start' }}>
            <TextField
              label={activeFlow ? 'Your reply' : 'Your question'}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              fullWidth
              multiline
              minRows={2}
              maxRows={4}
              disabled={sessionStarting || !sessionId}
            />
            <Button
              type="submit"
              variant="contained"
              disabled={!input.trim() || sending || sessionStarting || !sessionId}
            >
              {sending ? '…' : 'Send'}
            </Button>
          </Stack>
        </Paper>
      )}

      <Button variant="text" onClick={handleSkipToManual} sx={{ alignSelf: 'flex-start' }}>
        Skip to manual ticket submission
      </Button>
    </Stack>
  );
}
