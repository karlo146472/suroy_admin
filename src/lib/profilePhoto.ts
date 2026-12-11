import { supabase } from './supabase'

const bucket = 'profile-photos'
const maxBytes = 5 * 1024 * 1024
export const profilePhotoTypes = ['image/jpeg', 'image/png', 'image/webp']
export const profilePhotoUrlLifetime = 3600

export async function uploadProfilePhoto(userId: string, file: File) {
  if (!profilePhotoTypes.includes(file.type)) throw new Error('Choose a JPEG, PNG, or WebP image.')
  if (!file.size || file.size > maxBytes) throw new Error('Choose an image up to 5 MB.')

  const { error } = await supabase.storage.from(bucket).upload(userId + '/avatar', file, {
    contentType: file.type, upsert: true, cacheControl: '0',
  })
  if (error) throw new Error('Could not upload your photo. Please try again.')

  const { data } = await supabase.auth.getSession()
  if (data.session?.user.id !== userId) throw new Error('Sign in again to update your profile.')
  const { error: updateError } = await supabase.auth.updateUser({
    data: { profile_photo_updated_at: String(Date.now()) },
  })
  if (updateError) throw new Error('Could not save your profile photo. Please try again.')
}

export async function getProfilePhotoUrl(userId: string, version: string) {
  const { data } = await supabase.storage.from(bucket).createSignedUrl(userId + '/avatar', profilePhotoUrlLifetime)
  if (!data?.signedUrl) return null
  const url = new URL(data.signedUrl)
  url.searchParams.set('v', version)
  return url.toString()
}
