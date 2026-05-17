import { useState } from 'react';
import { Navigate } from 'react-router-dom';
import { useMutation, useQuery } from '@apollo/client/react';
import { useSelector } from 'react-redux';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Chip from '@mui/material/Chip';
import Dialog from '@mui/material/Dialog';
import DialogActions from '@mui/material/DialogActions';
import DialogContent from '@mui/material/DialogContent';
import DialogTitle from '@mui/material/DialogTitle';
import IconButton from '@mui/material/IconButton';
import Paper from '@mui/material/Paper';
import Stack from '@mui/material/Stack';
import Switch from '@mui/material/Switch';
import Table from '@mui/material/Table';
import TableBody from '@mui/material/TableBody';
import TableCell from '@mui/material/TableCell';
import TableHead from '@mui/material/TableHead';
import TableRow from '@mui/material/TableRow';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';
import DeleteIcon from '@mui/icons-material/Delete';
import ArrowDownwardIcon from '@mui/icons-material/ArrowDownward';
import ArrowUpwardIcon from '@mui/icons-material/ArrowUpward';

import {
  CONVERSATION_FLOWS,
  CREATE_CONVERSATION_FLOW,
  DELETE_CONVERSATION_FLOW,
  DISABLE_CONVERSATION_FLOW,
  ENABLE_CONVERSATION_FLOW,
  UPDATE_CONVERSATION_FLOW,
} from '../../graphql/virtualAgent.js';
import { selectRole } from '../../store/authSlice.js';

function emptyStep() {
  return { prompt: '', response: '' };
}

