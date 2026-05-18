import { useEffect, useMemo, useState } from 'react'
import {
  Alert,
  Box,
  Button,
  Card,
  CardActions,
  CardContent,
  Chip,
  CircularProgress,
  Container,
  Divider,
  FormControl,
  InputLabel,
  MenuItem,
  Pagination,
  Select,
  Stack,
  Tab,
  Tabs,
  TextField,
  Typography,
} from '@mui/material'
import { logEvent } from './utils/logger'
import './App.css'

const API_URL = 'http://4.224.186.213/evaluation-service/notifications'
const VIEWED_KEY = 'campus.viewedIds'
const TOKEN_KEY = 'campus.apiToken'
const TYPE_WEIGHT = {
  Placement: 3,
  Result: 2,
  Event: 1,
}
const TYPE_OPTIONS = ['All', 'Placement', 'Result', 'Event']

const buildUrl = ({ limit, page, type }) => {
  const url = new URL(API_URL)

  if (limit) {
    url.searchParams.set('limit', String(limit))
  }

  if (page) {
    url.searchParams.set('page', String(page))
  }

  if (type && type !== 'All') {
    url.searchParams.set('notification_type', type)
  }

  return url.toString()
}

const parseTimestamp = (raw) => {
  if (!raw) {
    return null
  }

  const normalized = raw.includes('T') ? raw : raw.replace(' ', 'T')
  const date = new Date(normalized)

  if (Number.isNaN(date.getTime())) {
    return null
  }

  return date
}

const formatTimestamp = (raw) => {
  const date = parseTimestamp(raw)

  if (!date) {
    return 'Unknown time'
  }

  return date.toLocaleString()
}

const loadViewedIds = () => {
  if (typeof window === 'undefined') {
    return new Set()
  }

  try {
    const stored = window.localStorage.getItem(VIEWED_KEY)
    const parsed = stored ? JSON.parse(stored) : []
    return new Set(Array.isArray(parsed) ? parsed : [])
  } catch {
    return new Set()
  }
}

const loadToken = () => {
  if (typeof window === 'undefined') {
    return ''
  }

  try {
    return window.localStorage.getItem(TOKEN_KEY) || ''
  } catch {
    return ''
  }
}

const saveToken = (token) => {
  if (typeof window === 'undefined') {
    return
  }

  try {
    if (!token) {
      window.localStorage.removeItem(TOKEN_KEY)
    } else {
      window.localStorage.setItem(TOKEN_KEY, token)
    }
  } catch {
    return
  }
}

const saveViewedIds = (set) => {
  if (typeof window === 'undefined') {
    return
  }

  try {
    window.localStorage.setItem(VIEWED_KEY, JSON.stringify([...set]))
  } catch {
    return
  }
}

const getTypeColor = (type) => {
  if (type === 'Placement') {
    return 'success'
  }

  if (type === 'Result') {
    return 'warning'
  }

  if (type === 'Event') {
    return 'info'
  }

  return 'default'
}

const rankByPriority = (items) => {
  return [...items].sort((a, b) => {
    const weightA = TYPE_WEIGHT[a.Type] || 0
    const weightB = TYPE_WEIGHT[b.Type] || 0

    if (weightA !== weightB) {
      return weightB - weightA
    }

    const timeA = parseTimestamp(a.Timestamp)
    const timeB = parseTimestamp(b.Timestamp)
    const valueA = timeA ? timeA.getTime() : 0
    const valueB = timeB ? timeB.getTime() : 0

    return valueB - valueA
  })
}

