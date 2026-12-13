import type { BuiltinModuleKey, FieldType, Library } from './types'

export const DEFAULT_LIBRARY: Library = {
  fileCategories: ['证件照', '证书', '简历', '照片', '文档', '其他'],
  documentTypes: ['证件照', '身份证', '学生证', '学历证书', '技能证书', '其他证件'],
  skillCategories: ['编程语言', '嵌入式 / 硬件', '算法 / 控制', '工具 / 软件', '语言', '其他'],
  awardLevels: ['国家级', '省级', '市级', '校级', '院级', '其他'],
}

export const FIELD_TYPES: Array<{ value: FieldType; label: string }> = [
  { value: 'text', label: '文本' },
  { value: 'textarea', label: '多行文本' },
  { value: 'date', label: '日期' },
  { value: 'number', label: '数字' },
  { value: 'link', label: '链接' },
  { value: 'file', label: '附件' },
]

export const BUILTIN_MODULES: Array<{ key: BuiltinModuleKey; label: string }> = [
  { key: 'educations', label: '教育经历' },
  { key: 'experiences', label: '工作与项目' },
  { key: 'studentWorks', label: '学生工作经历' },
  { key: 'skills', label: '技能' },
  { key: 'awards', label: '荣誉奖项' },
  { key: 'documents', label: '证件管理' },
  { key: 'englishTests', label: '四六级成绩' },
  { key: 'files', label: '文件库' },
]

export const ENGLISH_TEST_TYPES = [
  { value: 'CET-4', label: 'CET-4 四级' },
  { value: 'CET-6', label: 'CET-6 六级' },
] as const

export const CET_PASS_SCORE = 425

export const EXPERIENCE_KINDS = [
  { value: 'work', label: '工作' },
  { value: 'internship', label: '实习' },
  { value: 'project', label: '项目' },
] as const

export const LIBRARY_LABELS: Record<keyof Library, string> = {
  fileCategories: '文件分类',
  documentTypes: '证件类型',
  skillCategories: '技能类别',
  awardLevels: '荣誉级别',
}
