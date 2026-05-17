import { useState } from 'react';
import { Navigate } from 'react-router-dom';
import { useQuery } from '@apollo/client/react';
import { useSelector } from 'react-redux';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import FormControl from '@mui/material/FormControl';
import Grid from '@mui/material/Grid';
import InputLabel from '@mui/material/InputLabel';
import MenuItem from '@mui/material/MenuItem';
import Paper from '@mui/material/Paper';
import Select from '@mui/material/Select';
import Table from '@mui/material/Table';
import TableBody from '@mui/material/TableBody';
import TableCell from '@mui/material/TableCell';
import TableHead from '@mui/material/TableHead';
import TableRow from '@mui/material/TableRow';
import Typography from '@mui/material/Typography';
import { VIRTUAL_AGENT_SESSION_REPORT } from '../../graphql/virtualAgent.js';
import { selectRole } from '../../store/authSlice.js';

const PERIODS = [
  { value: 'TODAY', label: 'Today' },
  { value: 'LAST_7_DAYS', label: 'Last 7 days' },
  { value: 'LAST_30_DAYS', label: 'Last 30 days' },
  { value: 'LAST_90_DAYS', label: 'Last 90 days' },
];

function MetricCard({ label, value }) {
  return (
    <Paper variant="outlined" sx={{ p: 2, height: '100%' }}>
      <Typography variant="caption" color="text.secondary" display="block">
        {label}
      </Typography>
      <Typography variant="h5" fontWeight={700} mt={0.5}>
        {value ?? '—'}
      </Typography>
    </Paper>
  );
}

export default function VirtualAgentReportingPage() {
  const role = useSelector(selectRole);
  const [period, setPeriod] = useState('LAST_30_DAYS');

  const { data, loading, error } = useQuery(VIRTUAL_AGENT_SESSION_REPORT, {
    variables: { period },
    skip: role !== 'admin',
    fetchPolicy: 'network-only',
  });

  if (role !== 'admin') {
    return <Navigate to="/" replace />;
  }

  const report = data?.virtualAgentSessions;
  const ratePct =
    report?.selfResolutionRate != null
      ? `${(report.selfResolutionRate * 100).toFixed(1)}%`
      : '—';

  return (
    <Box sx={{ p: { xs: 2, md: 4 }, maxWidth: 920, mx: 'auto' }}>
      <Typography variant="h4" fontWeight={700} gutterBottom>
        Virtual agent sessions
      </Typography>
      <Typography variant="body2" color="text.secondary" sx={{ mb: 3 }}>
        Session volume and outcomes for the selected period.
      </Typography>

      <FormControl size="small" sx={{ mb: 3, minWidth: 200 }}>
        <InputLabel id="va-period-label">Period</InputLabel>
        <Select
          labelId="va-period-label"
          label="Period"
          value={period}
          onChange={(e) => setPeriod(e.target.value)}
        >
          {PERIODS.map((p) => (
            <MenuItem key={p.value} value={p.value}>
              {p.label}
            </MenuItem>
          ))}
        </Select>
      </FormControl>

      {error ? <Alert severity="error" sx={{ mb: 2 }}>{error.message}</Alert> : null}
      {loading && !report ? <Typography variant="body2">Loading…</Typography> : null}

      {report ? (
        <>
          <Grid container spacing={2} sx={{ mb: 3 }}>
            <Grid size={{ xs: 12, sm: 6, md: 3 }}>
              <MetricCard label="Total sessions" value={report.totalSessions} />
            </Grid>
            <Grid size={{ xs: 12, sm: 6, md: 3 }}>
              <MetricCard label="Self-resolution rate" value={ratePct} />
            </Grid>
            <Grid size={{ xs: 12, sm: 6, md: 3 }}>
              <MetricCard label="Resolved" value={report.resolvedCount} />
            </Grid>
            <Grid size={{ xs: 12, sm: 6, md: 3 }}>
              <MetricCard label="Escalated" value={report.escalatedCount} />
            </Grid>
          </Grid>

          <Paper variant="outlined">
            <Typography variant="subtitle1" fontWeight={600} sx={{ p: 2, pb: 0 }}>
              Outcome breakdown
            </Typography>
            <Table size="small">
              <TableHead>
                <TableRow>
                  <TableCell>Outcome</TableCell>
                  <TableCell align="right">Count</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                <TableRow>
                  <TableCell>Self-resolved</TableCell>
                  <TableCell align="right">{report.resolvedCount}</TableCell>
                </TableRow>
                <TableRow>
                  <TableCell>Escalated to ticket</TableCell>
                  <TableCell align="right">{report.escalatedCount}</TableCell>
                </TableRow>
                <TableRow>
                  <TableCell>Abandoned</TableCell>
                  <TableCell align="right">{report.abandonedCount}</TableCell>
                </TableRow>
              </TableBody>
            </Table>
          </Paper>
        </>
      ) : null}
    </Box>
  );
}