const NotificationCard = ({ item, isViewed, onMarkViewed }) => {
  return (
    <Card variant="outlined" className="notification-card">
      <CardContent>
        <Stack direction="row" spacing={1} sx={{ alignItems: 'center' }} flexWrap="wrap">
          <Chip
            label={item.Type || 'Unknown'}
            size="small"
            color={getTypeColor(item.Type)}
          />
          <Chip
            label={isViewed ? 'Viewed' : 'New'}
            size="small"
            color={isViewed ? 'default' : 'primary'}
            variant={isViewed ? 'outlined' : 'filled'}
          />
          <Typography variant="caption" color="text.secondary">
            {formatTimestamp(item.Timestamp)}
          </Typography>
        </Stack>
        <Typography variant="h6" sx={{ mt: 1 }}>
          {item.Message || 'No message'}
        </Typography>
        <Typography variant="body2" color="text.secondary">
          ID: {item.ID}
        </Typography>
      </CardContent>
      <CardActions>
        <Button
          size="small"
          variant="text"
          disabled={isViewed}
          onClick={() => onMarkViewed(item.ID)}
        >
          {isViewed ? 'Already viewed' : 'Mark as viewed'}
        </Button>
      </CardActions>
    </Card>
  )
}

function App() {
  const [activeTab, setActiveTab] = useState(0)
  const [viewedIds, setViewedIds] = useState(() => loadViewedIds())
  const [apiToken, setApiToken] = useState(() => loadToken())
  const [limit, setLimit] = useState(10)
  const [page, setPage] = useState(1)
  const [typeFilter, setTypeFilter] = useState('All')
  const [priorityCount, setPriorityCount] = useState(10)
  const [priorityTypeFilter, setPriorityTypeFilter] = useState('All')
  const [allRefreshToken, setAllRefreshToken] = useState(0)
  const [priorityRefreshToken, setPriorityRefreshToken] = useState(0)

  const [allState, setAllState] = useState({
    items: [],
    loading: false,
    error: '',
    lastUpdated: null,
  })
  const [priorityState, setPriorityState] = useState({
    items: [],
    loading: false,
    error: '',
    lastUpdated: null,
  })

  useEffect(() => {
    saveToken(apiToken)
  }, [apiToken])

  useEffect(() => {
    let isActive = true
    const controller = new AbortController()

    const loadAll = async () => {
      const url = buildUrl({ limit, page, type: typeFilter })
      const token = apiToken.trim()

      if (!token) {
        setAllState((prev) => ({
          ...prev,
          loading: false,
          error: 'API token missing. Add it below to fetch notifications.',
        }))
        return
      }

      setAllState((prev) => ({ ...prev, loading: true, error: '' }))
      logEvent('notifications.all.fetch.start', { url })

      try {
        const headers = { Authorization: `Bearer ${token}` }

        const response = await fetch(url, {
          headers,
          signal: controller.signal,
        })

        if (!response.ok) {
          throw new Error(`Request failed with status ${response.status}`)
        }

        const data = await response.json()
        const items = Array.isArray(data.notifications)
          ? data.notifications
          : []

        if (isActive) {
          setAllState({
            items,
            loading: false,
            error: '',
            lastUpdated: new Date().toISOString(),
          })
        }

        logEvent('notifications.all.fetch.success', {
          count: items.length,
        })
      } catch (error) {
        if (!isActive) {
          return
        }

        if (error.name === 'AbortError') {
          return
        }

        setAllState((prev) => ({
          ...prev,
          loading: false,
          error: error.message || 'Failed to load notifications',
        }))
        logEvent('notifications.all.fetch.error', {
          message: error.message,
        })
      }
    }

    loadAll()

    return () => {
      isActive = false
      controller.abort()
    }
  }, [limit, page, typeFilter, allRefreshToken])

  useEffect(() => {
    let isActive = true
    const controller = new AbortController()
    const dynamicLimit = Math.max(priorityCount * 3, 30)

    const loadPriority = async () => {
      const url = buildUrl({
        limit: dynamicLimit,
        page: 1,
        type: priorityTypeFilter,
      })
      const token = apiToken.trim()

      if (!token) {
        setPriorityState((prev) => ({
          ...prev,
          loading: false,
          error: 'API token missing. Add it below to fetch notifications.',
        }))
        return
      }

      setPriorityState((prev) => ({ ...prev, loading: true, error: '' }))
      logEvent('notifications.priority.fetch.start', { url })

      try {
        const headers = { Authorization: `Bearer ${token}` }

        const response = await fetch(url, {
          headers,
          signal: controller.signal,
        })

        if (!response.ok) {
          throw new Error(`Request failed with status ${response.status}`)
        }

        const data = await response.json()
        const items = Array.isArray(data.notifications)
          ? data.notifications
          : []

        if (isActive) {
          setPriorityState({
            items,
            loading: false,
            error: '',
            lastUpdated: new Date().toISOString(),
          })
        }

        logEvent('notifications.priority.fetch.success', {
          count: items.length,
        })
      } catch (error) {
        if (!isActive) {
          return
        }

        if (error.name === 'AbortError') {
          return
        }

        setPriorityState((prev) => ({
          ...prev,
          loading: false,
          error: error.message || 'Failed to load notifications',
        }))
        logEvent('notifications.priority.fetch.error', {
          message: error.message,
        })
      }
    }

    loadPriority()

    return () => {
      isActive = false
      controller.abort()
    }
  }, [priorityCount, priorityTypeFilter, priorityRefreshToken])

  const markViewed = (id) => {
    setViewedIds((prev) => {
      const next = new Set(prev)
      next.add(id)
      saveViewedIds(next)
      return next
    })
  }

  const priorityList = useMemo(() => {
    const unread = priorityState.items.filter((item) => !viewedIds.has(item.ID))
    const ranked = rankByPriority(unread)
    return ranked.slice(0, priorityCount)
  }, [priorityState.items, viewedIds, priorityCount])

  return (
    <Box className="app-shell">
      <Container maxWidth="lg">
        <Box className="hero-panel">
          <Typography variant="overline" sx={{ letterSpacing: 2 }}>
            Campus Hiring Dashboard
          </Typography>
          <Typography variant="h3" component="h1" sx={{ mt: 1 }}>
            Notifications that stay on top
          </Typography>
          <Typography variant="body1" color="text.secondary" sx={{ mt: 1 }}>
            Track placements, results, and events without losing the most
            important updates.
          </Typography>
          <Stack
            direction={{ xs: 'column', sm: 'row' }}
            spacing={2}
            sx={{ mt: 3, alignItems: { sm: 'center' } }}
          >
            <Chip label="Priority based on type + recency" color="primary" />
            <Chip label="No login required" variant="outlined" />
            <Chip label="Material UI only" variant="outlined" />
          </Stack>
        </Box>

        <Box className="system-panel">
          <Typography variant="h5" component="h2">
            Notification system snapshot
          </Typography>
          <Typography variant="body2" color="text.secondary" sx={{ mt: 1 }}>
            Simple steps that keep the priority inbox clear and up to date.
          </Typography>
          <Stack
            direction={{ xs: 'column', md: 'row' }}
            spacing={2}
            sx={{ mt: 2 }}
          >
            <Card variant="outlined" className="system-card">
              <CardContent>
                <Typography variant="subtitle1">Collect updates</Typography>
                <Typography variant="body2" color="text.secondary">
                  Pull the latest notifications from the API and keep them ready for
                  sorting.
                </Typography>
              </CardContent>
            </Card>
            <Card variant="outlined" className="system-card">
              <CardContent>
                <Typography variant="subtitle1">Sort by importance</Typography>
                <Typography variant="body2" color="text.secondary">
                  Placements come first, then results, then events. Newer items stay
                  higher in the list.
                </Typography>
              </CardContent>
            </Card>
            <Card variant="outlined" className="system-card">
              <CardContent>
                <Typography variant="subtitle1">Remember what you saw</Typography>
                <Typography variant="body2" color="text.secondary">
                  Mark items as viewed so fresh notifications are easy to spot.
                </Typography>
              </CardContent>
            </Card>
          </Stack>
        </Box>

        <Box className="demo-panel">
          <Typography variant="h5" component="h2">
            Demo notifications
          </Typography>
          <Typography variant="body2" color="text.secondary" sx={{ mt: 1 }}>
            Sample cards to show how important updates appear for students.
          </Typography>
          <Stack
            direction={{ xs: 'column', md: 'row' }}
            spacing={2}
            sx={{ mt: 2 }}
          >
            <Card variant="outlined" className="demo-card">
              <CardContent>
                <Stack direction="row" spacing={1} sx={{ alignItems: 'center' }}>
                  <Chip label="Placement" color="success" size="small" />
                  <Chip label="New" color="primary" size="small" />
                </Stack>
                <Typography variant="h6" sx={{ mt: 1 }}>
                  Afford Medicals visit
                </Typography>
                <Typography variant="body2" color="text.secondary" sx={{ mt: 1 }}>
                  Date: June 15, 2026
                </Typography>
                <Typography variant="body2" color="text.secondary">
                  Requirements: Resume, govt ID, 60%+ in all semesters, basic
                  aptitude test.
                </Typography>
              </CardContent>
            </Card>
            <Card variant="outlined" className="demo-card">
              <CardContent>
                <Stack direction="row" spacing={1} sx={{ alignItems: 'center' }}>
                  <Chip label="Placement" color="success" size="small" />
                  <Chip label="New" color="primary" size="small" />
                </Stack>
                <Typography variant="h6" sx={{ mt: 1 }}>
                  Presidio hiring drive
                </Typography>
                <Typography variant="body2" color="text.secondary" sx={{ mt: 1 }}>
                  Date: June 21, 2026
                </Typography>
                <Typography variant="body2" color="text.secondary">
                  Requirements: Resume, 65%+ in 10th/12th, basic coding round,
                  system with webcam.
                </Typography>
              </CardContent>
            </Card>
          </Stack>
        </Box>

        <Box className="panel">
          <Tabs
            value={activeTab}
            onChange={(_, value) => setActiveTab(value)}
            textColor="primary"
            indicatorColor="primary"
          >
            <Tab label="All notifications" />
            <Tab label="Priority inbox" />
          </Tabs>
          <Divider />

          <Box sx={{ mt: 2 }}>
            <Stack
              direction={{ xs: 'column', md: 'row' }}
              spacing={2}
              sx={{ alignItems: { md: 'center' } }}
            >
              <TextField
                size="small"
                label="API token"
                placeholder="Paste the provided token"
                value={apiToken}
                onChange={(event) => setApiToken(event.target.value)}
                type="password"
                sx={{ minWidth: { xs: '100%', md: 320 } }}
              />
              <Button variant="outlined" onClick={() => setApiToken('')}>
                Clear token
              </Button>
              <Typography variant="caption" color="text.secondary">
                Token is stored locally in your browser.
              </Typography>
            </Stack>
          </Box>

          {activeTab === 0 ? (
            <Box sx={{ mt: 3 }}>
              <Stack
                direction={{ xs: 'column', md: 'row' }}
                spacing={2}
                sx={{ alignItems: { md: 'center' } }}
              >
                <FormControl size="small" sx={{ minWidth: 160 }}>
                  <InputLabel>Type</InputLabel>
                  <Select
                    value={typeFilter}
                    label="Type"
                    onChange={(event) => {
                      setPage(1)
                      setTypeFilter(event.target.value)
                    }}
                  >
                    {TYPE_OPTIONS.map((option) => (
                      <MenuItem key={option} value={option}>
                        {option}
                      </MenuItem>
                    ))}
                  </Select>
                </FormControl>
                <TextField
                  size="small"
                  label="Limit"
                  type="number"
                  value={limit}
                  onChange={(event) => {
                    const value = Number(event.target.value)
                    setLimit(Number.isNaN(value) ? 10 : Math.max(1, value))
                    setPage(1)
                  }}
                  slotProps={{ input: { min: 1, max: 50 } }}
                />
                <Button
                  variant="outlined"
                  onClick={() => setAllRefreshToken((prev) => prev + 1)}
                >
                  Refresh
                </Button>
                <Box sx={{ flex: 1 }} />
                <Typography variant="caption" color="text.secondary">
                  {allState.lastUpdated
                    ? `Updated ${formatTimestamp(allState.lastUpdated)}`
                    : 'No refresh yet'}
                </Typography>
              </Stack>

              {allState.loading ? (
                <Box className="state-center">
                  <CircularProgress size={32} />
                  <Typography variant="body2">Loading notifications...</Typography>
                </Box>
              ) : null}

              {allState.error ? (
                <Alert severity="error" sx={{ mt: 2 }}>
                  {allState.error}
                </Alert>
              ) : null}

              {!allState.loading && !allState.error && allState.items.length === 0 ? (
                <Alert severity="info" sx={{ mt: 2 }}>
                  No notifications found for the selected filter.
                </Alert>
              ) : null}

              <Stack spacing={2} sx={{ mt: 3 }}>
                {allState.items.map((item) => (
                  <NotificationCard
                    key={item.ID}
                    item={item}
                    isViewed={viewedIds.has(item.ID)}
                    onMarkViewed={markViewed}
                  />
                ))}
              </Stack>

              <Stack direction="row" sx={{ mt: 3, justifyContent: 'space-between' }}>
                <Pagination
                  page={page}
                  onChange={(_, value) => setPage(value)}
                  color="primary"
                />
                <Typography variant="caption" color="text.secondary">
                  Showing {allState.items.length} notifications
                </Typography>
              </Stack>
            </Box>
          ) : (
            <Box sx={{ mt: 3 }}>
              <Stack
                direction={{ xs: 'column', md: 'row' }}
                spacing={2}
                sx={{ alignItems: { md: 'center' } }}
              >
                <FormControl size="small" sx={{ minWidth: 160 }}>
                  <InputLabel>Type</InputLabel>
                  <Select
                    value={priorityTypeFilter}
                    label="Type"
                    onChange={(event) => setPriorityTypeFilter(event.target.value)}
                  >
                    {TYPE_OPTIONS.map((option) => (
                      <MenuItem key={option} value={option}>
                        {option}
                      </MenuItem>
                    ))}
                  </Select>
                </FormControl>
                <TextField
                  size="small"
                  label="Top N"
                  type="number"
                  value={priorityCount}
                  onChange={(event) => {
                    const value = Number(event.target.value)
                    setPriorityCount(Number.isNaN(value) ? 10 : Math.max(1, value))
                  }}
                  slotProps={{ input: { min: 1, max: 20 } }}
                />
                <Button
                  variant="outlined"
                  onClick={() => setPriorityRefreshToken((prev) => prev + 1)}
                >
                  Refresh
                </Button>
                <Box sx={{ flex: 1 }} />
                <Typography variant="caption" color="text.secondary">
                  {priorityState.lastUpdated
                    ? `Updated ${formatTimestamp(priorityState.lastUpdated)}`
                    : 'No refresh yet'}
                </Typography>
              </Stack>

              {priorityState.loading ? (
                <Box className="state-center">
                  <CircularProgress size={32} />
                  <Typography variant="body2">Loading priority list...</Typography>
                </Box>
              ) : null}

              {priorityState.error ? (
                <Alert severity="error" sx={{ mt: 2 }}>
                  {priorityState.error}
                </Alert>
              ) : null}

              {!priorityState.loading && !priorityState.error && priorityList.length === 0 ? (
                <Alert severity="info" sx={{ mt: 2 }}>
                  No unread notifications for the priority inbox.
                </Alert>
              ) : null}

              <Stack spacing={2} sx={{ mt: 3 }}>
                {priorityList.map((item) => (
                  <NotificationCard
                    key={item.ID}
                    item={item}
                    isViewed={viewedIds.has(item.ID)}
                    onMarkViewed={markViewed}
                  />
                ))}
              </Stack>
            </Box>
          )}
        </Box>
      </Container>
    </Box>
  )
}

export default App
