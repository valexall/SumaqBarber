const API_BASE_URL = import.meta.env.VITE_API_URL || '/api/v1'
const REQUEST_TIMEOUT_MS = 10000

const WAIT_FOR_API = import.meta.env.VITE_WAIT_FOR_API === 'true'
const READY_WINDOW_MS = 10 * 60 * 1000
let lastApiResponse = 0
let warmupRequest

async function waitForApi(signal) {
  signal?.throwIfAborted()
  if (!WAIT_FOR_API || Date.now() - lastApiResponse < READY_WINDOW_MS) return
  if (!warmupRequest) {
    warmupRequest = (async () => {
      const deadline = Date.now() + 90000
      while (Date.now() < deadline) {
        try {
          const response = await fetch(`${API_BASE_URL}/health`, {
            cache: 'no-store',
            signal: AbortSignal.timeout(Math.max(1, Math.min(10000, deadline - Date.now()))),
          })
          if (response.ok && (await response.json())?.status === 'ok') {
            lastApiResponse = Date.now()
            return
          }
        } catch {
          // The free instance may still be starting.
        }
        await new Promise((resolve) => setTimeout(resolve, 2000))
      }
      const error = new Error('El servidor sigue iniciando. Intenta nuevamente.')
      error.status = 503
      throw error
    })().finally(() => { warmupRequest = undefined })
  }
  await warmupRequest
  signal?.throwIfAborted()
}
const DIRECTORY_CACHE_TTL_MS = 5 * 60 * 1000
const LIVE_CACHE_TTL_MS = 10 * 1000
const responseCache = new Map()

async function requestJson(endpoint, options = {}) {
  const { headers = {}, loginRequest = false, signal, ...fetchOptions } = options
  await waitForApi(signal)
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS)
  const abort = () => controller.abort()
  if (signal?.aborted) abort()
  else signal?.addEventListener('abort', abort, { once: true })
  try {
    const response = await fetch(`${API_BASE_URL}${endpoint}`, {
      ...fetchOptions,
      credentials: 'include',
      headers: {
        Accept: 'application/json',
        'X-Sumaq-Request': '1',
        ...(options.body ? { 'Content-Type': 'application/json' } : {}),
        ...headers,
      },
      signal: controller.signal,
    })
    const payload = response.status === 204 ? null : await response.json().catch(() => null)
    if (response.status === 503 || (response.status !== 204 && !payload)) {
      lastApiResponse = 0
      const error = new Error(payload?.message || 'El servidor no está disponible. Intenta nuevamente.')
      error.status = 503
      throw error
    }
    lastApiResponse = Date.now()
    if (!response.ok) {
      if (response.status === 401 && !loginRequest) {
        responseCache.clear()
        window.dispatchEvent(new Event('sumaq:session-expired'))
      }
      const error = new Error(payload?.message || `La solicitud falló (${response.status}).`)
      error.status = response.status
      throw error
    }
    return payload
  } catch (error) {
    if ((error.name === 'AbortError' && !signal?.aborted) || error instanceof TypeError) {
      lastApiResponse = 0
      const connectionError = new Error('No se pudo conectar con el servidor. Intenta nuevamente.', { cause: error })
      connectionError.status = 503
      throw connectionError
    }
    throw error
  } finally {
    clearTimeout(timer)
    signal?.removeEventListener('abort', abort)
  }
}

export const login = async (credential, password) => {
  const payload = await requestJson('/auth/admin/login', {
    method: 'POST',
    loginRequest: true,
    body: JSON.stringify({ credential, password }),
  })
  responseCache.clear()
  return payload?.user
}

let profileRequest
export const getProfile = () => {
  if (!profileRequest) profileRequest = requestJson('/auth/admin/me').then((payload) => payload?.data).finally(() => { profileRequest = undefined })
  return profileRequest
}
export const logout = async () => {
  try {
    return await requestJson('/auth/admin/logout', { method: 'POST' })
  } finally {
    responseCache.clear()
  }
}
const cachedGet = (key, loader, ttlMs) => {
  const cached = responseCache.get(key)
  if (cached && Date.now() - cached.createdAt < ttlMs) return cached.promise

  const promise = loader().catch((error) => {
    if (responseCache.get(key)?.promise === promise) responseCache.delete(key)
    throw error
  })
  responseCache.set(key, { createdAt: Date.now(), promise })
  return promise
}

const primeCache = (key, value) => {
  responseCache.set(key, { createdAt: Date.now(), promise: Promise.resolve(value) })
}

const primeDashboardCache = (dashboard) => {
  primeCache('barbers', dashboard.barbers || [])
  primeCache('customers', dashboard.customers || [])
  primeCache('services', dashboard.services || [])
  primeCache('appointments:limit=50', dashboard.appointments || [])
  primeCache('dashboard', dashboard)
}