export default function ConversationFlowConfigPage() {
  const role = useSelector(selectRole);
  const isAdmin = role === 'admin';

  const [localError, setLocalError] = useState('');
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editingFlow, setEditingFlow] = useState(null);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [keywords, setKeywords] = useState([]);
  const [keywordInput, setKeywordInput] = useState('');
  const [steps, setSteps] = useState([emptyStep()]);

  const { data, loading, refetch } = useQuery(CONVERSATION_FLOWS, { skip: !isAdmin });

  const [createFlow, { loading: creating }] = useMutation(CREATE_CONVERSATION_FLOW, {
    onCompleted: () => {
      setLocalError('');
      closeDialog();
      refetch();
    },
    onError: (e) => setLocalError(e.message ?? 'Could not create flow.'),
  });

  const [updateFlow, { loading: updating }] = useMutation(UPDATE_CONVERSATION_FLOW, {
    onCompleted: () => {
      setLocalError('');
      closeDialog();
      refetch();
    },
    onError: (e) => setLocalError(e.message ?? 'Could not update flow.'),
  });

  const [deleteFlow] = useMutation(DELETE_CONVERSATION_FLOW, {
    onCompleted: () => refetch(),
    onError: (e) => setLocalError(e.message ?? 'Could not delete flow.'),
  });

  const [enableFlow] = useMutation(ENABLE_CONVERSATION_FLOW, {
    onCompleted: () => refetch(),
    onError: (e) => setLocalError(e.message ?? 'Could not enable flow.'),
  });

  const [disableFlow] = useMutation(DISABLE_CONVERSATION_FLOW, {
    onCompleted: () => refetch(),
    onError: (e) => setLocalError(e.message ?? 'Could not disable flow.'),
  });

  const flows = data?.conversationFlows ?? [];

  if (!isAdmin) {
    return <Navigate to="/" replace />;
  }

  function closeDialog() {
    setDialogOpen(false);
    setEditingFlow(null);
    setName('');
    setDescription('');
    setKeywords([]);
    setKeywordInput('');
    setSteps([emptyStep()]);
  }

  function openCreate() {
    setLocalError('');
    setEditingFlow(null);
    setName('');
    setDescription('');
    setKeywords([]);
    setSteps([emptyStep()]);
    setDialogOpen(true);
  }

  function openEdit(flow) {
    setLocalError('');
    setEditingFlow(flow);
    setName(flow.name);
    setDescription(flow.description ?? '');
    setKeywords([...flow.intentKeywords]);
    setSteps(flow.steps.map((s) => ({ prompt: s.prompt, response: s.response })));
    setDialogOpen(true);
  }

  function addKeyword() {
    const k = keywordInput.trim().toLowerCase();
    if (!k || keywords.includes(k)) return;
    setKeywords((prev) => [...prev, k]);
    setKeywordInput('');
  }

  function moveStep(index, dir) {
    setSteps((prev) => {
      const next = [...prev];
      const j = index + dir;
      if (j < 0 || j >= next.length) return prev;
      [next[index], next[j]] = [next[j], next[index]];
      return next;
    });
  }

  async function handleSave() {
    setLocalError('');
    if (!name.trim()) {
      setLocalError('Name is required.');
      return;
    }
    if (keywords.length === 0) {
      setLocalError('Add at least one intent keyword.');
      return;
    }
    const cleanSteps = steps
      .map((s) => ({ prompt: s.prompt.trim(), response: s.response.trim() }))
      .filter((s) => s.response);
    if (cleanSteps.length === 0) {
      setLocalError('Add at least one step with a response.');
      return;
    }

    const input = {
      name: name.trim(),
      description: description.trim(),
      intentKeywords: keywords,
      steps: cleanSteps,
    };

    if (editingFlow) {
      await updateFlow({ variables: { id: editingFlow.id, input } });
    } else {
      await createFlow({ variables: { input } });
    }
  }

  const saving = creating || updating;

  return (
    <Box sx={{ p: { xs: 2, md: 4 }, maxWidth: 1000, mx: 'auto' }}>
      <Typography variant="h4" fontWeight={700} gutterBottom>
        Conversation flows
      </Typography>
      <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
        Scripted virtual agent paths matched by keywords before KB search.
      </Typography>

      {localError && (
        <Alert severity="error" sx={{ mb: 2 }} onClose={() => setLocalError('')}>
          {localError}
        </Alert>
      )}

      <Stack direction="row" sx={{ mb: 2, justifyContent: 'flex-end' }}>
        <Button variant="contained" onClick={openCreate}>
          Add flow
        </Button>
      </Stack>

      {loading && flows.length === 0 && <Typography variant="body2">Loading…</Typography>}

      {!loading && flows.length === 0 && (
        <Paper variant="outlined" sx={{ p: 3 }}>
          <Typography gutterBottom>No conversation flows yet.</Typography>
          <Button variant="outlined" onClick={openCreate}>
            Add your first flow
          </Button>
        </Paper>
      )}

      {flows.length > 0 && (
        <Paper variant="outlined">
          <Table size="small">
            <TableHead>
              <TableRow>
                <TableCell>Name</TableCell>
                <TableCell>Keywords</TableCell>
                <TableCell>Steps</TableCell>
                <TableCell>Status</TableCell>
                <TableCell align="right">Actions</TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {flows.map((flow) => (
                <TableRow key={flow.id}>
                  <TableCell>{flow.name}</TableCell>
                  <TableCell>
                    <Stack direction="row" spacing={0.5} useFlexGap sx={{ flexWrap: 'wrap' }}>
                      {flow.intentKeywords.map((k) => (
                        <Chip key={k} label={k} size="small" />
                      ))}
                    </Stack>
                  </TableCell>
                  <TableCell>{flow.steps.length}</TableCell>
                  <TableCell>
                    <Chip
                      size="small"
                      label={flow.isEnabled ? 'Enabled' : 'Disabled'}
                      color={flow.isEnabled ? 'success' : 'default'}
                    />
                  </TableCell>
                  <TableCell align="right">
                    <Stack direction="row" spacing={1} sx={{ alignItems: 'center', justifyContent: 'flex-end' }}>
                      <Switch
                        size="small"
                        checked={flow.isEnabled}
                        onChange={() =>
                          flow.isEnabled
                            ? disableFlow({ variables: { id: flow.id } })
                            : enableFlow({ variables: { id: flow.id } })
                        }
                      />
                      <Button size="small" onClick={() => openEdit(flow)}>
                        Edit
                      </Button>
                      <Button
                        size="small"
                        color="error"
                        onClick={() => {
                          if (window.confirm(`Delete flow "${flow.name}"?`)) {
                            deleteFlow({ variables: { id: flow.id } });
                          }
                        }}
                      >
                        Delete
                      </Button>
                    </Stack>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </Paper>
      )}

      <Dialog open={dialogOpen} onClose={closeDialog} fullWidth maxWidth="md">
        <DialogTitle>{editingFlow ? 'Edit flow' : 'Add flow'}</DialogTitle>
        <DialogContent>
          <Stack spacing={2} sx={{ mt: 1 }}>
            <TextField label="Name" fullWidth value={name} onChange={(e) => setName(e.target.value)} />
            <TextField
              label="Description"
              fullWidth
              multiline
              minRows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
            />
            <Box>
              <Typography variant="subtitle2" gutterBottom>
                Intent keywords
              </Typography>
              <Stack direction="row" spacing={1} sx={{ mb: 1 }}>
                <TextField
                  size="small"
                  fullWidth
                  placeholder="e.g. password reset"
                  value={keywordInput}
                  onChange={(e) => setKeywordInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      addKeyword();
                    }
                  }}
                />
                <Button variant="outlined" onClick={addKeyword}>
                  Add
                </Button>
              </Stack>
              <Stack direction="row" spacing={0.5} flexWrap="wrap" useFlexGap>
                {keywords.map((k) => (
                  <Chip key={k} label={k} onDelete={() => setKeywords((p) => p.filter((x) => x !== k))} />
                ))}
              </Stack>
            </Box>
            <Box>
              <Typography variant="subtitle2" gutterBottom>
                Steps
              </Typography>
              {steps.map((step, idx) => (
                <Paper key={idx} variant="outlined" sx={{ p: 2, mb: 1 }}>
                  <Stack
                    direction="row"
                    sx={{ mb: 1, justifyContent: 'space-between', alignItems: 'center' }}
                  >
                    <Typography variant="caption">Step {idx + 1}</Typography>
                    <Stack direction="row">
                      <IconButton size="small" disabled={idx === 0} onClick={() => moveStep(idx, -1)}>
                        <ArrowUpwardIcon fontSize="small" />
                      </IconButton>
                      <IconButton
                        size="small"
                        disabled={idx === steps.length - 1}
                        onClick={() => moveStep(idx, 1)}
                      >
                        <ArrowDownwardIcon fontSize="small" />
                      </IconButton>
                      <IconButton
                        size="small"
                        disabled={steps.length <= 1}
                        onClick={() => setSteps((p) => p.filter((_, i) => i !== idx))}
                      >
                        <DeleteIcon fontSize="small" />
                      </IconButton>
                    </Stack>
                  </Stack>
                  <TextField
                    label="Prompt"
                    fullWidth
                    size="small"
                    sx={{ mb: 1 }}
                    value={step.prompt}
                    onChange={(e) =>
                      setSteps((p) =>
                        p.map((s, i) => (i === idx ? { ...s, prompt: e.target.value } : s)),
                      )
                    }
                  />
                  <TextField
                    label="Response"
                    fullWidth
                    size="small"
                    multiline
                    minRows={2}
                    value={step.response}
                    onChange={(e) =>
                      setSteps((p) =>
                        p.map((s, i) => (i === idx ? { ...s, response: e.target.value } : s)),
                      )
                    }
                  />
                </Paper>
              ))}
              <Button variant="outlined" onClick={() => setSteps((p) => [...p, emptyStep()])}>
                Add step
              </Button>
            </Box>
          </Stack>
        </DialogContent>
        <DialogActions>
          <Button onClick={closeDialog}>Cancel</Button>
          <Button variant="contained" onClick={handleSave} disabled={saving}>
            {saving ? 'Saving…' : 'Save'}
          </Button>
        </DialogActions>
      </Dialog>
    </Box>
  );
}
