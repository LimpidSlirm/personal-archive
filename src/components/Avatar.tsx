import type { FileRecord, Profile } from '../../shared/types'
import { useFilePreview } from './FileThumb'

export function Avatar({
  file,
  profile,
  size = 84,
}: {
  file?: FileRecord
  profile: Profile
  size?: number
}) {
  const url = useFilePreview(file, Boolean(file?.mime.startsWith('image/')))
  const initial = (profile.fullName || profile.englishName || '档').slice(0, 1)

  return (
    <div className="avatar" style={{ width: size, height: size, fontSize: size * 0.34 }}>
      {url ? <img src={url} alt={profile.fullName || '头像'} /> : initial}
    </div>
  )
}
