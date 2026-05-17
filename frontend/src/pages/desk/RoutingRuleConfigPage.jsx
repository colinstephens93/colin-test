import { useMemo, useState } from 'react';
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
import FormControl from '@mui/material/FormControl';
import FormControlLabel from '@mui/material/FormControlLabel';
import FormLabel from '@mui/material/FormLabel';
import MenuItem from '@mui/material/MenuItem';
import Paper from '@mui/material/Paper';
import Radio from '@mui/material/Radio';
import RadioGroup from '@mui/material/RadioGroup';
import Select from '@mui/material/Select';
import Stack from '@mui/material/Stack';
import Switch from '@mui/material/Switch';
import Table from '@mui/material/Table';
import TableBody from '@mui/material/TableBody';
import TableCell from '@mui/material/TableCell';
import TableHead from '@mui/material/TableHead';
import TableRow from '@mui/material/TableRow';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';

import { TICKET_CATEGORIES } from '../../graphql/tickets.js';
import {
  AGENT_USERS,
  CREATE_ROUTING_RULE,
  DISABLE_ROUTING_RULE,
  ENABLE_ROUTING_RULE,
  DELETE_ROUTING_RULE,
  ROUTING_RULES,
  UPDATE_ROUTING_RULE,
} from '../../graphql/routing.js';
import { selectRole } from '../../store/authSlice.js';

function formatTarget(rule) {
  if (rule.assignee) {
    const name = rule.assignee.name?.trim() || rule.assignee.email;
    return `${name} (${rule.assignee.email})`;
  }
  if (rule.teamName) return `Team: ${rule.teamName}`;
  return '—';
}

