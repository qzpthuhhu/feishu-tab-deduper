# 飞书标签去重助手

一个 Chrome/Edge 浏览器扩展，当从飞书或其他应用打开链接时，自动检测是否已存在相同 URL 的标签页，如果存在则跳转到已有标签，避免重复打开。

## 功能特性

### 核心功能
- **自动去重**：打开新标签时自动检测是否已有相同 URL 的标签
- **智能跳转**：发现重复时自动关闭新标签，聚焦到已有标签
- **跨窗口支持**：可选择在当前窗口或所有窗口范围内检测重复

### 匹配规则
- 忽略 URL 中的 #hash 部分
- 忽略 URL 查询参数
- 忽略 www. 前缀
- 忽略大小写
- 仅比较域名（同域名所有页面算重复）
- 优先保留 HTTPS 版本

### 飞书专属优化
- **智能忽略跟踪参数**：自动忽略 spm 等飞书跟踪参数
- **仅飞书链接生效**：可配置只对飞书/字节产品域名生效
- 支持域名：feishu.cn、larksuite.com、larkoffice.com、bytedance.com、doubao.com 等

### 保留策略
- 优先保留固定（Pinned）的标签
- 优先保留当前窗口的标签
- 优先保留旧标签

### 其他功能
- 白名单：支持通配符和正则表达式
- 右键菜单：强制在新标签打开、快速加入白名单
- 快捷键支持
- 角标显示统计
- 一键清理所有重复标签

## 安装方法

### 开发者模式安装
1. 打开 Chrome/Edge 浏览器，进入扩展管理页面：
   - Chrome: `chrome://extensions/`
   - Edge: `edge://extensions/`
2. 开启右上角的「开发者模式」
3. 点击「加载已解压的扩展程序」
4. 选择本项目的 `feishu-tab-deduper` 文件夹
5. 扩展安装成功，浏览器工具栏会出现扩展图标

## 使用说明

### 快捷操作（点击扩展图标）
- **开关**：快速开启/关闭去重功能
- **清理当前窗口重复标签**：一键关闭当前窗口所有重复标签
- **匹配模式**：快速调整匹配规则
- **作用范围**：切换当前窗口/所有窗口
- **飞书专属**：快速配置飞书相关选项

### 详细设置
点击「更多设置」进入完整设置页面，可以配置：
- 基本设置（是否自动跳转、标签位置保持）
- 匹配规则（7 种匹配选项）
- 保留策略（固定标签优先、当前窗口优先）
- 白名单（通配符 + 正则）
- 角标显示样式
- 飞书专属功能

### 右键菜单
- 在链接上右键：「强制在新标签打开」- 临时绕过重复检测
- 在页面上右键：「将此域名加入白名单」
- 右键扩展图标：快捷开关、一键清理

### 快捷键
- `切换去重功能`：开启/关闭
- `清理所有重复标签`：一键清理

（可在 `chrome://extensions/shortcuts` 自定义快捷键）

## 白名单语法

每行一个规则，支持两种格式：

### 通配符（默认）
```
https://docs.google.com/*
*://github.com/*/issues
```
`*` 匹配任意字符序列。

### 正则表达式
```
/^(?!.*google\.com)/
```
用 `/` 包裹的内容会被当作正则表达式。

## 项目结构

```
feishu-tab-deduper/
├── manifest.json          # 扩展清单 (Manifest V3)
├── background.js          # 后台 Service Worker，核心去重逻辑
├── popup/                 # 点击扩展图标的弹出面板
│   ├── popup.html
│   ├── popup.css
│   └── popup.js
├── options/               # 设置页面
│   ├── options.html
│   ├── options.css
│   └── options.js
└── icons/                 # 扩展图标
    ├── icon-16.png
    ├── icon-32.png
    ├── icon-48.png
    └── icon-128.png
```

## 技术实现

### 核心 API
- `chrome.tabs` API：标签页管理（查询、创建、关闭、激活）
- `chrome.webNavigation` API：监听页面导航事件
- `chrome.storage` API：配置持久化
- `chrome.contextMenus` API：右键菜单
- `chrome.commands` API：快捷键

### 去重流程
1. 监听 `tabs.onCreated` 和 `webNavigation.onBeforeNavigate` 事件
2. 获取新标签的 URL（同时处理 `pendingUrl` 和 `url`）
3. 按配置的匹配规则规范化 URL
4. 使用 `tabs.query` 搜索已有相同 URL 的标签
5. 如果找到重复：
   - 根据保留策略决定保留哪一个
   - 关闭重复的标签
   - 聚焦（激活）保留的标签和对应窗口
6. 更新角标统计

### 借鉴项目
本项目参考了以下开源项目的设计思路：
- [Litee/prevent-duplicate-tabs-chrome-extension](https://github.com/Litee/prevent-duplicate-tabs-chrome-extension) - 轻量级实现
- [Peuj/duplicate-tabs-closer](https://github.com/Peuj/duplicate-tabs-closer) - 功能完善的 V3 版本

## 开发说明

### 代码组织
- `background.js`：单一文件包含所有后台逻辑，便于调试
- 配置项集中管理，默认值与实际值分离
- 使用 `chrome.storage.local` 持久化配置

### 调试方法
1. 在扩展管理页面点击「service worker」打开 DevTools
2. 在 Console 中查看日志
3. 在 Sources 中打断点调试

## License

MIT
