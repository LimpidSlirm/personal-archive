import { useMemo, useState } from 'react'
import { ImagePlus, Save, Trash2, UploadCloud } from 'lucide-react'
import type { Profile } from '../../shared/types'
import { useArchive } from '../lib/archive'
import { useToast } from '../lib/toast'
import { validateDateValues } from '../../shared/date'
import { Avatar } from '../components/Avatar'
import { DateInput } from '../components/DateInput'
import { FilePickerModal } from '../components/FilePickerModal'
import { FileThumb } from '../components/FileThumb'
import { Field, Modal, PageHead, TextArea, TextInput } from '../components/ui'
import type { Route } from '../App'

export default function ProfilePage({ navigate }: { navigate: (route: Route) => void }) {
  const { data, fileMap, saveProfile } = useArchive()
  const toast = useToast()
  const [draft, setDraft] = useState<Profile>(data.profile)
  const [busy, setBusy] = useState(false)
  const [pickerOpen, setPickerOpen] = useState(false)
  const [avatarOpen, setAvatarOpen] = useState(false)

  const dirty = useMemo(
    () => JSON.stringify(draft) !== JSON.stringify(data.profile),
    [draft, data.profile],
  )

  const set = <K extends keyof Profile>(key: K, value: Profile[K]) =>
    setDraft((current) => ({ ...current, [key]: value }))

  const submit = async () => {
    const dateError = validateDateValues([{ label: '出生日期', value: draft.birthDate }])
    if (dateError) {
      toast.fail(new Error(dateError))
      return
    }
    setBusy(true)
    try {
      await saveProfile(draft)
      toast.notify('个人资料已保存')
    } catch (error) {
      toast.fail(error)
    } finally {
      setBusy(false)
    }
  }

  const images = data.files.filter((file) => file.mime.startsWith('image/'))
  const avatarFile = draft.avatarFileId ? fileMap.get(draft.avatarFileId) : undefined

  return (
    <>
      <PageHead
        title="个人资料"
        description="基本身份信息与联系方式，作为所有资料的主索引。"
        actions={
          <>
            {dirty ? <span className="badge warn">有未保存的修改</span> : null}
            <button className="btn btn-primary" onClick={submit} disabled={busy || !dirty}>
              <Save size={15} /> {busy ? '保存中…' : '保存'}
            </button>
          </>
        }
      />

      <div className="card card-pad" style={{ display: 'flex', gap: 20, alignItems: 'flex-start' }}>
        <Avatar file={avatarFile} profile={draft} size={96} />
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <button className="btn" onClick={() => setAvatarOpen(true)}>
            <ImagePlus size={15} /> 选择证件照
          </button>
          <button className="btn" onClick={() => setPickerOpen(true)}>
            <UploadCloud size={15} /> 上传新照片
          </button>
          {draft.avatarFileId ? (
            <button className="btn btn-danger" onClick={() => set('avatarFileId', '')}>
              <Trash2 size={15} /> 移除
            </button>
          ) : null}
        </div>
      </div>

      <div className="section-title">基本信息</div>
      <div className="card card-pad">
        <div className="form-grid">
          <Field label="姓名">
            <TextInput value={draft.fullName} onChange={(value) => set('fullName', value)} placeholder="张三" />
          </Field>
          <Field label="英文名 / 拼音">
            <TextInput value={draft.englishName} onChange={(value) => set('englishName', value)} placeholder="Zhang San" />
          </Field>
          <Field label="性别">
            <TextInput value={draft.gender} onChange={(value) => set('gender', value)} placeholder="男 / 女" />
          </Field>
          <Field label="出生日期">
            <DateInput value={draft.birthDate} onChange={(value) => set('birthDate', value)} />
          </Field>
          <Field label="手机号">
            <TextInput type="tel" value={draft.phone} onChange={(value) => set('phone', value)} placeholder="13800000000" />
          </Field>
          <Field label="邮箱">
            <TextInput type="email" value={draft.email} onChange={(value) => set('email', value)} placeholder="name@example.com" />
          </Field>
          <Field label="现居地">
            <TextInput value={draft.location} onChange={(value) => set('location', value)} placeholder="城市 / 校区" />
          </Field>
          <Field label="籍贯">
            <TextInput value={draft.hometown} onChange={(value) => set('hometown', value)} />
          </Field>
          <Field label="个人主页 / GitHub">
            <TextInput type="url" value={draft.website} onChange={(value) => set('website', value)} placeholder="https://…" />
          </Field>
          <Field label="自我介绍" full hint="会显示在首页概览卡片中">
            <TextArea value={draft.bio} onChange={(value) => set('bio', value)} rows={4} placeholder="专业、研究方向、感兴趣的技术…" />
          </Field>
        </div>
      </div>

      <div className="card card-pad" style={{ marginTop: 14, display: 'flex', gap: 10, alignItems: 'center' }}>
        <span className="muted small">
          资料与文件都保存在本机。想让地址、电话等敏感信息更稳妥，可以定期在「设置与备份」里做一次完整备份。
        </span>
        <button className="btn btn-sm" style={{ marginLeft: 'auto' }} onClick={() => navigate({ name: 'settings' })}>
          去备份
        </button>
      </div>

      {avatarOpen ? (
        <Modal title="选择证件照" onClose={() => setAvatarOpen(false)}>
          {images.length ? (
            <div className="file-grid">
              {images.map((file) => (
                <button
                  key={file.id}
                  className={draft.avatarFileId === file.id ? 'file-card selected' : 'file-card'}
                  style={{ cursor: 'pointer', textAlign: 'left', padding: 0, background: 'transparent' }}
                  onClick={() => {
                    set('avatarFileId', file.id)
                    setAvatarOpen(false)
                  }}
                >
                  <FileThumb record={file} />
                  <div className="file-body">
                    <span className="file-name">{file.originalName}</span>
                    <span className="file-meta">{file.category}</span>
                  </div>
                </button>
              ))}
            </div>
          ) : (
            <div className="empty">
              <strong>还没有图片文件</strong>
              <p>先上传一张证件照或照片，再在这里选用。</p>
              <button
                className="btn btn-primary btn-sm"
                onClick={() => {
                  setAvatarOpen(false)
                  setPickerOpen(true)
                }}
              >
                上传照片
              </button>
            </div>
          )}
        </Modal>
      ) : null}

      {pickerOpen ? (
        <FilePickerModal defaultCategory="证件照" onClose={() => setPickerOpen(false)} />
      ) : null}
    </>
  )
}
