# Twitter Prompt Collector

一款强大的 Chrome 浏览器扩展，用于从 Twitter/X.com 收集 AI 提示词和媒体内容，并支持飞书多维表格同步。

## ✨ 核心功能

### 1. 🐦 Twitter 内容收集
- 一键收集 Twitter 帖子中的 Prompt 和媒体
- 自动识别图片和视频
- 智能检测 AI 模型标签（Midjourney, Flux, Sora 等）

### 2. 📝 Prompt 快捷插入（新功能）
- 在**任意网页**的文本输入框中快速插入收藏的 Prompt
- 当光标聚焦到输入框时，右侧自动显示浮动按钮
- 点击按钮弹出 Prompt 选择器
- 支持**搜索**功能快速定位
- 支持两种插入模式：
  - **替换**：清空输入框并插入新 Prompt
  - **追加**：在现有内容后追加 Prompt

### 3. 📊 仪表板管理
- 可视化展示所有收藏的 Prompt
- 卡片式布局，带封面预览
- 强大的搜索功能
- 编辑、删除、查看详情
- 模型分类标签系统

### 4. 🔄 飞书多维表格同步
- 自动同步到飞书多维表格
- 实时双向同步
- 批量同步功能
- 连接测试工具

### 5. 🎨 主题切换
- 支持亮色/暗色主题
- 优雅的 UI 设计
- 流畅的动画效果

### 6. 📤 数据导出
- 导出为 XML 格式
- 支持批量导出

## 🚀 安装方法

1. 下载或克隆本仓库
2. 打开 Chrome 浏览器，进入 `chrome://extensions/`
3. 开启右上角的"开发者模式"
4. 点击"加载已解压的扩展程序"
5. 选择本项目的 `src` 文件夹

## 📖 使用指南

### 从 Twitter 收集 Prompt

1. 访问任意 Twitter 帖子详情页
2. 点击帖子下方的 **"添加"** 按钮
3. 内容自动保存到本地和飞书（如已配置）

### 快捷插入 Prompt 到任意输入框

1. 在任意网页的文本输入框中点击（例如 ChatGPT、Claude、Midjourney 等）
2. 输入框右侧出现紫色浮动按钮 🔮
3. 点击按钮打开 Prompt 选择器
4. 使用搜索框快速定位需要的 Prompt
5. 选择插入模式（替换/追加）
6. 点击任意 Prompt 卡片即可插入

### 管理 Prompt

1. 点击扩展图标，选择"打开仪表板"
2. 在仪表板中可以：
   - 搜索 Prompt
   - 点击卡片查看详情
   - 编辑标题和内容
   - 添加模型分类标签
   - 删除不需要的内容

### 配置飞书同步

1. 在仪表板点击"设置"图标 ⚙️
2. 填写飞书应用凭据：
   - App ID
   - App Secret
   - Bitable Token（多维表格 Token）
   - Table ID（数据表 ID）
3. 点击"测试连接"验证配置
4. 点击"保存配置"

## 🛠️ 技术栈

- **Manifest V3** - 最新的 Chrome 扩展标准
- **Vanilla JavaScript** - 纯 JS，无框架依赖
- **Chrome Storage API** - 本地数据存储
- **Feishu Open API** - 飞书多维表格集成
- **CSS3 动画** - 流畅的用户体验

## 📁 项目结构

```
twitter-prompt-collector/
└── src/
    ├── manifest.json          # 扩展配置文件
    ├── background.js          # 后台服务（飞书同步）
    ├── content_script.js      # 内容脚本（页面注入 + 快捷插入）
    ├── dashboard.html         # 仪表板 HTML
    ├── dashboard.js           # 仪表板逻辑
    ├── dashboard.css          # 仪表板样式
    ├── popup.html             # 弹出窗口 HTML
    ├── popup.js               # 弹出窗口逻辑
    ├── popup.css              # 弹出窗口样式
    ├── styles.css             # 全局样式（包含快捷插入样式）
    └── icons/                 # 扩展图标
```

## 🎯 支持的 AI 模型

自动识别以下 AI 模型标签：

- Midjourney
- Nano Banana
- JiMeng (即梦)
- KeLing (可灵)
- GPT Image
- Flux
- Sora
- Veo
- Wan
- Vidu
- Hailuo (海螺)
- LTXV
- Grok

## 📝 数据结构

每个收集的 Prompt 包含以下字段：

```javascript
{
  id: "唯一标识",
  prompt: {
    original: "原始 Prompt 文本",
    title: "标题"
  },
  metadata: {
    author: "作者",
    models: ["Midjourney", "Flux"],
    timestamp: "2026-02-14T...",
    sourceUrl: "https://x.com/..."
  },
  media: [
    { type: "image", url: "..." },
    { type: "video", url: "...", poster: "..." }
  ],
  display: {
    cover: "封面图片 URL"
  },
  feishu_record_id: "飞书记录 ID（如已同步）"
}
```

## 🔐 隐私说明

- 所有数据存储在本地浏览器中
- 仅在配置飞书同步时才会上传数据
- 不会收集或上传任何个人信息
- 不会跟踪用户行为

## 🤝 贡献指南

欢迎提交 Issue 和 Pull Request！

## 📄 许可证

MIT License

## 👨‍💻 开发者

Created by TDSPACE AI

---

## 🆕 更新日志

### v1.1 (2026-02-14)
- ✨ 新增：Prompt 快捷插入功能
  - 支持在任意网页的输入框中快速插入收藏的 Prompt
  - 浮动按钮设计，不干扰页面布局
  - 支持搜索和两种插入模式（替换/追加）
  - 精美的 UI 和流畅动画

### v1.0 (2026-01-27)
- 🎉 初始版本发布
- Twitter 内容收集
- 仪表板管理
- 飞书同步
- 主题切换
- XML 导出
