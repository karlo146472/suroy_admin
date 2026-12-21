import { useState, type FormEvent } from 'react'
import { Megaphone } from 'lucide-react'
import { supabase } from '../../lib/supabase'

export default function Announcements() {
  const [title, setTitle] = useState('')
  const [body, setBody] = useState('')
  const [sending, setSending] = useState(false)
  const [message, setMessage] = useState('')

  async function publish(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (sending || !title.trim() || !body.trim()) return
    if (!window.confirm(`Publish “${title.trim()}” to all signed-in SUROY app users?\n\n${body.trim()}`)) return
    setSending(true)
    setMessage('')
    try {
      const { error } = await supabase.rpc('suroy_publish_announcement', {
        p_title: title.trim(), p_body: body.trim(),
      })
      if (error) {
        setMessage(error.code === 'P0001' ? 'Wait 30 seconds between announcements.'
          : error.code === '42501' ? 'Only a catalog administrator can publish announcements.'
          : 'Could not confirm publication. Check your connection before retrying.')
        return
      }
      setTitle('')
      setBody('')
      setMessage('Published. This announcement will be available for seven days.')
    } catch {
      setMessage('Could not confirm publication. Check your connection before retrying.')
    } finally {
      setSending(false)
    }
  }

  return (
    <details className="card form-card">
      <summary style={{ cursor: 'pointer', fontWeight: 600 }}>
        <Megaphone size={18} aria-hidden /> App announcements
      </summary>
      <form className="form-stack" style={{ marginTop: 'var(--space-md)' }} onSubmit={publish}>
        <p>Signed-in travelers see announcements when they open SUROY or while using it. Messages expire after seven days.</p>
        <label className="form-field">
          <span className="form-field__label">Title</span>
          <input className="input" required maxLength={80} disabled={sending} value={title}
            onChange={(event) => { setTitle(event.target.value); setMessage('') }} />
        </label>
        <label className="form-field">
          <span className="form-field__label">Message</span>
          <textarea className="input" required maxLength={400} rows={4} disabled={sending} value={body}
            onChange={(event) => { setBody(event.target.value); setMessage('') }} />
          <span className="form-field__hint">{body.length}/400 characters</span>
        </label>
        <div>
          <button type="submit" className="btn btn--primary" disabled={sending || !title.trim() || !body.trim()}>
            {sending ? 'Publishing…' : 'Publish announcement'}
          </button>
        </div>
        {message && <p role="status">{message}</p>}
      </form>
    </details>
  )
}
