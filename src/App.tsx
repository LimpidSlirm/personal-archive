import { useEffect, useMemo, useState } from 'react'
import {
  ArrowRight,
  Briefcase,
  Building2,
  CalendarDays,
  FilePlus2,
  FolderOpen,
  GitBranch,
  GraduationCap,
  IdCard,
  Languages,
  LayoutDashboard,
  Layers,
  Moon,
  Plus,
  Search,
  Settings as SettingsIcon,
  SlidersHorizontal,
  Sparkles,
  Sun,
  Trophy,
  UserRound,
} from 'lucide-react'
import type { FileCategory, SearchHit, FileRecord } from '../shared/types'
import { ArchiveProvider, useArchive } from './lib/archive'
import { ToastProvider, useToast } from './lib/toast'
import { buildIndex, searchHits, KIND_LABEL } from './lib/search'
import { unwrap } from './lib/api'
import Dashboard from './pages/Dashboard'
import ProfilePage from './pages/ProfilePage'
import EducationPage from './pages/EducationPage'
import ExperiencePage from './pages/ExperiencePage'
import SkillsPage from './pages/SkillsPage'
import StudentWorkPage from './pages/StudentWorkPage'
import EnglishTestsPage from './pages/EnglishTestsPage'
import GpaPage from './pages/GpaPage'
import SchedulePage from './pages/SchedulePage'
import AwardsPage from './pages/AwardsPage'
import DocumentsPage from './pages/DocumentsPage'
import FilesPage from './pages/FilesPage'
import TimelinePage from './pages/TimelinePage'
import SettingsPage from './pages/SettingsPage'
import StructurePage from './pages/StructurePage'
import CustomModulePage from './pages/CustomModulePage'
import { FilePreviewModal } from './components/FilePreviewModal'

export type Route =
  | { name: 'dashboard' }
  | { name: 'profile' }
  | { name: 'education' }
  | { name: 'experience' }
  | { name: 'skills' }
  | { name: 'studentWork' }
  | { name: 'englishTests' }
  | { name: 'gpa' }
  | { name: 'schedule' }
  | { name: 'awards' }
  | { name: 'documents' }
  | { name: 'files'; category?: FileCategory }
  | { name: 'timeline' }
  | { name: 'structure' }
  | { name: 'module'; id: string }
  | { name: 'settings' }

const PAGE_TITLE: Record<Exclude<Route['name'], 'module'>, string> = {
  dashboard: '概览',
  profile: '个人资料',
  education: '教育经历',
  experience: '工作与项目',
  skills: '技能',
  studentWork: '学生工作经历',
  englishTests: '四六级成绩',
  gpa: '成绩与绩点',
  schedule: '课程表',
  awards: '荣誉奖项',
  documents: '证件管理',
  files: '文件库',
  timeline: '时间线',
  structure: '分类与字段',
  settings: '设置与备份',
}

function useTheme() {
  const [theme, setTheme] = useState<'light' | 'dark'>(
    () => (localStorage.getItem('archive-theme') as 'light' | 'dark') || 'light',
  )
  useEffect(() => {
    document.documentElement.dataset.theme = theme
    localStorage.setItem('archive-theme', theme)
  }, [theme])
  return { theme, toggle: () => setTheme((current) => (current === 'light' ? 'dark' : 'light')) }
}

interface NavItem {
  label: string
  icon: typeof LayoutDashboard
  route: Route
  countKey?: string
}

