# 菜谱管家

一个智能菜谱管理应用，支持 AI 解析导入菜谱，让烹饪变得更简单。

## 功能特点

- **智能导入**: 粘贴小红书、抖音等平台的菜谱链接或文本，AI 自动解析生成结构化菜谱
- **模板管理**: 支持自定义菜谱模板，满足不同类型的菜谱需求
- **本地存储**: 所有数据存储在本地 SQLite 数据库，安全可靠
- **局域网访问**: 手机连接同一 WiFi 后可通过局域网地址访问
- **精美界面**: 简洁优雅的用户界面，支持移动端适配

## 技术栈

- **后端**: Node.js + Express
- **数据库**: SQLite (better-sqlite3)
- **AI**: OpenAI API (支持自定义模型和接口地址)
- **前端**: 原生 HTML/CSS/JavaScript

## 快速开始

### 环境要求

- Node.js >= 14.0.0
- npm 或 yarn

### 安装步骤

1. 克隆项目到本地
   ```bash
   git clone <repository-url>
   cd menu-app
   ```

2. 安装依赖
   ```bash
   npm install
   ```

3. 启动服务
   ```bash
   npm start
   ```

4. 访问应用
   - 本机访问: http://localhost:3821
   - 局域网访问: 控制台会显示局域网 IP 地址

### 配置 AI API

首次使用需要在「设置」页面配置 OpenAI API:

1. 进入「设置」页面
2. 填写 API Key (必填)
3. 填写 Base URL (可选，用于自定义接口地址)
4. 填写模型名称 (可选，默认 gpt-4o-mini)

支持的 OpenAI 兼容接口:
- OpenAI 官方 API
- Azure OpenAI
- 其他兼容 OpenAI 接口的服务

## 使用指南

### 导入菜谱

1. 点击右上角「+ 导入菜谱」或进入「导入」页面
2. 粘贴菜谱链接 (如小红书文章链接) 或直接粘贴文本内容
3. 选择菜谱模板 (可选)
4. 点击「解析并导入」，AI 会自动提取菜谱信息
5. 确认后保存到菜谱库

### 管理模板

1. 进入「模板管理」页面
2. 可以添加、编辑、删除模板
3. 模板定义了菜谱的步骤结构
4. 内置三种模板:
   - 标准菜谱模板
   - 简易菜谱模板
   - 详细菜谱模板

### 查看菜谱

- 点击菜谱卡片查看详细信息
- 菜谱信息包括: 食材清单、烹饪步骤、小贴士、难度、烹饪时间
- 可以编辑或删除已有菜谱

## 项目结构

```
menu-app/
├── data/              # 数据库文件目录
│   └── menu.db        # SQLite 数据库
├── public/            # 前端静态文件
│   └── index.html     # 单页面应用
├── server.js          # Express 服务端
├── package.json       # 项目配置
└── README.md          # 说明文档
```

## API 接口

### 设置相关
- `GET /api/settings` - 获取设置
- `POST /api/settings` - 更新设置

### 菜谱模板
- `GET /api/templates` - 获取模板列表
- `POST /api/templates` - 创建模板
- `PUT /api/templates/:id` - 更新模板
- `DELETE /api/templates/:id` - 删除模板

### 菜谱管理
- `GET /api/recipes` - 获取菜谱列表
- `GET /api/recipes/:id` - 获取单个菜谱
- `POST /api/recipes` - 创建菜谱
- `PUT /api/recipes/:id` - 更新菜谱
- `DELETE /api/recipes/:id` - 删除菜谱

### AI 解析
- `POST /api/parse` - 解析菜谱链接或文本

## 安全说明

- 应用仅允许局域网访问，外网无法直接访问
- 支持 IP 白名单验证 (127.0.0.1, 10.x, 172.16-31.x, 192.168.x)
- API Key 存储在本地数据库，不会上传到服务器

## 开发相关

### 运行开发环境
```bash
npm start
```

### 修改端口
在 `server.js` 中修改 `PORT` 常量:
```javascript
const PORT = 3821;  // 改为你需要的端口
```

## 常见问题

**Q: 为什么无法访问?**
A: 请确保:
- 服务已正常启动
- 访问地址正确 (查看控制台输出的地址)
- 如果是手机访问，确保连接同一 WiFi

**Q: AI 解析失败怎么办?**
A: 请检查:
- API Key 是否正确配置
- Base URL 是否正确 (如使用第三方服务)
- 网络连接是否正常
- 尝试直接粘贴文本内容而非链接

**Q: 数据存储在哪里?**
A: 所有数据存储在 `data/menu.db` SQLite 数据库文件中

## License

ISC