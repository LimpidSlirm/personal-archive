# 个人资料库 · Personal Archive

一个完全离线运行的桌面应用，用来集中管理个人简介、教育经历、工作与项目、技能、荣誉奖项、证件以及相关文件（证件照、证书扫描件、简历等）。

- Electron + React + TypeScript + Vite
- 数据保存在本机文件夹，不联网、不上传
- 文件会被复制进资料库自己的 `files/` 目录，原文件可以随意移动或删除

## 功能

| 模块 | 说明 |
| --- | --- |
| 概览 | 资料统计、个人摘要、证件到期提醒、最近文件与荣誉 |
| 个人资料 | 姓名、联系方式、籍贯、个人主页、自我介绍、证件照 |
| 教育经历 | 学校、专业、学位、起止时间、补充说明 |
| 工作与项目 | 工作 / 实习 / 项目分类，技术栈、链接、成果描述 |
| 学生工作经历 | 学生会、班委、社团等任职经历，可附加聘书或任职证明 |
| 技能 | 按类别分组，0–5 级熟练度与备注 |
| 四六级成绩 | CET-4 / CET-6 历次总分与单项分，425 分通过线提示，附成绩报告单 |
| 成绩与绩点 | 导入教务成绩单 CSV，按学期筛选、勾选课程，统计分类学分与加权 GPA，可导出/导入成绩 JSON |
| 荣誉奖项 | 奖项名称、颁发单位、级别、时间，可附加证书扫描件 |
| 证件管理 | 证件类型、编号、签发单位、有效期，可附加正反面照片 |
| 文件库 | 拖拽或选择文件导入，分类、标签、备注、预览、搜索；在条目附件处上传会自动附加到当前条目 |
| 时间线 | 把教育、经历、荣誉、证件、自定义记录按年份串联；文件在独立列表中查看，可接入自定义日期字段 |
| 搜索 | `Ctrl + K` 全局搜索所有条目、自定义字段值与文件 |
| 分类与字段 | 自定义文件分类 / 证件类型 / 技能类别 / 荣誉级别；为内置模块增加扩展字段 |
| 自定义模块 | 新建「论文」「专利」「作品集」等模块，定义字段后拥有独立页面与统计 |
| 设置与备份 | 更换数据位置、完整备份、从备份恢复、导入导出 JSON |

图片与 PDF 可以直接在应用内预览，其他格式可调用系统默认程序打开。

## 自定义分类、字段与模块

在「分类与字段」中可以：

- **分类选项**：维护文件分类、证件类型、技能类别、荣誉级别，可新增、重命名、删除；已有记录里的旧值不会丢失，只是新建时不再可选。
- **内置模块字段**：为教育、经历、技能、荣誉、证件、文件增加扩展字段，类型支持文本、多行文本、日期、数字、链接、附件；可设为必填、在列表卡片显示、或把日期字段接入时间线。
- **自定义模块**：为论文、专利、作品集等新建模块，定义自己的字段；模块会出现在左侧导航，记录自动进入全局搜索、JSON 导出与完整备份。

字段值以 `fieldId -> 值` 的形式保存在每条记录的 `extra` 中，附件字段保存的是文件库中的文件 ID。

## 成绩与绩点

在「成绩与绩点」页导入教务系统导出的 CSV（默认文件名 `全部成绩查询.csv`），应用会自动识别表头（`学年学期 / 课程名 / 课程类别 / 课程性质 / 学分 / 绩点`），并兼容 UTF-8 BOM 与 GBK 编码。

- **按学期查看**：左侧切换「全部学期」或单个学期
- **勾选计入**：只有学分与绩点都可解析的课程才能勾选；`通识教育` 类课程默认不计入，可手动勾选
- **学分统计**：左侧按课程类别汇总已修学分与合计
- **加权 GPA**：`Σ(绩点 × 学分) / Σ学分`，实时随勾选变化
- **持久化**：课程与勾选状态写入资料库 `archive.json`，下次打开保持一致；重新导入同一份成绩单不会重复，分数变化时会保留原有勾选
- **JSON 备份**：可单独「导出 JSON / 导入 JSON」，格式为 `{ format: "personal-archive.courses", version: 1, courses: [...] }`，随完整备份与整库导出一起保存

同一门课以「学期 + 课程名」识别；如需重考/重修分别统计，可在导入前把课程名区分开。

## 日期写法

所有日期输入都支持三种精度，可直接手写：

| 写法 | 含义 |
| --- | --- |
| `2026` | 只记年份 |
| `2026-09` | 年月 |
| `2026-09-15` | 完整日期 |

也接受 `2026/9`、`2026.9.15`、`2026年9月`，保存时会统一成 `2026-09` 这类格式。证件到期提醒中，只填年月的按当月最后一天计算，只填年份的按当年 12 月 31 日计算。

## 数据存放在哪里

默认位置：