function Sidebar({
  route,
  navigate,
  counts,
  vaultPath,
  modules,
}: {
  route: Route
  navigate: (route: Route) => void
  counts: Record<string, number>
  vaultPath: string
  modules: Array<{ id: string; name: string }>
}) {
  const toast = useToast()

  const groups: Array<{ label: string; items: NavItem[] }> = [
    {
      label: '总览',
      items: [
        { label: '概览', icon: LayoutDashboard, route: { name: 'dashboard' } },
        { label: '时间线', icon: GitBranch, route: { name: 'timeline' } },
      ],
    },
    {
      label: '个人档案',
      items: [
        { label: '个人资料', icon: UserRound, route: { name: 'profile' } },
        { label: '教育经历', icon: GraduationCap, route: { name: 'education' }, countKey: 'education' },
        { label: '工作与项目', icon: Briefcase, route: { name: 'experience' }, countKey: 'experience' },
        { label: '学生工作经历', icon: Building2, route: { name: 'studentWork' }, countKey: 'studentWork' },
        { label: '技能', icon: Sparkles, route: { name: 'skills' }, countKey: 'skills' },
        { label: '成绩与绩点', icon: GraduationCap, route: { name: 'gpa' }, countKey: 'courses' },
        { label: '课程表', icon: CalendarDays, route: { name: 'schedule' }, countKey: 'schedule' },
      ],
    },
    {
      label: '证明材料',
      items: [
        { label: '荣誉奖项', icon: Trophy, route: { name: 'awards' }, countKey: 'awards' },
        { label: '证件管理', icon: IdCard, route: { name: 'documents' }, countKey: 'documents' },
        { label: '四六级成绩', icon: Languages, route: { name: 'englishTests' }, countKey: 'englishTests' },
        { label: '文件库', icon: FolderOpen, route: { name: 'files' }, countKey: 'files' },
      ],
    },
  ]

  if (modules.length) {
    groups.push({
      label: '自定义',
      items: modules.map((module) => ({
        label: module.name,
        icon: Layers,
        route: { name: 'module', id: module.id },
        countKey: module.id,
      })),
    })
  }

  groups.push({
    label: '系统',
    items: [
      { label: '分类与字段', icon: SlidersHorizontal, route: { name: 'structure' } },
      { label: '设置与备份', icon: SettingsIcon, route: { name: 'settings' } },
    ],
  })

  const isActive = (item: NavItem) => {
    if (item.route.name !== route.name) return false
    if (item.route.name === 'module' && route.name === 'module') return item.route.id === route.id
    return true
  }

  return (
    <aside className="sidebar">
      <div className="brand">
        <div className="brand-mark">档</div>
        <div className="brand-text">
          <strong>个人资料库</strong>
          <span>Personal Archive</span>
        </div>
      </div>

      {groups.map((group) => (
        <div key={group.label}>
          <div className="nav-group">{group.label}</div>
          {group.items.map((item) => {
            const Icon = item.icon
            return (
              <button
                key={`${group.label}-${item.label}`}
                className={isActive(item) ? 'nav-item active' : 'nav-item'}
                onClick={() => navigate(item.route)}
              >
                <Icon size={16} />
                <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  {item.label}
                </span>
                {item.countKey && counts[item.countKey] ? (
                  <span className="count">{counts[item.countKey]}</span>
                ) : null}
              </button>
            )
          })}
        </div>
      ))}

      <div className="sidebar-footer">
        <button
          className="vault-pill"
          title={vaultPath}
          onClick={() => unwrap(window.api.openVaultFolder()).catch((error) => toast.fail(error))}
        >
          <FolderOpen size={12} />
          <span>{vaultPath}</span>
        </button>
        <span>数据仅保存在本机</span>
      </div>
    </aside>
  )
}

function SearchPalette({
  onClose,
  navigate,
  onOpenFile,
}: {
  onClose: () => void
  navigate: (route: Route) => void
  onOpenFile: (record: FileRecord) => void
}) {
  const { data, setActiveScheduleSemester } = useArchive()
  const [query, setQuery] = useState('')
  const [active, setActive] = useState(0)
  const index = useMemo(() => buildIndex(data), [data])
  const results = useMemo(() => searchHits(index, query, 30), [index, query])

  const go = (hit: SearchHit) => {
    if (hit.kind === 'file') {
      const record = data.files.find((file) => file.id === hit.id)
      if (record) onOpenFile(record)
    } else if (hit.kind === 'custom') {
      if (hit.moduleId) navigate({ name: 'module', id: hit.moduleId })
    } else if (hit.kind === 'profile') {
      navigate({ name: 'profile' })
    } else if (hit.kind === 'education') {
      navigate({ name: 'education' })
    } else if (hit.kind === 'experience') {
      navigate({ name: 'experience' })
    } else if (hit.kind === 'skill') {
      navigate({ name: 'skills' })
    } else if (hit.kind === 'course') {
      navigate({ name: 'gpa' })
    } else if (hit.kind === 'schedule') {
      if (hit.semesterId) {
        void setActiveScheduleSemester(hit.semesterId).catch(() => undefined)
      }
      navigate({ name: 'schedule' })
    } else if (hit.kind === 'award') {
      navigate({ name: 'awards' })
    } else if (hit.kind === 'document') {
      navigate({ name: 'documents' })
    } else if (hit.kind === 'studentWork') {
      navigate({ name: 'studentWork' })
    } else if (hit.kind === 'englishTest') {
      navigate({ name: 'englishTests' })
    }
    onClose()
  }

  useEffect(() => setActive(0), [query])

  return (
    <div className="overlay" onMouseDown={(event) => event.target === event.currentTarget && onClose()}>
      <div className="palette">
        <div className="palette-input">
          <Search size={17} className="muted" />
          <input
            autoFocus
            type="text"
            value={query}
            placeholder="搜索姓名、学校、奖项、证件、字段、文件…"
            onChange={(event) => setQuery(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'ArrowDown') {
                event.preventDefault()
                setActive((current) => Math.min(current + 1, Math.max(results.length - 1, 0)))
              } else if (event.key === 'ArrowUp') {
                event.preventDefault()
                setActive((current) => Math.max(current - 1, 0))
              } else if (event.key === 'Enter' && results[active]) {
                go(results[active])
              } else if (event.key === 'Escape') {
                onClose()
              }
            }}
          />
        </div>

        <div className="palette-list">
          {query.trim() === '' ? (
            <div className="empty">
              <strong>输入关键字开始查找</strong>
              <p>可搜索所有资料条目、自定义字段和文件名称，支持多个关键词（空格分隔）。</p>
            </div>
          ) : results.length === 0 ? (
            <div className="empty">
              <strong>没有匹配结果</strong>
              <p>试试学校、公司、奖项名称、证件类型或文件扩展名。</p>
            </div>
          ) : (
            results.map((hit, position) => (
              <button
                key={`${hit.kind}-${hit.id}`}
                className={position === active ? 'hit active' : 'hit'}
                onMouseEnter={() => setActive(position)}
                onClick={() => go(hit)}
              >
                <span className="kind">{KIND_LABEL[hit.kind]}</span>
                <span className="grow">
                  <span className="title">{hit.title}</span>
                  <span className="sub">{hit.subtitle}</span>
                </span>
                <ArrowRight size={14} className="muted" />
              </button>
            ))
          )}
        </div>

        <div className="palette-foot">
          <span>↑ ↓ 选择</span>
          <span>Enter 打开</span>
          <span>Esc 关闭</span>
        </div>
      </div>
    </div>
  )
}

