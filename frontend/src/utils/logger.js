const inMemoryLogs = []

export function logEvent(eventName, payload = {}) {
  inMemoryLogs.push({
    eventName,
    payload,
    timestamp: new Date().toISOString(),
  })
}

export function getLogs() {
  return [...inMemoryLogs]
}