```text
C:\Users\<用户名>\Documents\PersonalArchive\
  archive.json        结构化数据（条目、分类、字段定义、自定义模块与记录）
  files\YYYY\MM\      导入的文件副本
  backups\            完整备份 / 导入恢复前的安全副本
  backups\auto\       自动快照：保存时最多每分钟一份，保留最近 60 份并保留每天首份
```

「设置与备份」页可以直接查看自动快照并一键恢复；恢复前会再存一份安全副本。

可在「设置与备份 → 更换保存位置」中修改；勾选「一并复制」会把现有数据和文件迁移到新位置。

`archive.json` 每次保存前会保留一份 `archive.json.bak`，读取到损坏数据时会另存为 `archive.json.corrupt-<时间>` 并重新初始化，避免直接崩溃。

> 想放到网盘同步目录或移动硬盘，请直接使用「设置与备份 → 完整备份」，或把资料库位置指到同步文件夹。

## 开发与运行

```powershell
npm install        # 安装依赖（Electron 会在首次运行时下载运行时二进制）
npm run dev        # 开发模式：Vite + Electron，热更新
npm run build      # 类型检查 + 构建渲染进程与主进程
npm test           # 核心数据层单元测试（node:test）
npm run dist       # 打包 Windows 免安装 exe 到 release/
npm run release    # 构建 + 打包 + 打 tag + 发布 GitHub Release
```

构建产物：

- `dist/` 渲染进程静态文件
- `dist-electron/main.js` 主进程、`dist-electron/preload.js` 预加载脚本

## 发布新版本

`scripts/release.ps1` 把整条发布流程串起来，依赖 [GitHub CLI](https://cli.github.com/)（`winget install --id GitHub.cli`，首次需 `gh auth login`）。

```powershell
npm run release                          # 使用 package.json 中的版本号
npm run release -- -Version 1.3.0        # 自动更新版本号并发布 v1.3.0
npm run release -- -Version 1.3.1 -NotesFile .\notes.md -Draft
```

脚本按顺序执行：

1. 检查 Git 仓库、`gh` 是否存在且已登录、工作区是否干净
2. 版本号与 `package.json` 不一致时执行 `npm version --no-git-tag-version`
3. 运行 `npm test`、`npm run build`、`electron-builder --win portable`
4. 计算 exe 大小与 SHA-256，默认用 `git log` 生成发布说明
5. 提交版本变更、推送到 `origin/main`、创建并推送 tag
6. `gh release create` 创建 Release 并上传附件，最后打印 Release 链接与哈希

开发与自动化测试请设置 `ARCHIVE_VAULT_PATH` 指向临时目录，避免误写真实资料库：

```powershell
$env:ARCHIVE_VAULT_PATH = Join-Path $env:TEMP 'pa-dev'
```

常用参数：

| 参数 | 作用 |
| --- | --- |
| `-Version 1.3.0` | 指定版本号（自动写入 `package.json`） |
| `-NotesFile <路径>` | 使用自定义发布说明 |
| `-Draft` / `-Prerelease` | 草稿 / 预发布 |
| `-SkipTests` | 跳过单元测试 |
| `-SkipBuild` | 跳过测试与构建，直接用 `release/` 里已有的 exe |
| `-AllowDirty` | 允许未提交改动（不建议正式发布时使用） |
| `-Update` | tag / Release 已存在时覆盖同名附件 |
| `-DryRun` | 只打印步骤，不做任何修改 |

> 注意：GitHub 单文件上限 100 MB，因此成品 exe 只作为 Release 附件发布，`release/` 已在 `.gitignore` 中排除，不会进入 git 历史。

## 安全与隐私

- 无任何网络请求，Renderer 通过 `preload` 暴露的最小 IPC 接口访问本机文件
- 启用 `contextIsolation`，禁用 `nodeIntegration`
- 生产模式注入 CSP，仅允许加载本地资源与 `data:` 图片/PDF
- 外部链接只允许 `http/https` 并通过系统浏览器打开
- 文件路径做越界校验，只允许访问资料库 `files/` 内的文件

证件号、电话等敏感信息只写入本机 `archive.json`，请自行做好备份与访问控制。

## 目录结构

```text
electron/
  main.ts            主进程：窗口、IPC、对话框、CSP
  preload.ts         暴露给渲染进程的 API
  settings.ts        资料库位置等本地设置
  core/store.ts      数据模型、校验、原子写入、分类/字段/模块规范化
  core/vault.ts      文件导入、哈希、路径校验、预览
  core/backup.ts     完整备份、恢复、JSON 导入导出
  core/courses.ts    成绩单 CSV 解析、合并、成绩 JSON 导出导入
  core/archive.test.ts
  core/courses.test.ts
shared/
  types.ts           数据模型
  ipc.ts             IPC 通道与 API 类型
  constants.ts       分类、级别等枚举
  date.ts            年 / 年月 / 日期的解析与校验
  gpa.ts             加权 GPA 与学分统计（渲染进程与主进程共用）
src/
  pages/             各功能页面
  components/        通用 UI、文件选择、预览
  lib/               数据上下文、搜索、格式化
scripts/
  release.ps1        一键构建、打 tag 并发布 GitHub Release
```
