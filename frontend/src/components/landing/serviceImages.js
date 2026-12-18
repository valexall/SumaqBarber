export function getServiceImage(name = '') {
  const normalized = name.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
  if (/capilar|tratamiento|ritual/.test(normalized)) return '/images/service-treatment.webp'
  if (normalized.includes('corte') && normalized.includes('barba')) return '/images/service-combo.webp'
  if (normalized.includes('barba')) return '/images/service-beard.webp'
  return '/images/service-cut.webp'
}
