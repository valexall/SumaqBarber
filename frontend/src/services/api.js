const API_BASE_URL = import.meta.env.VITE_API_URL || '/api/v1'
const DEFAULT_TIMEOUT_MS = 8000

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

export async function requestJson(endpoint, options = {}) {
  const { timeout = DEFAULT_TIMEOUT_MS, headers = {}, signal, portal = 'customer', loginRequest = false, ...fetchOptions } = options
  await waitForApi(signal)
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeout)
  const abort = () => controller.abort()
  if (signal?.aborted) abort()
  else signal?.addEventListener('abort', abort, { once: true })

  try {
    const requestHeaders = { Accept: 'application/json', ...headers, 'X-Sumaq-Request': '1' }
    if (fetchOptions.body && !requestHeaders['Content-Type']) {
      requestHeaders['Content-Type'] = 'application/json'
    }
    const response = await fetch(`${API_BASE_URL}${endpoint}`, {
      ...fetchOptions,
      credentials: 'include',
      headers: requestHeaders,
      signal: controller.signal,
    })
    const payload = response.status === 204 ? null : await response.json().catch((error) => {
      if (error.name === 'AbortError') throw error
      return null
    })
    if (response.status === 503 || (response.status !== 204 && !payload)) {
      lastApiResponse = 0
      const error = new Error(payload?.message || 'El servidor no está disponible. Intenta nuevamente.')
      error.status = 503
      throw error
    }
    lastApiResponse = Date.now()
    if (!response.ok) {
      if (response.status === 401 && !loginRequest) window.dispatchEvent(new Event(`sumaq:${portal}-session-expired`))
      const error = new Error(payload?.message || `La solicitud falló (${response.status}).`)
      error.status = response.status
      throw error
    }
    return payload
  } catch (error) {
    if (error.name === 'AbortError' && !signal?.aborted) {
      lastApiResponse = 0
      const timeoutError = new Error('La solicitud tardó demasiado. Verifica tu conexión e intenta nuevamente.', { cause: error })
      timeoutError.status = 503
      throw timeoutError
    }
    if (error instanceof TypeError) {
      lastApiResponse = 0
      const connectionError = new Error('No se pudo conectar con el servidor.', { cause: error })
      connectionError.status = 503
      throw connectionError
    }
    throw error
  } finally {
    clearTimeout(timer)
    signal?.removeEventListener('abort', abort)
  }
}

let catalogRequest
let catalogExpiresAt = 0
export function fetchServices(force = false) {
  if (force) catalogRequest = undefined
  if (catalogRequest && Date.now() < catalogExpiresAt) return catalogRequest
  catalogExpiresAt = Date.now() + 60_000
  catalogRequest = requestJson('/services', force ? { cache: 'no-store' } : {}).then((payload) => payload?.data || []).catch((error) => {
    catalogRequest = undefined
    throw error
  })
  return catalogRequest
}

export async function fetchBarbers() {
  const payload = await requestJson('/services/barbers')
  return payload?.data || []
}

export async function createAppointment(bookingData) {
  const payload = await requestJson('/appointments', {
    method: 'POST',
    body: JSON.stringify(bookingData),
    timeout: 10000,
  })
  return payload.data
}

export async function fetchAvailability({ date, serviceId, barberId }, signal) {
  const query = new URLSearchParams({ date, serviceId })
  if (barberId && barberId !== 'any') query.set('barberId', barberId)
  const payload = await requestJson(`/appointments/availability?${query}`, { signal })
  return payload?.data || { slots: [] }
}

export async function loginUser({ identifier, credential, password }, portal = 'customer') {
  const payload = await requestJson(`/auth/${portal}/login`, {
    method: 'POST',
    portal, loginRequest: true,
    body: JSON.stringify({ credential: credential || identifier, password }),
  })
  return payload
}

export async function logoutUser(portal = 'customer') {
  await requestJson(`/auth/${portal}/logout`, { method: 'POST', portal })
}

export async function fetchMyAppointments() {
  const payload = await requestJson('/appointments/my-appointments')
  return payload?.data || []
}

export async function cancelUserAppointment(appointmentId) {
  const payload = await requestJson(`/appointments/${appointmentId}/cancel`, { method: 'PATCH' })
  return payload?.data
}

const profileRequests = new Map()
export function fetchMyProfile(portal = 'customer') {
  if (!profileRequests.has(portal)) {
    const promise = requestJson(`/auth/${portal}/me`, { portal }).then((payload) => payload?.data).finally(() => { profileRequests.delete(portal) })
    profileRequests.set(portal, promise)
  }
  return profileRequests.get(portal)
}

export async function updateMyProfile(data) {
  const payload = await requestJson('/auth/customer/profile', { method: 'PUT', body: JSON.stringify(data) })
  return payload?.data
}

export async function fetchBarberAppointments(filters = {}) {
  const query = new URLSearchParams()
  for (const [key, value] of Object.entries(filters)) {
    if (value && value !== 'ALL') query.set(key, value)
  }
  const payload = await requestJson(`/appointments/barber${query.size ? `?${query}` : ''}`, { portal: 'barber' })
  return payload?.data || []
}

export async function fetchBarberStats(date) {
  const query = date ? `?date=${encodeURIComponent(date)}` : ''
  const payload = await requestJson(`/appointments/barber/stats${query}`, { portal: 'barber' })
  return payload?.data
}

export async function updateAppointmentStatus(appointmentId, status, notes) {
  const payload = await requestJson(`/appointments/${appointmentId}/status`, {
    method: 'PATCH',
    portal: 'barber',
    body: JSON.stringify({ status, notes }),
  })
  return payload?.data
}

export async function fetchAdminBarbers() {
  const payload = await requestJson('/admin/barbers')
  return payload?.data || []
}

export async function createAdminBarber(barberData) {
  const payload = await requestJson('/admin/barbers', {
    method: 'POST',
    body: JSON.stringify(barberData),
  })
  return payload?.data
}

export async function deleteAdminBarber(barberId) {
  return requestJson(`/admin/barbers/${barberId}`, { method: 'DELETE' })
}

export async function fetchAdminCustomers() {
  const payload = await requestJson('/admin/customers')
  return payload?.data || []
}
