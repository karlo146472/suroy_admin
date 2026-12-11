import { User } from 'lucide-react'
import { useEffect, useState } from 'react'
import type { AdminUser } from '../../hooks/session'
import { getProfilePhotoUrl, profilePhotoUrlLifetime } from '../../lib/profilePhoto'

export default function AdminAvatar({ admin, large = false }: { admin: AdminUser | null; large?: boolean }) {
  const id = admin?.id
  const version = admin?.photoVersion
  const photoKey = id && version ? id + ':' + version : null
  const [photo, setPhoto] = useState<{ key: string; url: string | null } | null>(null)

  useEffect(() => {
    if (!id || !version || !photoKey) return
    let active = true
    let timer: ReturnType<typeof setTimeout> | undefined

    function refreshPhoto() {
      if (!id || !version || !photoKey) return
      void getProfilePhotoUrl(id, version).catch(() => null).then((url) => {
        if (!active) return
        setPhoto({ key: photoKey, url })
        timer = setTimeout(refreshPhoto, (profilePhotoUrlLifetime - 60) * 1000)
      })
    }

    refreshPhoto()
    return () => { active = false; clearTimeout(timer) }
  }, [id, version, photoKey])

  const url = photo?.key === photoKey ? photo.url : null
  return (
    <span className={large ? 'header__avatar header__avatar--large' : 'header__avatar'}>
      {url ? (
        <img src={url} alt="Profile photo" onError={() => setPhoto((current) => current?.url === url ? null : current)} />
      ) : <User size={large ? 32 : 20} aria-hidden="true" />}
    </span>
  )
}
