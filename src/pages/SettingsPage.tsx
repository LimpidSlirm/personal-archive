import { useEffect, useState } from 'react'
import {
  AlertOctagon,
  Archive,
  ArrowLeftRight,
  Database,
  Download,
  FolderOpen,
  HardDriveDownload,
  History,
  ShieldCheck,
  Upload,
} from 'lucide-react'
import type { BackupEntry } from '../../shared/ipc'
import { useArchive } from '../lib/archive'
import { useToast } from '../lib/toast'
import { unwrap } from '../lib/api'
import { formatDateTime } from '../lib/format'
import { ConfirmDialog, EmptyState, Field, Modal, PageHead } from '../components/ui'

export default function SettingsPage() {
  const { data, vaultPath, appVersion, applySnapshot, refresh } = useArchive()
  const toast = useToast()
  const [backups, setBackups] = useState<BackupEntry[]>([])
  const [snapshots, setSnapshots] = useState<Array<{ name: string; createdAt: string; size: number }>>([])
  const [snapshotDir, setSnapshotDir] = useState('')
  const [busy, setBusy] = useState<string | null>(null)
  const [pendingVault, setPendingVault] = useState<string | null>(null)
  const [migrate, setMigrate] = useState(true)
  const [confirmReset, setConfirmReset] = useState(false)
  const [restoring, setRestoring] = useState<string | null>(null)

  const loadBackups = async () => {
    try {
      setBackups(await unwrap(window.api.listBackups()))
    } catch {
      setBackups([])
    }
  }

  const loadSnapshots = async () => {
    try {
      const result = await unwrap(window.api.listAutoSnapshots())
      setSnapshots(result.entries)
      setSnapshotDir(result.dir)
    } catch {
      setSnapshots([])
    }
  }

  useEffect(() => {
    void loadBackups()
    void loadSnapshots()
  }, [vaultPath])

  const run = async (key: string, task: () => Promise<void>) => {
    setBusy(key)
    try {
      await task()
    } catch (error) {
      toast.fail(error)
    } finally {
      setBusy(null)
    }
  }

  const stats = `${data.educations.length} 教育 · ${data.experiences.length} 经历 · ${data.awards.length} 荣誉 · ${data.documents.length} 证件 · ${data.files.length} 文件`

  return (
    <>
      <PageHead title="设置与备份" description="数据全部存放在本机文件夹中，建议定期做完整备份。" />

      <div className="card card-pad">
        <div className="split-head">
          <h2 style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
            <Database size={16} /> 数据位置
          </h2>
        </div>
        <dl className="kv">
          <dt>资料库文件夹</dt>
          <dd className="small" style={{ wordBreak: 'break-all' }}>
            {vaultPath}
          </dd>
          <dt>当前记录</dt>
          <dd>{stats}</dd>
          <dt>存储格式</dt>
          <dd className="small muted">archive.json（结构化数据）+ files/（文件原件副本）</dd>
        </dl>
        <div style={{ display: 'flex', gap: 8, marginTop: 14, flexWrap: 'wrap' }}>
          <button
            className="btn"
            onClick={() => unwrap(window.api.openVaultFolder()).catch((error) => toast.fail(error))}
          >
            <FolderOpen size={15} /> 打开文件夹
          </button>
          <button
            className="btn"
            onClick={() =>
              run('choose', async () => {
                const selected = await unwrap(window.api.chooseVaultPath())
                if (!selected) return
                if (selected.toLowerCase() === vaultPath.toLowerCase()) {
                  toast.notify('已经是当前资料库位置')
                  return
                }
                setMigrate(true)
                setPendingVault(selected)
              })
            }
            disabled={busy === 'choose'}
          >
            <ArrowLeftRight size={15} /> 更换保存位置
          </button>
        </div>
      </div>

      <div className="section-title">备份与恢复</div>
      <div className="grid grid-2">
        <div className="card card-pad">
          <h2 style={{ marginTop: 0, fontSize: 14, display: 'flex', alignItems: 'center', gap: 7 }}>
            <Archive size={16} /> 完整备份
          </h2>
          <p className="small muted" style={{ marginTop: -4 }}>
            把整个资料库（数据 + 所有文件）复制到指定文件夹，可放到移动硬盘或网盘同步目录。
          </p>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <button
              className="btn btn-primary"
              disabled={busy === 'backup'}
              onClick={() =>
                run('backup', async () => {
                  const target = await unwrap(window.api.backupTo())
                  if (target) toast.notify(`备份完成：${target}`)
                })
              }
            >
              <HardDriveDownload size={15} /> {busy === 'backup' ? '正在备份…' : '立即备份'}
            </button>
            <button
              className="btn"
              disabled={busy === 'restore'}
              onClick={() =>
                run('restore', async () => {
                  const snapshot = await unwrap(window.api.restoreFromBackup())
                  applySnapshot(snapshot)
                  toast.notify('已从备份恢复')
                  void loadBackups()
                })
              }
            >
              <History size={15} /> 从备份恢复
            </button>
          </div>
        </div>

        <div className="card card-pad">
          <h2 style={{ marginTop: 0, fontSize: 14, display: 'flex', alignItems: 'center', gap: 7 }}>
            <ShieldCheck size={16} /> 结构化数据导入导出
          </h2>
          <p className="small muted" style={{ marginTop: -4 }}>
            只导出 archive.json 内容，适合查看或迁移条目；文件本体仍保留在 files 文件夹。
          </p>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <button
              className="btn"
              disabled={busy === 'export'}
              onClick={() =>
                run('export', async () => {
                  const file = await unwrap(window.api.exportJson())
                  if (file) toast.notify(`已导出：${file}`)
                })
              }
            >
              <Download size={15} /> 导出 JSON
            </button>
            <button
              className="btn"
              disabled={busy === 'import'}
              onClick={() =>
                run('import', async () => {
                  const snapshot = await unwrap(window.api.importJson())
                  applySnapshot(snapshot)
                  toast.notify('数据已导入')
                })
              }
            >
              <Upload size={15} /> 导入 JSON
            </button>
            <button className="btn" onClick={() => void refresh()}>
              重新读取
            </button>
          </div>
        </div>
      </div>

      <div className="section-title">自动快照</div>
      <div className="card">
        {snapshots.length ? (
          <div className="list">
            {snapshots.slice(0, 20).map((entry) => (
              <div className="list-row" key={entry.name} style={{ padding: '11px 16px' }}>
                <History size={15} style={{ marginTop: 3, color: 'var(--muted)' }} />
                <div className="grow">
                  <h3 style={{ fontSize: 13 }}>{entry.name}</h3>
                  <div className="meta">
                    <span>{formatDateTime(entry.createdAt)}</span>
                    <span>{(entry.size / 1024).toFixed(1)} KB</span>
                  </div>
                </div>
                <button className="btn btn-sm" onClick={() => setRestoring(entry.name)}>
                  恢复此快照
                </button>
              </div>
            ))}
          </div>
        ) : (
          <EmptyState
            icon={<History size={22} />}
            title="还没有自动快照"
            hint="每次保存（最多每分钟一次）都会在 backups\auto 留一份数据副本，保留最近 60 份并额外保留每天首份。"
          />
        )}
      </div>
      {snapshots.length ? (
        <p className="small muted" style={{ marginTop: 8, wordBreak: 'break-all' }}>
          快照目录：{snapshotDir}
        </p>
      ) : null}

      <div className="section-title">数据安全</div>
      <div className="card card-pad" style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
        <AlertOctagon size={18} style={{ color: 'var(--danger)' }} />
        <div className="grow">
          <strong style={{ fontSize: 13 }}>清空资料库条目</strong>
          <div className="small muted">保留 files 文件夹中的原始文件，只清空结构化记录。执行前会自动生成数据快照。</div>
        </div>
        <button className="btn btn-danger" onClick={() => setConfirmReset(true)}>
          清空数据
        </button>
      </div>

      <div className="section-title">关于</div>
      <div className="card card-pad">
        <dl className="kv">
          <dt>应用版本</dt>
          <dd>{appVersion}</dd>
          <dt>隐私说明</dt>
          <dd className="small">
            本应用完全离线运行，不会上传任何数据。所有内容保存在上面显示的资料库文件夹中，请自行保管与备份。
          </dd>
        </dl>
      </div>

      {pendingVault ? (
        <Modal
          title="更换资料库位置"
          size="narrow"
          onClose={() => setPendingVault(null)}
          footer={
            <>
              <button className="btn" onClick={() => setPendingVault(null)}>
                取消
              </button>
              <button
                className="btn btn-primary"
                disabled={busy === 'move'}
                onClick={() =>
                  run('move', async () => {
                    const snapshot = await unwrap(window.api.setVaultPath(pendingVault, migrate))
                    applySnapshot(snapshot)
                    setPendingVault(null)
                    toast.notify('资料库位置已更换')
                  })
                }
              >
                {busy === 'move' ? '正在迁移…' : '确认更换'}
              </button>
            </>
          }
        >
          <Field label="新位置">
            <div className="small" style={{ wordBreak: 'break-all' }}>
              {pendingVault}
            </div>
          </Field>
          <label className="checkbox-row" style={{ marginTop: 14 }}>
            <input type="checkbox" checked={migrate} onChange={(event) => setMigrate(event.target.checked)} />
            把现有数据和文件一并复制到新位置
          </label>
          <p className="small muted">
            不勾选时只在目标位置新建空资料库；原文件夹内容不会被删除。
          </p>
        </Modal>
      ) : null}

      {restoring ? (
        <ConfirmDialog
          title="恢复自动快照"
          message={`将把资料库恢复到 ${restoring} 的状态，当前数据会先自动备份。附件文件不受影响。`}
          confirmText="恢复"
          onClose={() => setRestoring(null)}
          onConfirm={async () => {
            const name = restoring
            setRestoring(null)
            await run('restore-snapshot', async () => {
              const snapshot = await unwrap(window.api.restoreAutoSnapshot(name))
              applySnapshot(snapshot)
              toast.notify('已恢复到所选快照')
              void loadSnapshots()
            })
          }}
        />
      ) : null}

      {confirmReset ? (
        <ConfirmDialog
          title="清空资料库条目"
          message="确定清空所有条目吗？files 文件夹中的文件会保留，但荣誉、证件等记录与文件的关联会解除。该操作会先自动生成一次数据快照。"
          confirmText="清空数据"
          onClose={() => setConfirmReset(false)}
          onConfirm={async () => {
            setConfirmReset(false)
            await run('reset', async () => {
              const snapshot = await unwrap(window.api.reset())
              applySnapshot(snapshot)
              toast.notify('资料库条目已清空')
            })
          }}
        />
      ) : null}
    </>
  )
}