function Shell() {
  const { data, vaultPath } = useArchive()
  const [route, setRoute] = useState<Route>({ name: 'dashboard' })
  const [paletteOpen, setPaletteOpen] = useState(false)
  const [preview, setPreview] = useState<FileRecord | null>(null)
  const theme = useTheme()

  const counts = useMemo(() => {
    const result: Record<string, number> = {
      education: data.educations.length,
      experience: data.experiences.length,
      skills: data.skills.length,
      awards: data.awards.length,
      documents: data.documents.length,
      studentWork: data.studentWorks.length,
      englishTests: data.englishTests.length,
      files: data.files.length,
      courses: data.courses.length,
      schedule: data.schedule.entries.length,
    }
    for (const record of data.records) {
      result[record.moduleId] = (result[record.moduleId] ?? 0) + 1
    }
    return result
  }, [data])

  useEffect(() => {
    const handler = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault()
        setPaletteOpen((open) => !open)
      }
    }
    window.addEventListener('keydown', handler)
    return () => window.removeEventListener('keydown', handler)
  }, [])

  const navigate = (next: Route) => setRoute(next)

  const activeModule =
    route.name === 'module' ? data.modules.find((module) => module.id === route.id) : undefined

  const title = route.name === 'module' ? activeModule?.name ?? '自定义模块' : PAGE_TITLE[route.name]

  return (
    <div className="app">
      <Sidebar
        route={route}
        navigate={navigate}
        counts={counts}
        vaultPath={vaultPath}
        modules={data.modules.map((module) => ({ id: module.id, name: module.name }))}
      />

      <main className="main">
        <header className="topbar">
          <div className="topbar-title">
            {title}
            <small>本机私有 · 不联网</small>
          </div>
          <button className="search-trigger" onClick={() => setPaletteOpen(true)}>
            <Search size={15} />
            搜索资料库
            <kbd>Ctrl K</kbd>
          </button>
          <button
            className="icon-btn"
            title={theme.theme === 'light' ? '切换到深色' : '切换到浅色'}
            onClick={theme.toggle}
          >
            {theme.theme === 'light' ? <Moon size={16} /> : <Sun size={16} />}
          </button>
        </header>

        <div className="content">
          {route.name === 'dashboard' && <Dashboard navigate={navigate} onOpenFile={setPreview} />}
          {route.name === 'profile' && <ProfilePage navigate={navigate} />}
          {route.name === 'education' && <EducationPage />}
          {route.name === 'experience' && <ExperiencePage />}
          {route.name === 'skills' && <SkillsPage />}
          {route.name === 'studentWork' && <StudentWorkPage onOpenFile={setPreview} />}
          {route.name === 'englishTests' && <EnglishTestsPage onOpenFile={setPreview} />}
          {route.name === 'gpa' && <GpaPage />}
          {route.name === 'schedule' && <SchedulePage />}
          {route.name === 'awards' && <AwardsPage onOpenFile={setPreview} />}
          {route.name === 'documents' && <DocumentsPage onOpenFile={setPreview} />}
          {route.name === 'files' && (
            <FilesPage initialCategory={route.category} onOpenFile={setPreview} />
          )}
          {route.name === 'timeline' && <TimelinePage onOpenFile={setPreview} />}
          {route.name === 'structure' && <StructurePage navigate={navigate} />}
          {route.name === 'module' && (
            <CustomModulePage moduleId={route.id} onOpenFile={setPreview} navigate={navigate} />
          )}
          {route.name === 'settings' && <SettingsPage />}
        </div>
      </main>

      {paletteOpen ? (
        <SearchPalette
          onClose={() => setPaletteOpen(false)}
          navigate={navigate}
          onOpenFile={(record) => {
            setPreview(record)
            setPaletteOpen(false)
          }}
        />
      ) : null}

      {preview ? <FilePreviewModal record={preview} onClose={() => setPreview(null)} /> : null}
    </div>
  )
}

export default function App() {
  return (
    <ToastProvider>
      <ArchiveProvider>
        <Shell />
      </ArchiveProvider>
    </ToastProvider>
  )
}
