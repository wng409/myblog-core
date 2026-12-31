# TechBlog CMS - 核心组件（源码可用）

> 一个基于 Node.js + Express + SQLite 的极简博客 CMS，开箱即用。
> 它同时是私有项目「0 元构建的赛博堡垒」中唯一对外公开源码（源码可用许可）的一部分。

[![Node.js](https://img.shields.io/badge/Node.js-v24_LTS-339933?logo=node.js&logoColor=white)](https://nodejs.org/)
[![Express](https://img.shields.io/badge/Express-4.x-000000?logo=express&logoColor=white)](https://expressjs.com/)
[![SQLite](https://img.shields.io/badge/SQLite-3-003B57?logo=sqlite&logoColor=white)](https://www.sqlite.org/)
[![Version](https://img.shields.io/badge/version-v1.2.2-blue.svg)](https://atomgit.com/wng409/myblog-core/releases)
[![License: MITNC-1.1](https://img.shields.io/badge/License-MITNC--1.1-red.svg)](./LICENSE)

**Language / 语言:** [English](README.md) | [简体中文](README.zh-CN.md)

---

## 概览与完整版的关系

- **上游完整项目**：个人私有项目（Proprietary），永久闭源。运行在自托管服务器 + Cloudflare Tunnel 之上，包含自动备份、镜像同步、告警自愈、状态监控、多用户权限、自定义页面托管等一整套能力，并承载真实数据与私有配置。架构展示白皮书：https://github.com/wng409/myblog-showcase
- **本仓库（myblog-core）**：把完整项目中可独立运行、不依赖任何隐私配置的博客内核抽取出来，以 **[MITNC-1.1（MIT + No Capture）](./LICENSE)** 源码可用许可发布（对普通个人与企业保留 MIT 式使用、修改与商用权限，仅排除符合特定行为的被排除方；非 OSI 定义的开源许可）。
- **一句话概括**：core 公开源码（MITNC-1.1），堡垒闭源。

> 因此，本仓库不是完整版的全部源码，也不包含任何部署脚本、密钥、私有配置或个人数据。它是一条能独立跑起来的干净内核。

### 包含 / 不包含对照

| 能力 | 本仓库（core，MITNC-1.1） | 完整版（私有，Proprietary） |
| --- | :---: | :---: |
| 前台展示 + 文章系统 | 是 | 是 |
| 插件短代码（callout / B 站视频 / YouTube） | 是 | 是（更多插件） |
| 后台管理（单管理员） | 是 | 是 |
| Markdown 写作 + 图片上传 | 是 | 是 |
| 深色模式 / 移动端适配 | 是 | 是 |
| 操作日志 / 回收站 / 孤儿图片清理 | 是 | 是 |
| 多语言 / i18n（内置简中 / English / 文言文 / 火星文） | 是 | 否 |
| 多用户三级权限 | 否 | 是 |
| 服务器状态监控页 | 否 | 是 |
| 动态短文 | 否 | 是 |
| 自定义静态页面托管 | 否 | 是 |
| 自动备份 / 单向镜像 / Webhook 告警 | 否 | 是 |
| Cloudflare Tunnel / Nginx 生产部署 | 否 | 是 |

> 表中「否」表示对应版本不包含该能力。需注意：多语言（i18n）为 core 独有特性，完整版未提供。

## 核心理念

在一个动辄需要上云、买高防、付费 CDN 的时代，这套系统证明了：只要架构足够优雅，零成本也能构筑企业级的个人数字堡垒。完整版运行在一台低配自托管节点上，通过 Cloudflare Tunnel 穿透外网，享受免费的高防与全球加速；按需开机、用完即走，构成物理级别的断网防御。本仓库公开源码的，正是这套堡垒中最核心、也最不敏感的博客引擎。

## 架构全景概览（完整版）

```text
[ 外网访问 ]
     |
     v
[ Cloudflare (免费高防 + Edge Cache + Tunnel) ]
     |
     v
[ 自托管节点（内网） ]
 |-- Node.js + Express + SQLite (WAL 模式)   <- 本仓库公开源码核心部分
 |-- EasyMDE（全本地化加载）
 |-- Nginx 反代
     |
     |--(定时净量备份)--> [ 私有主仓库 ] --(单向强制覆盖)--> [ 只读镜像 ]
     |
     |--(Webhook)--> [ 实时告警与自愈 ]
```

> 上图描述的是完整版的架构；本仓库只对应其中标注的那一块。

## 安全设计（core 中已实现）

- **严格内容安全策略（CSP）**：全站同源脚本（`script-src 'self'`），禁止内联 JS；唯一的防闪烁内联脚本以 **SHA-256 哈希指纹放行**，从根源收敛 XSS 面。
- **应用层防护**：`helmet` + `csrf-sync`（CSRF Token）+ `express-rate-limit`（登录限流）+ `DOMPurify` 输入清洗。
- **密码安全**：`scrypt` 加盐哈希、恒定时间比较。
- **上传安全**：`multer` 白名单校验 MIME 与扩展名，限制大小与字段数量；所有上传路由的 **CSRF 校验前置于 `multer`**，未携带合法 token 的请求在落盘之前即被拒绝。
- **上传失败回收**：文件落盘后若校验或入库失败，立即删除已落盘文件（文章封面、站点 Logo/头像），避免孤儿文件堆积。
- **设置并发保护**：「首页设置」表单会携带 Banner 配置的版本快照（`bannerVersion`），与库中当前值不一致时拒绝保存并提示「页面数据已过期」，避免早先打开、未刷新的旧页面覆盖甚至清空最新 Banner。
- **反向代理友好**：默认不信任代理头。在 `.env` 设置 `TRUST_PROXY=1` 后开启 `trust proxy`，正确识别 `X-Forwarded-For`。
- **模板 CSS 兜底**：主题色 / CSS URL 输出前经 `lib/view-safe.js` 清洗，避免破坏内联样式或注入额外声明。

## core 功能

**前台**
- 首页：Banner 轮播 + 推荐文章 + 最新文章
- 文章列表：标签筛选、关键词搜索、时间排序
- 文章详情：Markdown 渲染、插件短代码（`[[callout]]` / `[[bilibili]]`，客户端运行时 + 静态导出）、旧 B 站 iframe 字段
- 移动端适配 + 深色模式（跟随系统 / 浅色 / 深色）

**后台（单管理员账号）**
- 侧边栏导航：240px 固定侧边栏，桌面折叠为 64px 仅图标，移动端抽屉；当前菜单高亮；底部主题切换与返回首页
- 文章管理：新建 / 编辑 / 删除，支持本地上传或外链封面
- 回收站：软删除、恢复、彻底删除、清空、孤儿图片清理
- 首页管理：Banner 轮播（卡片式列表；移动端点击条目展开底部抽屉，含图片实时预览与纵向排布的编辑项）与推荐文章配置
- 操作日志：登录、文章、设置等操作留痕，支持筛选与分页
- 个人资料：修改用户名（含内置 `admin` 账号）与密码
- 多语言切换：在「首页设置」中切换前台语言（简体中文 / English / 文言文 / 火星文）
- 静态导出：`npm run export` 通过 `scripts/export.js` 生成公开的 `dist/` 静态站
- 插件系统：清单驱动 `plugins/plugins.json`，内置内容插件 `callout`、`bilibili` 与 `youtube`，编辑页工具栏可插入短代码，服务端渲染 slot + 同源客户端运行时；投票/评分/匿名点赞刻意不纳入（依赖多用户账号或外部 Worker）
- 通用 UI 基建：鸿蒙风原生弹窗 / Toast、胶囊分页、统一后台按钮与表单、编辑页返回 / 操作栏骨架、筛选 Tabs、暗色适配（从主站同步，不含私有业务）

## 插件：使用与开发

### 内置插件使用

在文章 Markdown 正文中直接写短代码即可；后台编辑页工具栏也提供「插入插件」下拉：

**提示框（callout）** —— 块级短代码，内部内容按 Markdown 渲染：

```markdown
[[callout type="tip" title="提示"]]
支持 **加粗**、列表与链接。
[[/callout]]
```

`type` 可选 `tip`（默认）、`info`、`warn`、`danger`；`title` 可省略。

**B 站视频（bilibili）** —— 嵌入短代码：

```markdown
[[bilibili bvid="BV1xx411c7mD"]]
[[bilibili bvid="BV1xx411c7mD" page="2" title="演示"]]
```

`bvid` 必须是合法 BV 号，或改用 `src="https://player.bilibili.com/player.html?..."`（仅接受 HTTPS 的 `player.bilibili.com/player.html`）。服务端只输出安全的占位结构与外链降级；客户端运行时会再次校验 URL 后才创建 iframe。

**YouTube 视频（youtube）** —— 嵌入短代码：

```markdown
[[youtube id="dQw4w9WgXcQ"]]
[[youtube url="https://www.youtube.com/watch?v=dQw4w9WgXcQ" title="演示"]]
```

`id` 为 11 位视频 ID；`url` 接受 `youtube.com/watch?v=`、`youtu.be/`、`/shorts/`、`/live/`、`/embed/` 链接（仅 HTTPS）。服务端输出占位结构与外链降级，客户端再次校验后加载 `https://www.youtube-nocookie.com/embed/<id>`。

说明：

- 围栏代码块（```）里的短代码不会解析；语法错误的短代码按普通文本显示。
- 摘要与 `dist/api/posts.json` 会自动剥离短代码块。
- 静态导出同样渲染这些 slot，但只在文章详情页注入插件 CSS/JS；`plugins/plugins.json` 不会进入 `dist/`。
- 启用/停用插件：编辑 `plugins/plugins.json` 的 `enabled` 数组，重启应用；静态站需重新执行 `npm run export`。清单缺失或损坏时按无插件降级（fail-closed），不影响站点运行。

### 开发一个插件

1. 在 `plugins/plugins.json` 中声明插件：

```json
"demo": {
  "name": "Demo",
  "version": "1.0.0",
  "scope": ["static", "dynamic"],
  "pages": ["post-detail"],
  "entry": "/plugins/demo/client/index.js",
  "style": "/plugins/demo/client/style.css",
  "shortcodes": [{ "name": "demo", "type": "embed", "args": ["text"] }],
  "editor": { "label": "Demo", "icon": "fa-star", "insert": "[[demo text=\"\"]]" }
}
```

- 插件 id：`[a-z][a-z0-9-]{1,31}`，并加入 `enabled` 数组。
- `scope`：`static` / `dynamic`；`pages`：`all`、`home`、`post-detail`、`post-list`、`about`。
- `entry` / `style` 必须位于 `/plugins/<id>/` 下；`api`（可选）仅允许站内 `/api/...` 路径。
- 短代码 `type`：`block`（需闭合标签）、`embed`（自闭合）、`inline`（行内）。

2. 在 `lib/plugins/shortcodes.js` 增加服务端渲染：实现 `renderDemo(meta, ctx)` 返回 HTML（所有文本/属性用 `escapeHtml` 转义），再在 `renderSlot` 中加 `case 'demo'` 分支。`meta` 结构为 `{ name, attrs, inner, raw }`；`attrs` 只接受双引号 `key="value"` 形式。可用 `ctx.lang` 输出多语言兜底文案，用 `encodeArgs(attrs)` 生成 `data-args`。

3. 在 `public/plugins/demo/client/index.js` 写客户端脚本：

```js
(function () {
  'use strict';
  if (!window.BlogPlugins) return;
  window.BlogPlugins.register('demo', {
    mount: function (el, args, ctx) {
      // el: [data-plugin="demo"] slot；args: 解码后的 data-args；ctx: { isStatic, pageType, postId, slug, isLoggedIn, config }
      el.setAttribute('data-ready', '1');
    }
  });
})();
```

脚本在 `plugins-runtime.js` 之后以 `defer` 注入；单个插件抛错不影响其他插件；标记了 `data-static="1"` 的 slot 会被运行时跳过。

4. 在 `public/plugins/demo/client/style.css` 写样式。样式表只会在 `pages` 匹配的页面加载；深色模式用 `html.dark` 与 `@media (prefers-color-scheme: dark) { html:not([data-theme="light"]) ... }`（主题脚本会在 `<html>` 上设置 `class="dark"` / `data-theme`）。

5. 编辑器入口与多语言：`editor.label` / `icon` / `insert` 决定工具栏下拉项；`insert` 中的 `{{random}}` 会替换为随机串。需要本地化标签时，在 `lib/i18n/` 四个语言文件中补充 `plugins.<id>.name` 与 `plugins.<id>.insert`（缺失时回落清单值），并保持四种语言 key 对齐。

6. 安全与边界：所有属性/文本必须转义；不要把短代码原始参数直接拼进 HTML；外链按协议与主机名白名单校验；禁止内联脚本/样式（CSP `script-src 'self'`）；插件 API 仅允许同源 `/api/...`；最终 Markdown HTML 经 DOMPurify 清洗；清单或短代码非法时 fail-closed 按普通文本处理。

7. 验证：先跑 `npm run check`，再新建/编辑含短代码的文章检查动态详情页；执行 `npm run export` 后检查 `dist/posts/<slug>.html` 是否包含 slot，以及注入的 `plugins-config`、`plugins-runtime.js` 和插件 CSS。

## 技术栈

| 层级 | 技术 |
| --- | --- |
| 运行时 | Node.js v24 LTS |
| 后端 | Express 4 |
| 模板 | EJS + express-ejs-layouts |
| 数据库 | SQLite3（WAL 模式） |
| Markdown | markdown-it |
| 编辑器 | EasyMDE（已本地化） |
| 上传 | multer |
| 会话 | express-session + session-file-store |
| 安全 | helmet + csrf-sync + express-rate-limit + DOMPurify |
| 静态导出 | `scripts/export.js` + EJS |

## 目录结构

```text
myblog-core/
|-- app.js                 # 应用入口：路由 + 中间件
|-- scripts/
|   |-- export.js          # SSG 静态导出（仅公开资产）
|-- plugins/
|   |-- plugins.json       # 启用插件清单（callout / bilibili / youtube）
|-- lib/
|   |-- users.js           # 账号、鉴权、日志、错误页
|   |-- plugins/           # registry.js（清单校验）+ shortcodes.js（markdown-it 规则）
|   |-- view-safe.js       # safeThemeColor / safeCssUrl
|   |-- i18n/              # 简体中文 / English / 文言文 / 火星文词典
|-- public/                # 静态资源
|   |-- css/{style.css,admin.css,site-v5.css,admin-v5.css,hm-ui.css,all.min.css,easymde.min.css}
|   |-- HarmonyOS_Sans_Regular.ttf   # 内置界面字体（许可声明见下文）
|   |-- js/{main.js,theme.js,popover-position.js,page-theme.js,plugins-runtime.js,posts.js,static-search.js,toast.js,
|   |        admin-sidebar.js,admin-ui.js,admin-settings.js,
|   |        admin-logs.js,admin-editor.js,login.js,easymde.min.js}
|   |-- plugins/{callout,bilibili,youtube}/client/{index.js,style.css}
|   |-- uploads/           # 运行时上传目录
|-- views/                 # EJS 模板
|   |-- layouts/           # 前台布局
|   |-- partials/          # theme-init / theme-switch / brand-color /
|   |                      # admin-sidebar / admin-shell-start / admin-shell-end
|   |-- posts/             # 文章列表 / 详情
|   |-- admin/             # login / dashboard / posts / settings / site / profile / logs
|-- db/                    # SQLite 数据库（运行时自动创建）
|-- sessions/              # 会话文件（运行时自动创建）
|-- LICENSE_Fonts          # HarmonyOS Sans 字体许可协议
|-- .env.example           # 环境变量示例
|-- package.json
```

## 环境要求

- Node.js v24 LTS
- npm 10+
- 编译工具（安装 `sqlite3` 原生模块时需要）：`build-essential`、`python3`
- `python3-setuptools`（Python 3.12+ 必需）：Python 3.12 起移除了 `distutils`，缺少该包会导致 `sqlite3` 原生模块编译失败

## 安装与运行

> **⚠️ 核心警告**：`.env.example` 默认 `NODE_ENV=production`，这会强制 Session Cookie 带上 `Secure` 标志。如果你在本地 `http://` 环境调试（没有 HTTPS），**必须**在 `.env` 中将其改为 `NODE_ENV=development`，否则登录成功后会被立刻踢回登录页！

**方式一：基于源码克隆（适合开发者 / 自定义修改）**
如果是从 Git 仓库克隆的源码，请严格使用 `npm ci` 以锁定依赖版本：
```bash
git clone https://gitcode.com/wng409/myblog-core.git
cd myblog-core
cp .env.example .env  # 记得修改 NODE_ENV 和 SESSION_SECRET
npm ci --omit=dev
npm start
```

**方式二：基于 Release 发行版（适合开箱即用 / 快速部署）**
如果下载的是 Release 中的 `myblog-1.2.1.tgz`，请直接使用 `npm install` 本地安装，无需 lockfile：
```bash
tar -xzf myblog-1.2.1.tgz
cd package
cp .env.example .env  # 记得修改 NODE_ENV 和 SESSION_SECRET
npm install
npm start
```

访问前台 `http://127.0.0.1:3000`，后台 `http://127.0.0.1:3000/admin`。

首次启动会自动创建 `db/`、`sessions/`、`public/uploads/`、`public/_tmp/` 目录和默认管理员：
- 若 `.env` 中配置了 `ADMIN_PASSWORD`，使用该密码；
- 否则随机生成一个初始密码：交互式终端（TTY）下打印到启动日志；非交互环境（Docker / systemd）下写入 `db/.initial-admin-password`（权限 600），避免密码留在日志里。

## 配置说明

| 变量 | 说明 |
| --- | --- |
| `PORT` | 监听端口（默认 3000） |
| `HOST` | 监听地址（默认 `0.0.0.0`，设为 `127.0.0.1` 仅本机访问） |
| `NODE_ENV` | `development` / `production`（影响 Cookie Secure 标志） |
| `SITE_NAME` | 站点名称（默认 `MyBlog`） |
| `SESSION_SECRET` | 会话密钥，必填 |
| `ADMIN_USERNAME` | 初始管理员用户名（仅首次启动生效） |
| `ADMIN_PASSWORD` | 初始管理员密码（仅首次启动生效，留空则随机生成） |
| `TRUST_PROXY` | 反向代理层数（默认关闭；Nginx / Cloudflare Tunnel 部署时设为 `1`） |

> `NODE_ENV=production` 时 Cookie 只在 HTTPS 下发送，本地 http 调试请使用 `development`。

## 部署

### 方案 A —— Docker（推荐）

仓库内置多阶段 `Dockerfile` 与 `docker-compose.yml`。

```bash
cp .env.example .env          # 填入 SESSION_SECRET：openssl rand -base64 32
docker compose up -d --build
```

启动后访问 <http://localhost:3000>。数据库、session 与上传文件分别存放在三个命名卷（`myblog-db`、`myblog-sessions`、`myblog-uploads`），重建镜像不会丢失文章与媒体。

不使用 Compose 时：

```bash
docker build -t myblog-core:1.2.1 .
docker run -d --name myblog -p 3000:3000 \
  --env-file .env \
  -v myblog-db:/app/db \
  -v myblog-sessions:/app/sessions \
  -v myblog-uploads:/app/public/uploads \
  myblog-core:1.2.1
```

注意事项：

- 容器监听 `0.0.0.0`，**不要**把 `HOST` 覆盖为 `127.0.0.1`，否则端口映射无法访问。
- 镜像以非特权用户 `node`（uid 1000）运行。若不用命名卷而改用宿主目录挂载，请先 `chown 1000:1000`。
- 首次启动的默认管理员密码写入容器内 `db/.initial-admin-password`（权限 600）。非 TTY 环境不会打印到容器日志，查看方式：
  `docker compose exec myblog cat db/.initial-admin-password`

### 方案 B —— systemd + Nginx（手动）

一套最小可用的生产部署：**systemd** 常驻进程 + **Nginx** 终止 TLS 并反向代理。路径与域名按你自己的环境调整。

**1. 放置代码并安装依赖**

```bash
sudo mkdir -p /var/www/myblog-core && sudo chown "$USER":"$USER" /var/www/myblog-core
cd /var/www/myblog-core
# 把仓库放到这里（git clone / rsync / scp）
npm ci --omit=dev
```

**2. 配置 `.env`**

```bash
cp .env.example .env
```

```ini
HOST=127.0.0.1            # 只监听本机回环，对外由 Nginx 承接
PORT=3000
NODE_ENV=production       # Cookie 会带 Secure 标志，因此必须走 HTTPS
SITE_NAME=My Blog
SESSION_SECRET=<openssl rand -base64 32 生成>
ADMIN_USERNAME=admin      # 仅首次启动生效
ADMIN_PASSWORD=<一个强密码>
```

> `NODE_ENV=production` 会让 Cookie 带上 `Secure`，站点必须通过 HTTPS 访问；若只想用 http 试跑，请用 `development`。

**3. 创建可写目录**

应用运行时会创建并写入 `db/`（含 WAL 文件）、`sessions/`、`public/uploads/`。

```bash
mkdir -p db sessions public/uploads
chmod -R u+rwX db sessions public/uploads
```

**4. systemd 服务**

`/etc/systemd/system/myblog-core.service`：

```ini
[Unit]
Description=myblog-core
After=network.target

[Service]
Type=simple
User=www-data
WorkingDirectory=/var/www/myblog-core
Environment=NODE_ENV=production
ExecStart=/usr/bin/node app.js
Restart=on-failure
RestartSec=3

[Install]
WantedBy=multi-user.target
```

```bash
sudo systemctl daemon-reload
sudo systemctl enable --now myblog-core
sudo systemctl status myblog-core --no-pager
```

> `User=www-data` 必须对 `db/`、`sessions/`、`public/uploads/` 有写权限（例如对这三个目录执行 `sudo chown -R www-data:www-data`）。

**5. Nginx 反向代理**

```nginx
server {
    listen 80;
    server_name blog.example.com;

    client_max_body_size 8m;   # 图片上传（multer 自身限制 5 MB）

    location / {
        proxy_pass http://127.0.0.1:3000;
        proxy_http_version 1.1;
        proxy_set_header Host              $host;
        proxy_set_header X-Real-IP         $remote_addr;
        proxy_set_header X-Forwarded-For   $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
    }
}
```

```bash
sudo nginx -t && sudo systemctl reload nginx
```

准备启用 HTTPS 时，加上 `listen 443 ssl;` 与证书路径（如 `sudo certbot --nginx`）—— 若用 `NODE_ENV=production`，这一步是必需的。

**6. 验证**

```bash
curl -s -o /dev/null -w "%{http_code}\n" http://127.0.0.1:3000/admin/login   # 期望 200
sudo journalctl -u myblog-core -n 30 --no-pager
```

**常见坑**

- **本机登录正常，经 Nginx 后登录不上** —— Cookie 带 `Secure` 而站点走的是 http。改用 HTTPS，或临时切到 `NODE_ENV=development`。
- **Nginx 返回 502** —— 服务没起来，或 `.env` 里的 `HOST`/`PORT` 与 `proxy_pass` 不一致。
- **上传报 500** —— `public/uploads/` 对服务运行用户不可写。
- **日志里的访客 IP 不对** —— 没有透传 `X-Forwarded-For`，或未在 `.env` 设置 `TRUST_PROXY=1`。应用默认不信任代理头，需显式配置 `TRUST_PROXY`（反代层数）后才会识别该头。

## 数据库备份

WAL 模式下请使用 SQLite 官方备份命令，不要直接 `cp` 主库文件：

```bash
sqlite3 db/database.sqlite ".backup 'db/backup-$(date +%Y%m%d-%H%M%S).sqlite'"
```

## 本地化的第三方前端资源与开源许可

为摆脱对公共 CDN 的运行时依赖，实现真正的离线可用与更严格的 CSP，本仓库将原本通过 CDN 引入的前端资源全部**本地化自托管**，其开源许可声明如下。

| 资源 | 本地路径 | 版本 | 来源 | 许可 |
| --- | --- | --- | --- | --- |
| Font Awesome Free | `public/css/all.min.css`、`public/webfonts/*` | 6.4.0 | 原经 Cloudflare CDN（cdnjs）引入 | 代码 MIT；图标 CC BY 4.0；字体 SIL OFL 1.1 |
| EasyMDE | `public/css/easymde.min.css`、`public/js/easymde.min.js` | 2.18.0 | 原经 CDN 引入 | MIT |
| HarmonyOS Sans | `public/HarmonyOS_Sans_*.ttf`（6 个字重，TTF） | Thin / Light / Regular / Medium / Bold / Black（未修改轮廓）| 华为终端有限公司官方发布 | HarmonyOS Sans Fonts License Agreement（免费商用）|

### HarmonyOS Sans 字体许可

仓库内 `public/HarmonyOS_Sans_*.ttf` 共 6 个 TTF 文件，为**华为终端有限公司**发布的官方 HarmonyOS Sans 字体（Thin / Light / Regular / Medium / Bold / Black 六个字重），本项目将其作为首选界面字体，六段 `@font-face` 统一使用 TTF 格式。

- **免费商用**：HarmonyOS Sans Fonts License Agreement 授予全球范围、免费、非独占的授权，允许使用、复制、合并、嵌入、捆绑、再分发和销售**未经修改**的字体副本，且可随软件一起分发。
- **本仓库因此保持字体原样分发，并随附协议全文**——完整文本见仓库根目录的 [`LICENSE_Fonts`](./LICENSE_Fonts)，符合协议第 4 条「保留版权声明与协议」的要求。
- **限制**：不得修改字体文件；不得将字体以**独立形式**再分发或销售。使用该字体创作的内容（页面、Logo、截图等）不受此限制。
- **署名**：本节即协议第 1 条要求的「在软件中显著声明使用了 HarmonyOS Sans Fonts」。
- **来源**：华为在 OpenHarmony `global_system_resources` 项目中发布。

删除 `public/HarmonyOS_Sans_*.ttf`、`public/css/site-v5.css` 顶部的 6 段 `@font-face` 以及 `views/layouts/layout.ejs` 中的字体 preload，站点会自动回落到 `--font-sans` 中的系统字体栈，功能不受影响。

### MIT License

以下 MIT 协议适用于上表资源中采用 MIT 许可的代码，版权归各原作者所有：

- EasyMDE — Copyright (c) Jeroen Akkerman
- Font Awesome Free（代码部分）— Copyright (c) Fonticons, Inc.

```text
MIT License

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

> Font Awesome 说明：代码采用 MIT 许可，图标采用 CC BY 4.0，字体采用 SIL OFL 1.1，详见 https://fontawesome.com/license/free。

## 开发规范（CSP 与前端）

服务端通过 `helmet` 启用了严格的 CSP（见 `app.js`），其中 `scriptSrcAttr: 'none'`、`img-src 'self' data: https:`。所有前端代码必须遵守：

- **禁止使用内联事件（`onclick` / `onchange` / `oninput` 等）**：CSP 的 `scriptSrcAttr: 'none'` 会让浏览器直接拦截，表现为"点击无反应"，排查困难。所有事件必须在外部 JS 文件中通过 `addEventListener` 绑定，需要传参时使用 `data-*` 属性。
  - 示例：用 `<button data-file-target="siteLogoFile">` 搭配 `public/js/*.js` 中的 `document.querySelectorAll('[data-file-target]')`，而不是 `onclick="document.getElementById('siteLogoFile').click()"`。
- **本地图片预览必须使用 `data:` URL**：CSP 的 `img-src` 不允许 `blob:`，`URL.createObjectURL(...)` 会被拦截。请用 `FileReader` 读取文件，把 `readAsDataURL()` 的结果赋给 `img.src`。
- **禁止内联 `<script>` 代码块**：所有 JavaScript 统一放在 `public/js/` 下。
- `style` 行内属性可用（未限制 `style-src-attr`），但优先使用 `public/css/` 中定义的类名。

提交前自检（无输出即为通过）：

```bash
grep -rnE '\son[a-z]+="' views/
```

## 贡献指南：多语言（i18n）

本仓库内置零依赖的多语言方案，欢迎贡献新语言或完善现有翻译。

**工作原理**

- 每种语言是 `lib/i18n/<code>.js` 中的一个 CommonJS 模块，导出扁平的 `{ 'key': '译文' }` 映射。
- 加载器 `lib/i18n.js` 在启动时扫描该目录，把每个 `.js` 文件都视为一种可用语言——无需手动注册。
- 默认语言为 `zh`；缺失的 key 会自动回退到 `zh`。
- 后台「首页设置」中的语言下拉由检测到的语言列表动态渲染，显示名取自 `lib/i18n.js` 中的 `LANG_LABELS`。

**新增一种语言**

1. 复制 `lib/i18n/en.js`（或 `zh.js`）为 `lib/i18n/<code>.js`，例如 `fr.js`。
2. 翻译各项取值，但**不要新增、重命名或删除任何 key**——必须与 `zh.js` / `en.js` 保持完全一致的 key 集合。
3. （可选）在 `lib/i18n.js` 的 `LANG_LABELS` 中补充显示名，例如 `fr: 'Français'`；若不补充，下拉将显示语言代码本身。
4. 用 `npm start` 重启，新语言即出现在后台「首页设置 → 语言」中。

**约定**

- key 采用 `命名空间.名称` 形式（如 `nav.home`、`posts.search`、`admin.logs.title`）。
- 取值保持纯文本：不要引入 HTML，也不要改变现有条目的拼接 / 插值约定。
- 运行时日志与错误页同样使用这套 key。

**提交前自检**

```bash
node -e "const a=Object.keys(require('./lib/i18n/zh.js')),b=Object.keys(require('./lib/i18n/fr.js'));console.log('缺失:',a.filter(k=>!b.includes(k)));console.log('多余:',b.filter(k=>!a.includes(k)))"
```

**贡献流程**：fork → 新建分支 → 添加或更新语言文件 → 向 `main` 提交 PR，并说明语言种类与翻译完整度。

## 更新记录

### v1.2.2 — 2026-12-31

**UI / UX 同步（自完整版，2026-12-26）**

- 仅同步通用 UI/UX 与缺陷修复；完整版的私密/个性化功能仍不引入（私密文章与内网空间、评论、动态、多用户角色、状态监控、分享海报 / 许可协议 / 作者显示名 / 默认署名、自定义页面、备份 / Cloudflare 配置、个人数据）。
- 设计令牌与卡片：新增 28/20/12 圆角令牌，统一卡片（桌面 28px / 移动 20px、柔和阴影、无描边）；首页文章卡、posts 主卡与侧栏、搜索框与标签使用椭圆角；首页文章流改为单张白卡 + 通栏 hover 行 + 左右内缩分隔线。
- 文章列表页：PC（≥901px）改为单张白卡列表 + 行分隔线 + 右侧 220px 封面缩略图 + 3 行摘要；移动端（≤900px）恢复固定 350px 高度卡片（200px 封面；有封面隐藏摘要、无封面 8 行摘要；标签为胶囊）。
- 文章详情：去掉卡片 / 代码块 / 图片 / 表格容器 / 返回按钮的描边；移动端（≤768px）为纯白扁平阅读流，左右 24px 留白、元信息紧凑、引用块 3px 主题竖线、代码块与表格可横向滚动；正文首块若与标题完全重复则在渲染时剔除。
- 按钮：对齐 hmui demo（基础 40px / 小号 32px、14px / 700、圆角 20px、Demo 阴影与缓动）；次按钮 5% 浅灰填充，回收站 / 返回 / 清理孤儿图片使用浅主题色描边；Alert 按钮为等宽 44px 胶囊（取消：5% 浅灰底 + 鸿蒙蓝字；主按钮：固定鸿蒙蓝）；确认弹窗默认「取消 / 确认」对称文案并自动做字数对齐。
- 后台：日志高级筛选弹窗 PC 四角 24px、移动端底部抽屉，表单改为纵向堆叠；文章列表卡片 20px 圆角、16px 18px 内边距、悬停浮起；移动端编辑器保持 textarea 输入管线与回车 / IME 护栏（不吞换行、不误提交），CodeMirror 字号 16px。
- 列表与摘要：`toExcerpt` 去掉短代码标签但保留块内可读文字（如 callout 内容）并清理截断的 Markdown 残片；列表 SQL 取 2000 字；首页始终渲染摘要（i18n 兜底文案）；静态搜索卡片与服务端列表一致（封面 / 摘要 / `has-cover`）。
- 弹层与插件：移动端弹层忽略触点，仅按锚点左右判断并做视口防裁切与 ResizeObserver 重算；视频插件容器沿用「文章分享」控件形制（28/20px 圆角、无描边、16:9），降级按钮使用站点主题色（`--primary`）；callout 提示框刻意不走鸿蒙卡片，改为横平竖直的直角边框（`border-radius: 0` + 1px 实线 + 4px 左侧强调条）。
- 多语言：新增 `home.excerptFallback`，四种语言对齐到 396 个 key。

**插件系统 + UI / 安全同步（2026-12-20）**

- 新增清单驱动的短代码插件框架（`plugins/plugins.json`、`lib/plugins/registry.js`、`lib/plugins/shortcodes.js`），内置内容插件 `callout`、`bilibili` 与 `youtube`；同源运行时 `public/js/plugins-runtime.js` 在客户端挂载 slot，编辑页工具栏新增「插入插件」选择器。
- 静态导出渲染插件 slot，仅向匹配页面注入插件 CSS/脚本/配置，`plugins/plugins.json` 不进入 `dist/`；摘要函数会剥离短代码块。
- 明确不移植闭源/私有能力：匿名点赞 Worker、投票/评分（依赖多用户账号）、评论、动态、状态监控、备份、Cloudflare 配置与个人数据均不纳入。
- 错误页改为 hmui 风格毛玻璃卡片（24px 卡片、23px 胶囊按钮、14px 消息块），通过 `public/js/page-theme.js` 跟随站点深浅色。
- 文章详情返回按钮改为后台同款胶囊按钮，悬停跟随动态主题色；主题色输出经 `lib/view-safe.js` 清洗。
- 主题下拉改用视口感知 `public/js/popover-position.js`（portal 到 body、越界/遮挡翻转、触点定位、rAF 节流）；`lib/render.js` 复用模块级 Intl 格式化实例。
- 多语言：新增 `plugins.*` key，四种语言对齐到 395 个 key。

**UI 基建（从主站同步，已剥离业务逻辑）**

- `public/js/hm-ui.js` 升级为原生 `<dialog>` 实现，补齐 Toast 桥接、外链安全校验与不支持 dialog 时的降级；弹窗改为无图标毛玻璃视觉，样式见 `public/css/hm-ui.css`。
- 全站分页器统一为胶囊按钮：亮 / 暗两套配色、窄屏自动换行；暗色模式针对真实 DOM（`ul > li > a/span`）单独覆盖。
- 后台按钮统一为 36px 胶囊规范；表单控件改为 12px 圆角、无边框、`var(--surface-alt)` 浅灰底，聚焦使用 3px 品牌色发光。
- 同步编辑页通用骨架：`.ed-page` / `.ed-header` / `.ed-card`、胶囊返回按钮 `.ed-back`、吸底毛玻璃操作栏 `.ed-actions` 与 `.ed-btn-primary` / `.ed-btn-cancel`。
- 新增胶囊筛选 Tabs（`.comment-tabs` / `.filter-tab.active`）；补充 `.dark` 下输入框 / 文本域 / 下拉框的半透明背景、边框与聚焦高亮适配。
- 未引入主站私有功能（多用户、状态监控、动态短文、自定义页面、备份脚本、个人数据）。

**字体**

- 完整注册 HarmonyOS Sans 六个字重（100 / 300 / 400 / 500 / 700 / 900）：补齐 Thin / Light / Medium / Bold / Black 五个 TTF，六段 `@font-face` 统一使用 TTF；统一 `--font-sans` 字体栈并预加载 Regular。

**站点设置修复**

- 社交链接改为实时写入隐藏域，修复提交后被清空的问题；后端对空隐藏域及「非空但全部被安全规则拒绝」的链接保留旧值，主动删光仍可清空。
- 社交链接 URL 兼容 `http://` 与无协议输入（自动补全 `https://`），危险字符过滤规则不变。
- 调整社交链接行宽度：类型选择器固定 120px，URL 输入框占据剩余空间，移动端仍各占整行。

**i18n 完整化（清除全站硬编码文案）**

- `public/js/hm-ui.js` 内置 zh / en 文案字典（按 `body[data-lang]` 切换、缺词回落中文），弹窗 / 确认框 / 外链警告 / 语气判断正则全部支持双语言；core 版本与主站自此分叉（主站为纯中文版）。
- 各后台交互脚本（文章编辑器、站点设置、首页设置、操作日志、登录页、静态站搜索）的提示文案全部改为模板按语言注入 `data-*`，前端仅保留英文兜底——英文站不再出现中文弹窗与占位符。
- 编辑页 body 注入 `data-msg-*`，标题 / 正文校验与图片上传提示走 i18n；首页轮播按钮 aria-label 走 `home.carousel.slideN` 插值；社交平台名（知乎 / 微信）按站点语言显示「知乎 / Zhihu」「微信 / WeChat」。
- 上传类型 / 内容校验错误改走 i18n，并以 `err.code` 标记替代中文文案匹配；错误页缺词兜底修正为 `t(lang, key, fallback)` 形式（此前 `||` 写法因缺词返回 key 永不生效）。
- 语言文件新增 14 个 key、移除 48 个无引用死 key，四种语言（zh / en / classical / mars）全部对齐 388 个 key（当前 395），切换语言不再回退中文。

**安全同步（与主站 myblog 对齐，2026-12-31）**

- 请求体加固：`express.json` / `express.urlencoded` 关闭 `inflate`（修复 body-parser 压缩体尾部字节崩溃 CVE-2026-111181）；依赖升级 `body-parser` 1.20.9、`proxy-addr` 2.0.8、`dompurify` 3.5.3、`multer` 2.5.0、`markdown-it` 14.5.0（`linkify-it` 5.0.5）。
- 登录防 CSRF：`GET/POST /admin/login` 均挂载 CSRF 校验，登录表单新增 `_csrf` 隐藏域（移除原「登录页不挂载」的已知取舍）。
- `lib/view-safe.js` 的 `safeCssUrl` 拒绝协议相对 URL（`//host`、`/\host`），与写入端 `sanitizeUrl` 同口径。
- 密码哈希升级：新哈希使用 scrypt 强参数（`N=65536, r=8, p=1, maxmem=128MB`，`v2:` 前缀）；旧格式哈希兼容校验，登录成功后自动升级为 v2（不改 `pwd_tag`，不影响其它会话）；密码策略本身不变（≥10 位且包含两类字符）。
- 删除图片优化：删除文章 / 清空回收站改为一次引用快照 + 异步 `unlink`（不再逐图多次全表扫描、不阻塞事件循环）。

### v1.2.1 — 2026-12-05

**安全**

- 上传落盘回收：文章新建/编辑与站点 Logo/头像上传在「校验失败 / 入库失败」时删除已落盘文件，避免孤儿文件堆积。

### v1.2.0 — 2026-11-21

**安全**

- CSRF 从已归档的 `csurf` 迁移到 `csrf-sync`（Synchronizer Token Pattern）。令牌存在 session；普通表单只接受 body/header，`?_csrf=` **仅 multipart** 可用（CSRF 必须早于 multer）。
- 删除 `role` 字段——项目为单用户模型，登录即管理员（老库启动时自动迁移）。
- 密码策略：至少 10 位且包含两类字符；改密后其它会话失效，当前会话保持登录。
- 上传加固：所有图片入口（含站点设置）校验文件头，文件名改用 `crypto.randomBytes`。
- `sanitizeUrl` 拒绝引号/括号/反引号/空白；社交链接强制类型白名单。

**数据完整性**

- 数组/对象字段直接丢弃，不再被静默写成 `[object Object]`。
- 新建强制标题/正文；编辑改为**部分更新**（未提交字段保持原值，空 slug 不改 permalink）。
- 删除/恢复/永久删除/清空检查 `this.changes`，不存在的记录不再提示成功。
- Banner 标题允许 `<`/`>`（存原文、输出转义）；`bannerItems` JSON 不再被当作 HTML 清洗。
- Email 社交链接接受裸邮箱并自动存为 `mailto:`。

**静态站与体验**

- 恢复输出 `<body data-static>`，静态站搜索/标签/排序/分页重新生效；静态站不再被 `main.js` 劫持回车跳转。
- 提示文案过滤（长度/标签/URL）；`toast.js` 不再与 `hm-ui` 重复弹窗。
- 轮播圆点改为按钮；`<html lang>` 跟随语言；`SITE_TZ` 可配置。

**性能与维护**

- 标签池缓存（60 秒）、后台列表分页（20 条/页）、孤儿清理异步化并支持 `?dryRun=1`。
- `npm run check` 检查全部 JS/EJS；`lib/render.js` 统一 `fmtTime` 实现。

**发行附件**

- `myblog-core-1.2.0.tar.gz` / `.zip` —— 完整源码（含 Docker 配置，不含 `.env`、数据库与 `node_modules`）
- `myblog-core-1.2.0-docker.zip` —— 仅 Docker 部署文件（`Dockerfile` / `docker-compose.yml` / `.dockerignore` / `.env.example`）
- 本版本未预构建容器镜像（发布环境无 Docker），请用上述文件执行 `docker compose up -d --build` 自行构建


### v1.1.2 — 2026-11-15

**修复**

- 启动时补齐 `public/_tmp` 目录的自动创建。此前仅创建 `db/`、`sessions/`、`public/uploads/` 三个目录，而 `Dockerfile` 与本 README 都声明了**四个**目录，导致 Node 与容器两种部署方式下的磁盘结构不一致。该问题由部署冒烟测试发现。
- 上传行为无变化：`multer` 仍写入 `public/uploads/<日期>/`；`public/_tmp` 是保留路径，在 `/_tmp/` 处被显式拦截（404）。

**文档**

- `.env.example` 增加说明：`NODE_ENV=production` 会给 session cookie 打上 `Secure` 标志，只经 HTTPS 下发。纯 HTTP 本地调试需改为 `NODE_ENV=development`，否则登录成功（`302 → /admin`）后会立刻被弹回登录页。

### v1.1.1 — 2026-11-15

- **Docker 部署支持**：多阶段 `Dockerfile`（deps 阶段编译 sqlite3、非 root 的 `node` 用户、内置 `HEALTHCHECK`）、带三个命名卷的 `docker-compose.yml`、`.dockerignore`，并补齐此前缺失的 `.env.example`。
- 双语 README 增加 Docker 快速开始，同时保留 systemd + Nginx 手动部署路径。

### v1.1.0 — 2026-11-15

- 首个稳定版：内置 HarmonyOS Sans（含 `LICENSE_Fonts`）、浅色 SaaS 页脚配色、无封面卡片不再渲染占位图、日志页鸿蒙设备图标、博文列表 150 字摘要。

## 许可与协议

- **本仓库（myblog-core）**：采用 **[MIT + No Capture License（MITNC-1.1）](./LICENSE)** 授权（`SPDX-License-Identifier: LicenseRef-MITNC-1.1`），原文基于官方冻结的 [`v1.1`](https://github.com/the-shop/mitnc/tree/v1.1) 版本。
  - **对普通用户宽松授权（含商用）**：非"被排除方（Excluded Party）"的个人、团队与企业均可自由使用、复制、修改、合并、发布、分发、再许可与**商业销售**本代码，宽松程度与 MIT 一致。
  - **被排除方范围**：在公开第三方作品上训练模型后，却**对外阻止或实质降级合法科研/模型研究，同时内部模型不受限**（非对称研究限制），或**仅向受邀/VIP 圈层提供前沿模型能力而不按公平公开条款向大众提供**（非对称 VIP 门槛）的主体及其受控集团，以及仅代表其行事的员工、承包商、代理、爬虫与流水线。安全港（开放权重、狭义安全护栏、强制制裁与法律要求、最长 90 天非商业预发布窗口等）及**连续 30 天公开纠正后恢复授权的退出通道**详见 [`LICENSE`](./LICENSE)。
  - **允许普通用户用 AI 辅助开发**：非排除方可将本代码发送给任何第三方 AI 服务用于自身目的的会话级临时推理（第 2(d) 条）；AI 服务不得因此获得超范围留存或用于训练、评估、蒸馏的权利。
  - **源码可用，非 OSI 开源**：因包含针对特定行为主体的限制（不满足 OSI 开源定义第 5 条），属于 **source-available（源码可用）** 许可证，代码托管平台会显示为 `Other` / 自定义许可。
  - **声明传递与 TDM 权利保留**：复制或分发本代码须完整保留版权声明、许可全文与 SPDX 标识（第 1 条）；明确保留全部文本与数据挖掘（TDM）权利（含欧盟《数字单一市场版权指令》2019/790 第 4(3) 条及全球同等法规下的保留权）。
  - **历史版本说明**：本仓库在切换为 MITNC-1.1 之前已按 MIT 许可公开的历史版本，就已获得的副本而言仍按原 MIT 许可授权；自本次变更起的代码按 MITNC-1.1 授权。
- **本地化第三方资源**：见[本地化的第三方前端资源与开源许可](#本地化的第三方前端资源与开源许可)。第三方组件与字体仍按其各自原许可证授权（例如 HarmonyOS Sans 字体依其自身协议仍可免费商用）；MITNC-1.1 的排除条款仅约束本仓库自身代码。
- **上游完整项目**：个人私有项目（Proprietary），永久闭源。本仓库不包含其完整源码、部署脚本与私有配置，未经作者明确书面许可，禁止复制、修改、分发或用于任何商业用途。