const API_BASE_URL = import.meta.env.VITE_API_URL || '/api/v1'
const REQUEST_TIMEOUT_MS = 10000
const DIRECTORY_CACHE_TTL_MS = 5 * 60 * 1000
const LIVE_CACHE_TTL_MS = 10 * 1000
const responseCache = new Map()

async function requestJson(endpoint, options = {}) {
  const { headers = {}, ...fetchOptions } = options
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS)
  try {
    const response = await fetch(`${API_BASE_URL}${endpoint}`, {
      ...fetchOptions,
      credentials: 'include',
      headers: {
        Accept: 'application/json',
        ...(options.body ? { 'Content-Type': 'application/json' } : {}),
        ...headers,
      },
      signal: controller.signal,
    })
    const payload = response.status === 204 ? null : await response.json().catch(() => null)
    if (!response.ok) {
      if (response.status === 401) {
        responseCache.clear()
        window.dispatchEvent(new Event('sumaq:session-expired'))
      }
      throw new Error(payload?.message || `La solicitud falló (${response.status}).`)
    }
    return payload
  } catch (error) {
    if (error.name === 'AbortError') throw new Error('La solicitud tardó demasiado. Intenta nuevamente.', { cause: error })
    throw error
  } finally {
    clearTimeout(timer)
  }
}

export const login = async (credential, password) => {
  const payload = await requestJson('/auth/login', {
    method: 'POST',
    body: JSON.stringify({ credential, password }),
  })
  responseCache.clear()
  return payload?.user
}

let profileRequest
export const getProfile = () => {
  if (!profileRequest) profileRequest = requestJson('/auth/me').then((payload) => payload?.data).finally(() => { profileRequest = undefined })
  return profileRequest
}
export const logout = async () => {
  try {
    return await requestJson('/auth/logout', { method: 'POST' })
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

export const getBarbers = (force = false) => {
  if (force) responseCache.delete('barbers')
  return cachedGet(
  'barbers',
  async () => (await requestJson('/admin/barbers'))?.data || [],
  DIRECTORY_CACHE_TTL_MS,
  )
}
export const getCustomers = (force = false) => {
  if (force) responseCache.delete('customers')
  return cachedGet(
  'customers',
  async () => (await requestJson('/admin/customers'))?.data || [],
  DIRECTORY_CACHE_TTL_MS,
  )
}
export const getServices = (force = false) => {
  if (force) responseCache.delete('services')
  return cachedGet(
  'services',
  async () => (await requestJson('/services'))?.data || [],
  DIRECTORY_CACHE_TTL_MS,
  )
}

export const getSummary = (forceRefresh = false) => {
  if (forceRefresh) responseCache.delete('summary')
  return cachedGet('summary', async () => (await requestJson('/admin/dashboard/summary'))?.data, LIVE_CACHE_TTL_MS)
}

export const saveBarber = async (data, id) => {
  const payload = await requestJson(id ? `/admin/barbers/${id}` : '/admin/barbers', {
    method: id ? 'PUT' : 'POST', body: JSON.stringify(data),
  })
  invalidateCache('barbers', 'summary', 'dashboard', 'bootstrap')
  return payload?.data
}

export const deactivateBarber = async (id) => {
  const payload = await requestJson(`/admin/barbers/${id}`, { method: 'DELETE' })
  invalidateCache('barbers', 'summary', 'dashboard', 'bootstrap', 'appointments:')
  return payload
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
  const payload = await requestJson(`/appointments/${id}/status`, {
    method: 'PATCH',
    body: JSON.stringify({ status, notes }),
  })
  invalidateCache('appointments:', 'dashboard', 'summary', 'customers', 'bootstrap')
  return payload?.data
}