export default function RoutingRuleConfigPage() {
  const role = useSelector(selectRole);
  const isAdmin = role === 'admin';

  const [localError, setLocalError] = useState('');
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editingRule, setEditingRule] = useState(null);
  const [categoryId, setCategoryId] = useState('');
  const [targetType, setTargetType] = useState('agent');
  const [assigneeId, setAssigneeId] = useState('');
  const [teamName, setTeamName] = useState('');

  const { data, loading: rulesLoading, refetch } = useQuery(ROUTING_RULES, { skip: !isAdmin });
  const { data: catData, loading: catsLoading } = useQuery(TICKET_CATEGORIES, { skip: !isAdmin });
  const { data: agentData, loading: agentsLoading } = useQuery(AGENT_USERS, { skip: !isAdmin });
  const lookupsLoading = catsLoading || agentsLoading;

  const [createRule, { loading: creating }] = useMutation(CREATE_ROUTING_RULE, {
    onCompleted: () => {
      setLocalError('');
      closeDialog();
      refetch();
    },
    onError: (e) => setLocalError(e.message ?? 'Could not create routing rule.'),
  });

  const [updateRule, { loading: updating }] = useMutation(UPDATE_ROUTING_RULE, {
    onCompleted: () => {
      setLocalError('');
      closeDialog();
      refetch();
    },
    onError: (e) => setLocalError(e.message ?? 'Could not update routing rule.'),
  });

  const [deleteRule] = useMutation(DELETE_ROUTING_RULE, {
    onCompleted: () => refetch(),
    onError: (e) => setLocalError(e.message ?? 'Could not delete routing rule.'),
  });

  const [enableRule] = useMutation(ENABLE_ROUTING_RULE, {
    onCompleted: () => refetch(),
    onError: (e) => setLocalError(e.message ?? 'Could not enable routing rule.'),
  });

  const [disableRule] = useMutation(DISABLE_ROUTING_RULE, {
    onCompleted: () => refetch(),
    onError: (e) => setLocalError(e.message ?? 'Could not disable routing rule.'),
  });

  const rules = data?.routingRules ?? [];
  const categories = (catData?.ticketCategories ?? []).filter((c) => c.isActive !== false);
  const agents = agentData?.users?.items ?? [];

  const usedCategoryIds = useMemo(
    () => new Set(rules.map((r) => r.category.id)),
    [rules],
  );

  const availableCategories = useMemo(() => {
    if (editingRule) {
      return categories.filter((c) => c.id === editingRule.category.id || !usedCategoryIds.has(c.id));
    }
    return categories.filter((c) => !usedCategoryIds.has(c.id));
  }, [categories, usedCategoryIds, editingRule]);

  if (!isAdmin) {
    return <Navigate to="/" replace />;
  }

  function closeDialog() {
    setDialogOpen(false);
    setEditingRule(null);
    setCategoryId('');
    setTargetType('agent');
    setAssigneeId('');
    setTeamName('');
  }

  function openCreate() {
    setLocalError('');
    setEditingRule(null);
    setCategoryId('');
    setTargetType('agent');
    setAssigneeId('');
    setTeamName('');
    setDialogOpen(true);
  }

  function openEdit(rule) {
    setLocalError('');
    setEditingRule(rule);
    setCategoryId(rule.category.id);
    if (rule.assignee) {
      setTargetType('agent');
      setAssigneeId(rule.assignee.id);
      setTeamName('');
    } else {
      setTargetType('team');
      setAssigneeId('');
      setTeamName(rule.teamName ?? '');
    }
    setDialogOpen(true);
  }

  async function handleSave() {
    setLocalError('');
    if (!editingRule && !categoryId) {
      setLocalError('Select a category.');
      return;
    }
    if (targetType === 'agent') {
      if (!assigneeId) {
        setLocalError('Select an agent.');
        return;
      }
    } else if (!teamName.trim()) {
      setLocalError('Enter a team name.');
      return;
    }

    if (editingRule) {
      const input =
        targetType === 'agent'
          ? { assigneeId, teamName: null }
          : { assigneeId: null, teamName: teamName.trim() };
      await updateRule({ variables: { id: editingRule.id, input } });
    } else {
      const input =
        targetType === 'agent'
          ? { categoryId, assigneeId, teamName: null }
          : { categoryId, assigneeId: null, teamName: teamName.trim() };
      await createRule({ variables: { input } });
    }
  }

  function handleToggle(rule) {
    setLocalError('');
    if (rule.isEnabled) {
      disableRule({ variables: { id: rule.id } });
    } else {
      enableRule({ variables: { id: rule.id } });
    }
  }

  function handleDelete(rule) {
    const label = rule.category?.name ?? 'this rule';
    if (!window.confirm(`Delete routing rule for "${label}"?`)) return;
    setLocalError('');
    deleteRule({ variables: { id: rule.id } });
  }

  const saving = creating || updating;

  return (
    <Box sx={{ p: { xs: 2, md: 4 }, maxWidth: 960, mx: 'auto' }}>
      <Typography variant="h4" fontWeight={700} gutterBottom>
        Routing rules
      </Typography>
      <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
        Map ticket categories to agents or teams for automatic assignment after AI classification.
      </Typography>

      <Alert severity="info" sx={{ mb: 2 }}>
        Changes apply to tickets submitted after you save. Tickets already in the queue keep their
        current assignment.
      </Alert>

      {localError && (
        <Alert severity="error" sx={{ mb: 2 }} onClose={() => setLocalError('')}>
          {localError}
        </Alert>
      )}

      <Stack direction="row" sx={{ mb: 2, justifyContent: 'flex-end' }}>
        <Button
          variant="contained"
          onClick={openCreate}
          disabled={lookupsLoading || (!editingRule && availableCategories.length === 0)}
        >
          Add rule
        </Button>
      </Stack>

      {rulesLoading && rules.length === 0 && <Typography variant="body2">Loading…</Typography>}

      {!rulesLoading && rules.length === 0 && (
        <Paper variant="outlined" sx={{ p: 3 }}>
          <Typography variant="body1" gutterBottom>
            No routing rules configured yet.
          </Typography>
          <Button variant="outlined" onClick={openCreate} sx={{ mt: 1 }}>
            Add your first rule
          </Button>
        </Paper>
      )}

      {rules.length > 0 && (
        <Paper variant="outlined">
          <Table size="small">
            <TableHead>
              <TableRow>
                <TableCell>Category</TableCell>
                <TableCell>Assigned to</TableCell>
                <TableCell>Status</TableCell>
                <TableCell align="right">Actions</TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {rules.map((rule) => (
                <TableRow key={rule.id}>
                  <TableCell>{rule.category.name}</TableCell>
                  <TableCell>{formatTarget(rule)}</TableCell>
                  <TableCell>
                    <Chip
                      size="small"
                      label={rule.isEnabled ? 'Enabled' : 'Disabled'}
                      color={rule.isEnabled ? 'success' : 'default'}
                    />
                  </TableCell>
                  <TableCell align="right">
                    <Stack
                      direction="row"
                      spacing={1}
                      alignItems="center"
                      sx={{ justifyContent: 'flex-end' }}
                    >
                      <FormControlLabel
                        control={
                          <Switch
                            size="small"
                            checked={rule.isEnabled}
                            onChange={() => handleToggle(rule)}
                            inputProps={{ 'aria-label': `Toggle rule for ${rule.category.name}` }}
                          />
                        }
                        label=""
                        sx={{ mr: 0 }}
                      />
                      <Button size="small" onClick={() => openEdit(rule)}>
                        Edit
                      </Button>
                      <Button size="small" color="error" onClick={() => handleDelete(rule)}>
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

      <Dialog open={dialogOpen} onClose={closeDialog} fullWidth maxWidth="sm">
        <DialogTitle>{editingRule ? 'Edit routing rule' : 'Add routing rule'}</DialogTitle>
        <DialogContent>
          <Stack spacing={2} sx={{ mt: 1 }}>
            <FormControl fullWidth disabled={Boolean(editingRule)}>
              <FormLabel>Category</FormLabel>
              <Select
                value={categoryId}
                displayEmpty
                onChange={(e) => setCategoryId(e.target.value)}
              >
                <MenuItem value="" disabled>
                  Select category
                </MenuItem>
                {(editingRule
                  ? categories.filter((c) => c.id === editingRule.category.id)
                  : availableCategories
                ).map((c) => (
                  <MenuItem key={c.id} value={c.id}>
                    {c.name}
                  </MenuItem>
                ))}
              </Select>
            </FormControl>

            <FormControl>
              <FormLabel>Route to</FormLabel>
              <RadioGroup
                row
                value={targetType}
                onChange={(e) => setTargetType(e.target.value)}
              >
                <FormControlLabel value="agent" control={<Radio />} label="Agent" />
                <FormControlLabel value="team" control={<Radio />} label="Team" />
              </RadioGroup>
            </FormControl>

            {targetType === 'agent' ? (
              <FormControl fullWidth>
                <FormLabel>Agent</FormLabel>
                <Select
                  value={assigneeId}
                  displayEmpty
                  onChange={(e) => setAssigneeId(e.target.value)}
                >
                  <MenuItem value="" disabled>
                    Select agent
                  </MenuItem>
                  {agents.map((a) => (
                    <MenuItem key={a.id} value={a.id}>
                      {a.name?.trim() ? `${a.name} (${a.email})` : a.email}
                    </MenuItem>
                  ))}
                </Select>
              </FormControl>
            ) : (
              <TextField
                label="Team name"
                fullWidth
                value={teamName}
                onChange={(e) => setTeamName(e.target.value)}
                placeholder="e.g. Network Operations"
              />
            )}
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
