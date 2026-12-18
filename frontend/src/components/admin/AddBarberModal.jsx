import { useRef, useState } from 'react'
import { X, UserPlus, Scissors, Mail, Phone, Lock, Sparkles, Award, Loader2, AlertCircle } from 'lucide-react'
import { createAdminBarber } from '../../services/api'
import { useDialogFocus } from '../../hooks/useDialogFocus'

export function AddBarberModal({ isOpen, onClose, onBarberCreated }) {
  const [firstName, setFirstName] = useState('')
  const [lastName, setLastName] = useState('')
  const [email, setEmail] = useState('')
  const [phone, setPhone] = useState('')
  const [password, setPassword] = useState('')
  const [bio, setBio] = useState('')
  const [experience, setExperience] = useState('5')
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [errorMsg, setErrorMsg] = useState('')
  const dialogRef = useRef(null)
  useDialogFocus(dialogRef, isOpen)

  if (!isOpen) return null

  const handleSubmit = async (e) => {
    e.preventDefault()
    setErrorMsg('')

    if (!firstName.trim() || !lastName.trim() || !email.trim()) {
      setErrorMsg('Nombre, apellido y correo son obligatorios.')
      return
    }

    if (password.length < 12) {
      setErrorMsg('La contraseña temporal debe tener al menos 12 caracteres.')
      return
    }
    setIsSubmitting(true)

    try {
      const newBarber = await createAdminBarber(
        {
          firstName: firstName.trim(),
          lastName: lastName.trim(),
          email: email.trim(),
          phone: phone.trim() || undefined,
          password: password.trim(),
          bio: bio.trim() || undefined,
          experience: Number(experience) || 1,
        }
      )

      onBarberCreated(newBarber)
      onClose()
    } catch (err) {
      setErrorMsg(err.message || 'Error al registrar al barbero.')
    } finally {
      setIsSubmitting(false)
    }
  }

  return (
    <div className="admin-modal-overlay" onClick={onClose} role="presentation">
      <div
        className="admin-modal-card"
        onClick={(e) => e.stopPropagation()}
        ref={dialogRef}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-labelledby="add-barber-title"
      >
        <div className="admin-modal-header">
          <h3 id="add-barber-title">
            <Scissors size={18} color="#f59e0b" />
            <span>Contratar / Registrar Barbero</span>
          </h3>
          <button type="button" onClick={onClose} aria-label="Cerrar modal">
            <X size={18} />
          </button>
        </div>

        <form onSubmit={handleSubmit}>
          <div className="admin-modal-body">
            {errorMsg && (
              <div className="booking-error-banner" role="alert">
                <AlertCircle size={15} />
                <span>{errorMsg}</span>
              </div>
            )}

            <div className="admin-modal-row-2">
              <div className="admin-input-group">
                <label htmlFor="barberFirstName"><Sparkles size={12} /> Nombres</label>
                <input
                  id="barberFirstName"
                  type="text"
                  required
                  placeholder="Ej. Mateo"
                  value={firstName}
                  onChange={(e) => setFirstName(e.target.value)}
                  autoComplete="given-name"
                />
              </div>
              <div className="admin-input-group">
                <label htmlFor="barberLastName">Apellidos</label>
                <input
                  id="barberLastName"
                  type="text"
                  required
                  placeholder="Ej. Ramos"
                  value={lastName}
                  onChange={(e) => setLastName(e.target.value)}
                  autoComplete="family-name"
                />
              </div>
            </div>

            <div className="admin-modal-row-2">
              <div className="admin-input-group">
                <label htmlFor="barberEmail"><Mail size={12} /> Correo de acceso</label>
                <input
                  id="barberEmail"
                  type="email"
                  required
                  placeholder="mateo@sumaqbarber.com"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  autoComplete="email"
                />
              </div>
              <div className="admin-input-group">
                <label htmlFor="barberPhone"><Phone size={12} /> WhatsApp / celular</label>
                <input
                  id="barberPhone"
                  type="tel"
                  placeholder="+51 987 111 222"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  autoComplete="tel"
                />
              </div>
            </div>

            <div className="admin-modal-row-2">
              <div className="admin-input-group">
                <label htmlFor="barberExperience"><Award size={12} /> Años de experiencia</label>
                <input
                  id="barberExperience"
                  type="number"
                  min="0"
                  max="40"
                  value={experience}
                  onChange={(e) => setExperience(e.target.value)}
                />
              </div>
              <div className="admin-input-group">
                <label htmlFor="barberPassword"><Lock size={12} /> Contraseña temporal</label>
                <input
                  id="barberPassword"
                  type="password"
                  required
                  minLength={12}
                  maxLength={72}
                  autoComplete="new-password"
                  placeholder="Mínimo 12 caracteres"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                />
              </div>
            </div>

            <div className="admin-input-group">
              <label htmlFor="barberBio">Especialidad / biografía corta</label>
              <textarea
                id="barberBio"
                rows={2}
                placeholder="Ej. Experto en fade medio, texturizado con navaja y perfilado de barba clásica."
                value={bio}
                onChange={(e) => setBio(e.target.value)}
              />
            </div>
          </div>

          <div className="admin-modal-footer">
            <button type="button" className="admin-modal-cancel" onClick={onClose} disabled={isSubmitting}>
              Cancelar
            </button>
            <button type="submit" className="admin-modal-submit" disabled={isSubmitting}>
              {isSubmitting ? (
                <>
                  <Loader2 size={15} className="spin" />
                  <span>Registrando...</span>
                </>
              ) : (
                <>
                  <UserPlus size={15} />
                  <span>Confirmar Alta</span>
                </>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}