const invalidateCache = (...prefixes) => {
  for (const key of responseCache.keys()) {
    if (prefixes.some((prefix) => key.startsWith(prefix))) responseCache.delete(key)
  }
}

const getDirectory = (type, force, state) => {
  const key = `${type}:${state}`
  if (force) responseCache.delete(key)
  return cachedGet(key, async () => (await requestJson(`/admin/${type}?state=${encodeURIComponent(state)}`))?.data || [], DIRECTORY_CACHE_TTL_MS)
}
export const getBarbers = (force = false, state = 'active') => getDirectory('barbers', force, state)
export const getCustomers = (force = false, state = 'active') => getDirectory('customers', force, state)
export const getServices = (force = false, state = 'active') => getDirectory('services', force, state)

export const getSummary = (forceRefresh = false) => {
  if (forceRefresh) responseCache.delete('summary')
  return cachedGet('summary', async () => (await requestJson('/admin/dashboard/summary'))?.data, LIVE_CACHE_TTL_MS)
}

export const saveRecord = async (type, data, id) => {
  const payload = await requestJson(id ? `/admin/${type}/${id}` : `/admin/${type}`, {
    method: id ? 'PUT' : 'POST', body: JSON.stringify(data),
  })
  invalidateCache(type, 'summary', 'dashboard', 'bootstrap', 'appointments:')
  return payload?.data
}

export const setRecordActive = async (type, id, active) => {
  const payload = await requestJson(`/admin/${type}/${id}${active ? '/restore' : ''}`, { method: active ? 'PATCH' : 'DELETE' })
  invalidateCache(type, 'summary', 'dashboard', 'bootstrap', 'appointments:')
  return payload
}

export const getAdminAvailability = async (filters, signal) => {
  const query = new URLSearchParams(Object.entries(filters).filter(([, value]) => value))
  return (await requestJson(`/admin/appointments/availability?${query}`, { signal }))?.data
}

export const saveAppointment = async (data, id) => {
  const payload = await requestJson(id ? `/admin/appointments/${id}` : '/admin/appointments', { method: id ? 'PATCH' : 'POST', body: JSON.stringify(data) })
  invalidateCache('appointments:', 'dashboard', 'summary', 'customers', 'barbers', 'bootstrap')
  return payload?.data
}

export const getDashboard = (forceRefresh = false) => {
  if (forceRefresh) invalidateCache('dashboard', 'appointments:', 'customers', 'barbers', 'bootstrap')
  return cachedGet('dashboard', async () => {
    const dashboard = (await requestJson('/admin/dashboard'))?.data || {
      appointments: [], barbers: [], customers: [], services: [],
    }
    primeDashboardCache(dashboard)
    return dashboard
  }, LIVE_CACHE_TTL_MS)
}

export const getAdminBootstrap = () => cachedGet('bootstrap', async () => {
  const data = (await requestJson('/admin/bootstrap'))?.data
  if (data?.dashboard) primeDashboardCache(data.dashboard)
  return data
}, LIVE_CACHE_TTL_MS)

export const getAppointments = (filters = {}, forceRefresh = false) => {
  const params = new URLSearchParams()
  Object.entries(filters).forEach(([key, value]) => {
    if (value) params.set(key, value)
  })
  const query = params.toString()
  const cacheKey = `appointments:${query}`
  if (forceRefresh) responseCache.delete(cacheKey)
  return cachedGet(cacheKey, async () => {
    const payload = await requestJson(`/appointments${query ? `?${query}` : ''}`)
    return payload?.data || []
  }, LIVE_CACHE_TTL_MS)
}

export const updateAppointmentStatus = async (id, status, notes) => {
  const payload = await requestJson(`/admin/appointments/${id}/status`, {
    method: 'PATCH',
    body: JSON.stringify({ status, notes }),
  })
  invalidateCache('appointments:', 'dashboard', 'summary', 'customers', 'bootstrap')
  return payload?.data
}

export const getPayments = (page = 1) => requestJson(`/admin/payments?page=${page}`).then((payload) => payload?.data || [])
export const paymentAction = async (id, action) => {
  const payload = await requestJson(`/admin/payments/${id}/${action}`, { method:'POST' })
  invalidateCache('appointments:', 'dashboard', 'summary', 'customers')
  return payload?.data
}
export const recordOnsitePayment = async (appointmentId) => {
  const payload = await requestJson('/admin/payments/presencial', { method:'POST', body: JSON.stringify({ appointmentId }) })
  invalidateCache('appointments:', 'dashboard', 'summary', 'customers')
  return payload?.data
}
