# Shoelace UI 重构计划

## 摘要

使用 [Shoelace](https://shoelace.style) Web Components 库替换现有原生 HTML 控件（按钮、输入框、下拉框、卡片等），在不引入前端框架的前提下全面提升 UI 品质。

## 当前状态分析

| 层面 | 现状 |
|------|------|
| 技术栈 | Electron + 纯 HTML/CSS/JS，无框架 |
| 按钮 | 原生 `<button>` + 自定义 CSS 类（`.btn-primary`, `.btn-outline`, `.btn-success`, `.btn-sm`） |
| 输入框 | 原生 `<input type="text">` / `<input type="date">` |
| 下拉框 | 原生 `<select>` + `<option>`（含动态渲染） |
| 卡片 | `<div class="card">` 自定义样式 |
| 侧边栏 | 自定义 CSS（已打磨得很好，保留） |
| 模态框 | 自定义 CSS（保留） |
| 表格 | 原生 `<table>`（保留，Shoelace 的 sl-table 太重） |
| 状态栏 | 自定义 CSS `.status-bar`（保留） |

## Shoelace 引入方式

通过 CDN 引入（无需 npm install）：

```html
<link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/@shoelace-style/shoelace@2.21/dist/themes/light.css">
<script type="module" src="https://cdn.jsdelivr.net/npm/@shoelace-style/shoelace@2.21/dist/shoelace-autoloader.js"></script>
```

- `shoelace-autoloader.js` 自动按需加载组件定义，MutationObserver 监控 DOM 变更
- 动态 `innerHTML` 插入的 `<sl-*>` 元素会自动升级

## 组件映射表

| 原元素 | Shoelace 替换 | 说明 |
|--------|-------------|------|
| `<button class="btn btn-primary">` | `<sl-button variant="primary">` | 主操作按钮 |
| `<button class="btn btn-outline btn-sm">` | `<sl-button size="small">` | 次要/小按钮 |
| `<button class="btn btn-success">` | `<sl-button variant="success">` | 成功/导出按钮 |
| `<input type="text">` | `<sl-input>` | 文本输入 |
| `<input type="date">` | `<sl-input type="date">` | 日期选择 |
| `<select>` + `<option>` | `<sl-select>` + `<sl-option>` | 下拉选择 |
| `<div class="card">` | `<sl-card>` | 卡片容器 |
| `<span class="spinner">` | `<sl-spinner>` | 加载动画 |

### 不替换的元素

| 元素 | 原因 |
|------|------|
| 侧边栏 `.sidebar` / `.nav-item` | 自定义设计精良，Shoelace 无对应组件 |
| 标题栏 `.titlebar` | 同上 |
| 表格 `<table>` | Shoelace `sl-table` 过于复杂，原生表格够用 |
| 模态框 `.modal-overlay` | 自身实现简洁；Shoelace `sl-dialog` 需 JS 动态创建，重构成本高 |
| 仪表盘 `.stat-card` / `.source-card` | 自定义设计，个性强 |

## 文件变更清单

### 1. `renderer/index.html` — HTML 结构改造

**添加 CDN 引用**：在 `<head>` 中加入 Shoelace CSS + JS。

**侧边栏图标**：Shoelace 自带图标组件 `<sl-icon>`，但需要引入 icon 库或保留 emoji。**决定：保留 emoji 图标**，避免引入额外的图标库依赖。

**按钮替换**：
- `class="btn btn-primary"` → `variant="primary"`（默认 size 为 medium）
- `class="btn btn-outline btn-sm"` → `size="small"`（去除自定义 btn-sm/btn-outline 类）
- `class="btn btn-success"` → `variant="success"`
- 移除全部 `.btn`, `.btn-primary`, `.btn-outline`, `.btn-success`, `.btn-sm` 类

**输入框替换**：
- `<input type="text" id="settingsProxyUrl" ... disabled>` → `<sl-input id="settingsProxyUrl" ... disabled>`
- `<input type="date" id="tvDate">` → `<sl-input type="date" id="tvDate">`

**下拉框替换**：
- `<select id="topicId">` → `<sl-select id="topicId">`
- `<option value="47">` → `<sl-option value="47">`
- `<select id="range">` → `<sl-select id="range">`
- `<select id="settingsProxyType">` → `<sl-select id="settingsProxyType">`

**卡片替换**：
- `<div class="card">` → `<sl-card>`（需要调整内部结构）
- `<div class="card-title">` 可作为 sl-card 的 slot="header" 或保持为内部元素

**注意**：Shoelace `<sl-card>` 默认有 padding 和 border，和当前 `.card` 样式接近。但当前 `.card` 有 `margin-bottom: 18px` 间距，需要在 sl-card 上加样式。

### 2. `renderer/styles.css` — 样式精简

**移除**：
- 所有 `.btn-*` 系列（`.btn`, `.btn-primary`, `.btn-outline`, `.btn-success`, `.btn-sm`, `:hover`, `:disabled`）
- 所有 `input` / `select` 原生样式（`.form-group input`, `.form-group select` 等）
- `.setting-row input`, `.setting-row select`
- `.spinner` 动画（改用 Shoelace `<sl-spinner>`）
- `input:disabled, select:disabled` 样式（Shoelace 内置）

**保留**：
- `:root` 变量（Shoelace 主题变量在自身 light.css 中定义，互不冲突）
- 侧边栏、标题栏样式
- 表格样式
- 卡片样式（.card 逐步迁到 sl-card，但保留过渡期兼容）
- 仪表盘卡片（.stat-card, .source-card）
- 模态框样式
- 状态栏（.status-bar, .status-bar.info 等）
- 代理状态指示器
- 连接日志测试结果表格
- 分页样式
- 响应式媒体查询

**新增/调整**：
- 统一 form-row 间距适应 Shoelace 组件
- sl-card 的 margin-bottom
- sl-button 的间距
- sl-select / sl-input 在 form-group 中的宽度

### 3. `renderer/app.js` — 全局逻辑适配

- `setupNavigation()`：`.mobile-tab` 引用已无效（之前已移除移动端），清理相关选择器
- `topicList` 加载：`<select>` → `<sl-select>`，`innerHTML` 填充 `<sl-option>` 语法不变
- `tvDateEl.value` 设置：`<sl-input type="date">` 的 `.value` 与原生一致

### 4. `renderer/dailyview.js` — DailyView 页面

- 按钮文本更新（移除 emoji 前缀）：`'⏳ 抓取中...'` 等保持不变
- `btn.disabled` / `btn.textContent` 与 Shoelace 兼容
- 分页动态 `<select>` → `<sl-select>` + `<sl-option>`
- `setStatus()` 函数无需改动

### 5. `renderer/tvstats.js` — TV Stats 页面

- 同 dailyview.js，分页 select 替换为 sl-select
- 按钮文本保持不变

### 6. `renderer/fundex.js` — Fundex 页面

- 按钮文本保持不变
- `btn.disabled` / `btn.textContent` 兼容

### 7. `renderer/settings.js` — 设置页面

- `settingsProxyUrl.value` / `settingsProxyType.value`：sl-input/sl-select 兼容 `.value`
- `settingsProxyUrl.disabled`：sl-input 兼容 `.disabled`
- `settingsProxyType.disabled`：sl-select 兼容 `.disabled`

### 8. `renderer/dashboard.js` — 仪表盘页面

- `.source-card` 保留自定义样式
- 无需 Shoelace 组件替换

### 9. `renderer/history.js` — 历史记录页面

- 无需改动

## JS 兼容性要点

| 操作 | 原生 | Shoelace | 兼容？ |
|------|------|----------|--------|
| `el.value` get/set | ✓ | ✓（sl-input, sl-select） | ✅ |
| `el.disabled` get/set | ✓ | ✓ | ✅ |
| `el.textContent` | ✓ | ✓（但 sl-button 内部用 shadow DOM，需用 el.textContent 设置 slot 内容） | ✅ |
| `el.innerHTML` 动态插入 options | ✓ | ✓（`<sl-option>` 会被 autoloader 升级） | ✅ |
| `el.style.display` | ✓ | ✓ | ✅ |
| `el.className` | ✓ | ✓ | ✅ |

Shoelace `<sl-button>` 内部文本通过 slot 渲染，`el.textContent = 'xxx'` 能正确设置。

## 验证步骤

1. 启动应用，检查所有页面按钮是否正常渲染为 Shoelace 风格
2. 测试 DailyView 抓取：按钮 loading 态 → 恢复
3. 测试 TV Stats 抓取：日期选择器 → 按钮
4. 测试 Fundex 抓取：按钮交互
5. 测试设置页面：代理输入框 disabled/enabled 切换、保存、修改按钮切换
6. 测试代理连接测试：结果表格正常渲染
7. 测试分页：下拉选择器动态渲染、切换正常
8. 测试导航切换：各页面间无样式错乱
9. 窗口缩放测试响应式布局
