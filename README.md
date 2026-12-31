# TechBlog CMS - Source-Available Core Component

> A minimalist blog CMS based on Node.js, Express, and SQLite, ready to use out of the box.
> It is the only publicly released (source-available) component of the private project "Zero-Cost Cyber Fortress".

[![Node.js](https://img.shields.io/badge/Node.js-v24_LTS-339933?logo=node.js&logoColor=white)](https://nodejs.org/)
[![Express](https://img.shields.io/badge/Express-4.x-000000?logo=express&logoColor=white)](https://expressjs.com/)
[![SQLite](https://img.shields.io/badge/SQLite-3-003B57?logo=sqlite&logoColor=white)](https://www.sqlite.org/)
[![Version](https://img.shields.io/badge/version-v1.2.2-blue.svg)](https://atomgit.com/wng409/myblog-core/releases)
[![License: MITNC-1.1](https://img.shields.io/badge/License-MITNC--1.1-red.svg)](./LICENSE)

**Language / 语言:** [English](README.md) | [简体中文](README.zh-CN.md)

---

## Overview and Relationship with the Full Version

- **Upstream Complete Project**: A personal private project (Proprietary), permanently closed-source. It runs on a self-hosted server behind a Cloudflare Tunnel, featuring automated backups, mirror synchronization, alerting and self-healing, status monitoring, multi-user roles, and custom page hosting. It holds real data and private configurations. Architecture whitepaper: https://github.com/wng409/myblog-showcase
- **This Repository (myblog-core)**: Extracts the independently runnable blog engine from the complete project, free of any privacy-related configurations, and releases it under the **[MITNC-1.1 (MIT + No Capture)](./LICENSE)** source-available license (MIT-style permissions for everyone except Excluded Parties; not OSI open source).
- **Summary**: Core is source-available (MITNC-1.1), the Fortress is closed-source.

> Therefore, this repository is **NOT** the full source code of the complete version, nor does it contain any deployment scripts, secrets, private configurations, or personal data. It is a clean, independently runnable core.

### Feature Comparison

| Capability | This Repo (core, MITNC-1.1) | Complete Version (Private, Proprietary) |
| --- | :---: | :---: |
| Frontend display + Article system | Yes | Yes |
| Plugin shortcodes (callout / Bilibili / YouTube) | Yes | Yes (more plugins) |
| Static site export (SSG) | Yes | Yes |
| Admin Panel (Single Administrator) | Yes | Yes |
| Markdown writing + Image upload | Yes | Yes |
| Dark mode / Mobile adaptation | Yes | Yes |
| Operation logs / Recycle bin / Orphan image cleanup | Yes | Yes |
| Multi-language / i18n (zh / en / classical / mars built in) | Yes | No |
| Multi-user roles (admin / editor / viewer) | No | Yes |
| Server status monitoring page | No | Yes |
| Short posts (Moments) | No | Yes |
| Custom static page hosting | No | Yes |
| Automated backup / One-way mirror / Webhook alerts | No | Yes |
| Cloudflare Tunnel / Nginx production deployment | No | Yes |

> A "No" marks a capability not included in that column's version. Note: multi-language (i18n) is a core-only feature, not offered in the complete version.

## Core Philosophy

In an era where deploying a blog often requires going to the cloud, buying DDoS protection, or paying for CDNs, this system proves that with an elegant architecture, an enterprise-grade personal digital fortress can be built for zero cost. The complete version runs on a low-spec self-hosted node, penetrating the external network through a Cloudflare Tunnel for free DDoS protection and global acceleration. It boots on demand and goes offline when done, forming a physical disconnected defense. This repository opens the most core and least sensitive blog engine.

## Architecture Overview (Full Version)

```text
[ External Access ]
     |
     v
[ Cloudflare (Free DDoS Protection + Edge Cache + Tunnel) ]
     |
     v
[ Self-hosted Node (Intranet) ]
 |-- Node.js + Express + SQLite (WAL Mode)   <- Source-available core part in this repo
 |-- EasyMDE (Fully localized)
 |-- Nginx Reverse Proxy
     |
     |--(Scheduled Clean Backup)--> [ Private Main Repo ] --(One-way Force Overwrite)--> [ Read-only Mirror ]
     |
     |--(Webhook)--> [ Real-time Alerts & Self-healing ]
```

> The diagram above describes the **complete version**; this repository only corresponds to the marked block.

## Security Design (Implemented in core)

- **Strict Content Security Policy (CSP)**: Same-origin scripts (`script-src 'self'`), blocking inline JS. The only anti-FOUC inline script is whitelisted using a **SHA-256 hash fingerprint**, minimizing XSS surface.
- **Application Layer Protection**: `helmet` + `csrf-sync` (CSRF Token) + `express-rate-limit` (Login rate limiting) + `DOMPurify` (Input sanitization).
- **Password Security**: `scrypt` salted hash, constant-time comparison.
- **Upload Security**: `multer` whitelist validation for MIME and extensions, limits on size and field count. **CSRF validation runs before `multer`** on every upload route, so a request without a valid token is rejected before anything touches the disk.
- **Upload Failure Cleanup**: if validation or DB persistence fails after a file has landed on disk, the file is unlinked immediately (article covers and site logo/avatar), preventing orphan files from accumulating.
- **Settings Concurrency Guard**: the Homepage settings form carries a snapshot (`bannerVersion`) of the stored banner configuration. If it no longer matches, the save is rejected with a "page is out of date" message instead of overwriting newer data — a stale browser tab can no longer wipe or clobber the banner list.
- **Reverse Proxy Friendly**: Trust proxy is disabled by default. Enable it by setting `TRUST_PROXY=1` in `.env` to correctly identify `X-Forwarded-For`.
- **Template CSS Guard**: theme colour / CSS URL values pass through `lib/view-safe.js` before being emitted into inline styles.

## Core Features

**Frontend**
- Homepage: Banner carousel + Featured posts + Latest posts
- Article list: Tag filtering, keyword search, time sorting
- Article detail: Markdown rendering, plugin shortcodes (`[[callout]]` / `[[bilibili]]`, client runtime + static export), legacy Bilibili iframe field
- Mobile adaptation + Dark mode (Follows system / Light / Dark)

**Admin Panel (Single Administrator)**
- Sidebar navigation: 240px fixed sidebar, 64px icon-only collapse on desktop, mobile drawer; active item highlight; theme switch and Back to Home at the bottom
- Article management: Create / Edit / Delete, supports local upload or external image URL
- Recycle Bin: Soft delete, restore, permanent delete, empty, orphan image cleanup
- Homepage settings: Banner carousel (card list on desktop; on mobile, tap an item to open a bottom sheet with a live image preview and vertically stacked fields) and featured posts configuration
- Operation logs: Login, article, settings operations traced, supports filtering and pagination
- Profile: Modify username (including the built-in `admin` account) and password
- Internationalization: Switch the site language (Simplified Chinese / English / Classical Chinese / Martian) in Homepage settings
- Static export: `npm run export` renders a public `dist/` site from `scripts/export.js`
- Plugin system: manifest-driven `plugins/plugins.json` with content plugins `callout`, `bilibili` and `youtube`, editor toolbar picker, server-rendered slots + same-origin runtime; vote/rating/anonymous likes are intentionally not bundled (they need multi-user accounts or an external Worker)
- Shared UI foundation: HarmonyOS-style native dialog / toast, capsule pagination, unified admin buttons and forms, editor back / action-bar skeleton, filter tabs and dark-mode adaptations (synced from the main site without private business logic)

## Plugins: Usage & Development

### Using built-in plugins

Write shortcodes directly in the Markdown body; the editor toolbar also provides an "Insert plugin" picker:

**Callout** — block shortcode, inner content is rendered as Markdown:

```markdown
[[callout type="tip" title="Tip"]]
Supports **bold**, lists and links.
[[/callout]]
```

`type` accepts `tip` (default), `info`, `warn`, `danger`; `title` is optional.

**Bilibili video** — embed shortcode:

```markdown
[[bilibili bvid="BV1xx411c7mD"]]
[[bilibili bvid="BV1xx411c7mD" page="2" title="Demo"]]
```

`bvid` must be a valid BV id, or pass `src="https://player.bilibili.com/player.html?..."` (only HTTPS `player.bilibili.com/player.html` is accepted). The server renders a safe slot with a fallback link; the client runtime creates the iframe only after re-validating the URL.

**YouTube video** — embed shortcode:

```markdown
[[youtube id="dQw4w9WgXcQ"]]
[[youtube url="https://www.youtube.com/watch?v=dQw4w9WgXcQ" title="Demo"]]
```

`id` is the 11-character video id; `url` accepts `youtube.com/watch?v=`, `youtu.be/`, `/shorts/`, `/live/` and `/embed/` links (HTTPS only). The server renders a slot with a fallback link, and the runtime loads `https://www.youtube-nocookie.com/embed/<id>` after re-validating the URL.

Notes:

- Shortcodes inside fenced code blocks are ignored; malformed shortcodes fall back to plain text.
- Excerpts and `dist/api/posts.json` strip shortcode blocks automatically.
- Static export renders the same slots and injects plugin CSS/JS only on post detail pages; `plugins/plugins.json` is never copied into `dist/`.
- Enable/disable plugins by editing the `enabled` array in `plugins/plugins.json`, then restart the app and run `npm run export` again for the static site. A missing or invalid manifest fails closed (no plugins) without breaking the site.

### Developing a plugin

1. Declare the plugin in `plugins/plugins.json`:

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

- Plugin id: `[a-z][a-z0-9-]{1,31}`; add it to the `enabled` array.
- `scope`: `static` / `dynamic`; `pages`: `all`, `home`, `post-detail`, `post-list`, `about`.
- `entry` / `style` must live under `/plugins/<id>/`; `api` (optional) must be a same-origin `/api/...` path.
- Shortcode `type`: `block` (needs closing tag), `embed` (self-closing), `inline`.

2. Add a server renderer in `lib/plugins/shortcodes.js`: implement `renderDemo(meta, ctx)` returning HTML (escape all text/attributes with `escapeHtml`), then add a `case 'demo'` branch in `renderSlot`. `meta` contains `{ name, attrs, inner, raw }`; `attrs` only supports double-quoted `key="value"` pairs. Use `ctx.lang` for localized fallback text and `encodeArgs(attrs)` for the `data-args` attribute.

3. Add a client script at `public/plugins/demo/client/index.js`:

```js
(function () {
  'use strict';
  if (!window.BlogPlugins) return;
  window.BlogPlugins.register('demo', {
    mount: function (el, args, ctx) {
      // el: [data-plugin="demo"] slot; args: decoded data-args; ctx: { isStatic, pageType, postId, slug, isLoggedIn, config }
      el.setAttribute('data-ready', '1');
    }
  });
})();
```

Scripts are injected with `defer` after `plugins-runtime.js`; an exception in one plugin does not break others, and slots marked `data-static="1"` are skipped by the runtime.

4. Add styles at `public/plugins/demo/client/style.css`. The stylesheet is linked only on pages matched by `pages`; support dark mode via `html.dark` and `@media (prefers-color-scheme: dark) { html:not([data-theme="light"]) ... }` (the theme script sets `class="dark"` / `data-theme` on `<html>`).

5. Editor picker and i18n: `editor.label` / `icon` / `insert` create the toolbar item; `{{random}}` in `insert` is replaced with a random token. For localized labels, add `plugins.<id>.name` and `plugins.<id>.insert` to all four files in `lib/i18n/` (manifest values are the fallback); keep the four key sets aligned.

6. Security and limits: escape every attribute/text; never output raw shortcode arguments; validate URLs by protocol and hostname allowlist; no inline scripts/styles (CSP `script-src 'self'`); use same-origin `/api/...` only for plugin APIs; final Markdown HTML passes through DOMPurify; malformed manifests and shortcodes fail closed to plain text.

7. Verify with `npm run check`, then create/edit a post containing the shortcode and check the dynamic detail page; run `npm run export` and inspect `dist/posts/<slug>.html` for the slot plus injected `plugins-config`, `plugins-runtime.js` and plugin CSS.

## Tech Stack

| Layer | Technology |
| --- | --- |
| Runtime | Node.js v24 LTS |
| Backend | Express 4 |
| Template | EJS + express-ejs-layouts |
| Database | SQLite3 (WAL Mode) |
| Markdown | markdown-it |
| Editor | EasyMDE (Localized) |
| Upload | multer |
| Session | express-session + session-file-store |
| Security | helmet + csrf-sync + express-rate-limit + DOMPurify |
| Static export | `scripts/export.js` + EJS |

## Directory Structure

```text
myblog-core/
|-- app.js                 # App entry: Routes + Middleware
|-- scripts/
|   |-- export.js          # SSG static export (public assets only)
|-- plugins/
|   |-- plugins.json       # Enabled plugin manifest (callout / bilibili / youtube)
|-- lib/
|   |-- users.js           # Accounts, Auth, Logs, Error pages
|   |-- plugins/           # registry.js (manifest validation) + shortcodes.js (markdown-it rules)
|   |-- view-safe.js       # safeThemeColor / safeCssUrl
|   |-- i18n/              # zh / en / classical / mars dictionaries
|-- public/                # Static resources
|   |-- css/{style.css,admin.css,site-v5.css,admin-v5.css,hm-ui.css,all.min.css,easymde.min.css}
|   |-- HarmonyOS_Sans_Regular.ttf   # Bundled UI font (see license section below)
|   |-- js/{main.js,theme.js,popover-position.js,page-theme.js,plugins-runtime.js,posts.js,static-search.js,toast.js,
|   |        admin-sidebar.js,admin-ui.js,admin-settings.js,
|   |        admin-logs.js,admin-editor.js,login.js,easymde.min.js}
|   |-- plugins/{callout,bilibili,youtube}/client/{index.js,style.css}
|   |-- uploads/           # Runtime uploads
|-- views/                 # EJS templates
|   |-- layouts/           # Frontend layouts
|   |-- partials/          # theme-init / theme-switch / brand-color /
|   |                      # admin-sidebar / admin-shell-start / admin-shell-end
|   |-- posts/             # Post list / detail
|   |-- admin/             # login / dashboard / posts / settings / site / profile / logs
|-- db/                    # SQLite DB (auto-created at runtime)
|-- sessions/              # Session files (auto-created at runtime)
|-- LICENSE_Fonts          # HarmonyOS Sans Fonts License Agreement
|-- .env.example           # Env variable example
|-- package.json
```

## Requirements

- Node.js v24 LTS
- npm 10+
- Build tools (required for `sqlite3` native module): `build-essential`, `python3`
- `python3-setuptools` (required on Python 3.12+): `distutils` was removed in Python 3.12, so this package is needed to build the `sqlite3` native module

## Installation & Run

> **⚠️ Crucial Note**: `.env.example` defaults to `NODE_ENV=production`, which sets a `Secure` flag on the session cookie. For local `http://` debugging without an SSL certificate, you **MUST** change it to `NODE_ENV=development` in your `.env` file, otherwise a successful login will bounce you straight back to the login page.

**Option 1: From Source (For developers)**
If you cloned this repository via Git, strictly use `npm ci` to respect the lockfile:
```bash
git clone https://gitcode.com/wng409/myblog-core.git
cd myblog-core
cp .env.example .env  # Edit NODE_ENV (dev/prod) and SESSION_SECRET
npm ci --omit=dev
npm start
```

**Option 2: From Release Tarball (For quick deployment)**
If you downloaded the `myblog-1.2.1.tgz` from the Release page, use `npm install` to unpack and install dependencies:
```bash
tar -xzf myblog-1.2.1.tgz
cd package
cp .env.example .env  # Edit NODE_ENV (dev/prod) and SESSION_SECRET
npm install
npm start
```

Visit frontend at `http://127.0.0.1:3000`, admin at `http://127.0.0.1:3000/admin`.

On first launch, `db/`, `sessions/`, `public/uploads/`, and `public/_tmp/` directories are auto-created, and a default admin is initialized:
- If `ADMIN_PASSWORD` is configured in `.env`, use that password;
- Otherwise, a random initial password is generated: on an interactive TTY it is printed to the startup log; in non-interactive environments (Docker / systemd) it is written to `db/.initial-admin-password` (mode 600), so the secret stays out of the logs.

## Configuration

| Variable | Description |
| --- | --- |
| `PORT` | Listening port (default 3000) |
| `HOST` | Listening address (default `0.0.0.0`, set to `127.0.0.1` for local only) |
| `NODE_ENV` | `development` / `production` (affects Cookie Secure flag) |
| `SITE_NAME` | Site name (default `MyBlog`) |
| `SESSION_SECRET` | Session secret, required |
| `ADMIN_USERNAME` | Initial admin username (only effective on first launch) |
| `ADMIN_PASSWORD` | Initial admin password (only effective on first launch) |
| `TRUST_PROXY` | Reverse proxy hop count (disabled by default; set to `1` for Nginx / Cloudflare Tunnel) |

> When `NODE_ENV=production`, cookies are only sent over HTTPS. Use `development` for local HTTP debugging.

## Deployment

### Option A — Docker (recommended)

The repository ships a multi-stage `Dockerfile` and a `docker-compose.yml`.

```bash
cp .env.example .env          # fill in SESSION_SECRET: openssl rand -base64 32
docker compose up -d --build
```

Then open <http://localhost:3000>. Database, sessions and uploads are stored in three named volumes (`myblog-db`, `myblog-sessions`, `myblog-uploads`), so rebuilding the image keeps all posts and media.

Without Compose:

```bash
docker build -t myblog-core:1.2.1 .
docker run -d --name myblog -p 3000:3000 \
  --env-file .env \
  -v myblog-db:/app/db \
  -v myblog-sessions:/app/sessions \
  -v myblog-uploads:/app/public/uploads \
  myblog-core:1.2.1
```

Notes:

- The container binds `0.0.0.0`; never override `HOST` with `127.0.0.1`, or the port mapping will not reach the app.
- The image runs as the unprivileged `node` user (uid 1000). If you bind-mount host directories instead of named volumes, `chown 1000:1000` them first.
- The initial admin password is written to `db/.initial-admin-password` (mode 600) inside the container. In non-TTY environments it is not printed to container logs; view it with:
  `docker compose exec myblog cat db/.initial-admin-password`

### Option B — systemd + Nginx (manual)

A minimal production setup: **systemd** for process supervision + **Nginx** as a TLS-terminating reverse proxy. Adjust paths and domain to your own.

**1. Place the code and install dependencies**

```bash
sudo mkdir -p /var/www/myblog-core && sudo chown "$USER":"$USER" /var/www/myblog-core
cd /var/www/myblog-core
# copy the repository here (git clone / rsync / scp)
npm ci --omit=dev
```

**2. Configure `.env`**

```bash
cp .env.example .env
```

```ini
HOST=127.0.0.1            # listen on loopback only; Nginx faces the public
PORT=3000
NODE_ENV=production       # makes cookies Secure -> requires HTTPS
SITE_NAME=My Blog
SESSION_SECRET=<openssl rand -base64 32>
ADMIN_USERNAME=admin      # only used on first launch
ADMIN_PASSWORD=<a strong password>
```

> `NODE_ENV=production` marks cookies `Secure`, so the site must be served over HTTPS. For a plain-HTTP trial run use `development`.

**3. Create writable directories**

The app creates and writes `db/` (including WAL files), `sessions/`, and `public/uploads/` at runtime.

```bash
mkdir -p db sessions public/uploads
chmod -R u+rwX db sessions public/uploads
```

**4. systemd unit**

`/etc/systemd/system/myblog-core.service`:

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

> `User=www-data` must be able to write `db/`, `sessions/`, and `public/uploads/` (e.g. `sudo chown -R www-data:www-data` on those three directories).

**5. Nginx reverse proxy**

```nginx
server {
    listen 80;
    server_name blog.example.com;

    client_max_body_size 8m;   # image uploads (multer itself caps at 5 MB)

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

When you are ready for HTTPS, add `listen 443 ssl;` plus the certificate paths (e.g. `sudo certbot --nginx`) — required if `NODE_ENV=production`.

**6. Verify**

```bash
curl -s -o /dev/null -w "%{http_code}\n" http://127.0.0.1:3000/admin/login   # expect 200
sudo journalctl -u myblog-core -n 30 --no-pager
```

**Common pitfalls**

- **Login works locally but not behind Nginx** — cookies are `Secure` while the site is served over plain HTTP. Use HTTPS, or switch to `NODE_ENV=development` for a quick trial.
- **Nginx returns 502** — the service is down, or `HOST`/`PORT` in `.env` do not match `proxy_pass`.
- **Uploads fail with 500** — `public/uploads/` is not writable by the service user.
- **Client IPs in logs look wrong** — `X-Forwarded-For` is not passed through, or `TRUST_PROXY=1` is not set in `.env`. The app distrusts proxy headers by default; it only honors them after `TRUST_PROXY` is explicitly configured.

## Database Backup

In WAL mode, use the official SQLite backup command. Do not directly `cp` the main database file:

```bash
sqlite3 db/database.sqlite ".backup 'db/backup-$(date +%Y%m%d-%H%M%S).sqlite'"
```

## Bundled Third-Party Assets & Licenses

To avoid any runtime dependency on public CDNs — enabling true offline use and a stricter CSP — this repository **localizes (self-hosts)** every front-end asset that was originally loaded from a CDN. Their open-source licenses are declared below.

| Asset | Local Path | Version | Origin | License |
| --- | --- | --- | --- | --- |
| Font Awesome Free | `public/css/all.min.css`, `public/webfonts/*` | 6.4.0 | Originally loaded via the Cloudflare CDN (cdnjs) | Code: MIT; Icons: CC BY 4.0; Fonts: SIL OFL 1.1 |
| EasyMDE | `public/css/easymde.min.css`, `public/js/easymde.min.js` | 2.18.0 | Originally loaded via CDN | MIT |
| HarmonyOS Sans | `public/HarmonyOS_Sans_*.ttf` (six TTF weights) | Thin / Light / Regular / Medium / Bold / Black (unmodified outlines) | Huawei Device Co., Ltd. official release | HarmonyOS Sans Fonts License Agreement (free for commercial use) |

### HarmonyOS Sans Fonts License

The six bundled `public/HarmonyOS_Sans_*.ttf` files are the official HarmonyOS Sans font by **Huawei Device Co., Ltd.** (six weights: Thin / Light / Regular / Medium / Bold / Black), used here as the primary UI typeface and registered entirely in TTF format.

- **Free for commercial use**: the HarmonyOS Sans Fonts License Agreement grants a royalty-free, worldwide, non-exclusive license to use, copy, merge, embed, bundle, redistribute and/or sell unmodified copies of the fonts together with software.
- **This project therefore ships the font unmodified, together with its license** — the full text is kept in [`LICENSE_Fonts`](./LICENSE_Fonts) at the repository root, as required by clause 4 of the agreement.
- **Restrictions**: the font files may not be modified, and may not be redistributed or sold on a stand-alone basis. Content created *with* the font (pages, logos, screenshots, etc.) is not affected by this restriction.
- **Attribution**: this section serves as the prominent notice required by clause 1 that HarmonyOS Sans Fonts are used in this software.
- **Source**: released by Huawei as part of the OpenHarmony `global_system_resources` project.

Removing `public/HarmonyOS_Sans_*.ttf`, the six `@font-face` blocks at the top of `public/css/site-v5.css`, and the font preload in `views/layouts/layout.ejs` will make the site fall back to the system font stack in `--font-sans` without any functional impact.

### MIT License

Applies to the MIT-licensed code of the assets listed above; copyright remains with the original authors:

- EasyMDE — Copyright (c) Jeroen Akkerman
- Font Awesome Free (code) — Copyright (c) Fonticons, Inc.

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

> Font Awesome note: the code is MIT-licensed, while icons are licensed under CC BY 4.0 and fonts under SIL OFL 1.1. See https://fontawesome.com/license/free for details.

## Coding Standards (CSP & Frontend)

The server enables a strict Content Security Policy via `helmet` (see `app.js`), notably `scriptSrcAttr: 'none'` and `img-src 'self' data: https:`. All frontend code MUST comply:

- **No inline event handlers** (`onclick` / `onchange` / `oninput` / ...). With `scriptSrcAttr: 'none'` the browser blocks them and the interaction silently fails (the element simply does not react). Bind every event from external JS files via `addEventListener`, and pass data through `data-*` attributes.
  - Example: use `<button data-file-target="siteLogoFile">` plus `document.querySelectorAll('[data-file-target]')` in `public/js/*.js`, instead of `onclick="document.getElementById('siteLogoFile').click()"`.
- **Local image preview must use `data:` URLs.** `img-src` does not allow `blob:`, so `URL.createObjectURL(...)` is blocked. Read the file with `FileReader` and assign the result of `readAsDataURL()` to `img.src`.
- **No inline `<script>` blocks.** Keep all JavaScript in `public/js/`.
- Inline `style` attributes are allowed (`style-src-attr` is not restricted), but prefer classes defined in `public/css/`.

Quick self-check before submitting (no output means you are clean):

```bash
grep -rnE '\son[a-z]+="' views/
```

## Contributing: Localization (i18n)

The site ships with a zero-dependency i18n layer, and new languages or translation fixes are always welcome.

**How it works**

- Each language is a CommonJS module at `lib/i18n/<code>.js` exporting a flat `{ 'key': 'text' }` map.
- The loader `lib/i18n.js` scans that directory at startup and treats every `.js` file as an available language — no manual registration is needed.
- The default language is `zh`; any missing key falls back to `zh`.
- The language selector in **Admin → Home Settings** is rendered from the detected language list, and its display names come from `LANG_LABELS` in `lib/i18n.js`.

**Add a new language**

1. Copy `lib/i18n/en.js` (or `zh.js`) to `lib/i18n/<code>.js`, e.g. `fr.js`.
2. Translate the values, but **never add, rename, or remove keys** — keep the exact same key set as `zh.js` / `en.js`.
3. (Optional) Add a display name in `LANG_LABELS` inside `lib/i18n.js`, e.g. `fr: 'Français'`. Without it, the selector shows the raw language code.
4. Restart with `npm start`; the new language then appears in **Admin → Home Settings → Language**.

**Conventions**

- Keys use the `namespace.name` form (e.g. `nav.home`, `posts.search`, `admin.logs.title`).
- Keep values as plain text: do not introduce HTML, and do not change the concatenation/interpolation conventions used by existing entries.
- Runtime log messages and error pages use the same key set.

**Verify before submitting**

```bash
node -e "const a=Object.keys(require('./lib/i18n/zh.js')),b=Object.keys(require('./lib/i18n/fr.js'));console.log('missing:',a.filter(k=>!b.includes(k)));console.log('extra:',b.filter(k=>!a.includes(k)))"
```

**Contribution flow**: fork → create a branch → add or update the language file → open a PR against `main`, stating the language and how complete the translation is.

## Changelog

### v1.2.2 — 2026-12-31

**UI / UX sync from the full version (2026-12-26)**

- Synced general-purpose UI/UX and bug fixes only; private/personalized full-version features remain excluded (private posts & intranet space, comments, moments, multi-user roles, status monitor, share poster / license / author display name / default signature, custom pages, backup / Cloudflare config, personal data).
- Design tokens & cards: added 28/20/12 radius tokens and unified cards (28px desktop / 20px mobile, soft shadow, no border); elliptical corner radii for homepage feed cards, posts main card & sidebar, search box and tag chips; homepage article feed is now a single white card with full-bleed hover rows and inset dividers.
- Posts page: PC (≥901px) uses a single white card list with row dividers, right-side 220px cover thumbnails and 3-line excerpts; mobile (≤900px) restores fixed 350px cards (200px cover, excerpt hidden when a cover exists, 8-line excerpt otherwise, pill tags).
- Article detail: removed card / code / image / table / back-button outlines; mobile (≤768px) reading flow is flat white with 24px side padding, compact metadata, 3px theme blockquote bar, horizontally scrollable code blocks and tables; a duplicated first heading matching the title is stripped at render time.
- Buttons: aligned to the hmui demo (40px base / 32px small, 14px / 700, 20px radius, Demo shadow and easing); secondary buttons use 5% grey fill, theme-outline buttons for trash / back / orphan cleanup; alert buttons are equal-width 44px pills (cancel: 5% grey + HarmonyOS blue text; primary: fixed HarmonyOS blue); confirm dialogs default to symmetric Cancel / Confirm labels with automatic character-count pairing.
- Admin: logs advanced-filter modal uses 24px corners on PC and a bottom sheet on mobile, with vertically stacked form fields; article list cards use 20px radius, 16px 18px padding and hover elevation; mobile editor keeps the textarea input pipeline with an Enter / IME guard (no swallowed newlines, no accidental submit) and 16px CodeMirror text.
- Lists & excerpts: `toExcerpt` strips shortcode tags but keeps readable inner text (callout content etc.) and cleans truncated Markdown fragments; list SQL reads 2000 chars; homepage always renders an excerpt (i18n fallback) and static search cards match the server-rendered list (cover / excerpt / `has-cover`).
- Positioning & plugins: mobile popovers ignore touch points and choose left/right of the anchor with viewport clamping and ResizeObserver recalculation; video plugin containers follow the article share widget shape (28px/20px radius, no outline, 16:9), with fallback buttons using the site theme colour (`--primary`); the callout plugin is intentionally not HarmonyOS-styled and uses square right-angle borders (0 radius + 1px solid border + 4px left accent bar).
- i18n: added `home.excerptFallback`; all four languages aligned at 396 keys.

**Plugin system + UI / security sync (2026-12-20)**

- Added a manifest-driven shortcode plugin framework (`plugins/plugins.json`, `lib/plugins/registry.js`, `lib/plugins/shortcodes.js`) and bundled content plugins `callout`, `bilibili` and `youtube`; same-origin runtime `public/js/plugins-runtime.js` mounts slots on the client, and the editor toolbar gets an insert-plugin picker.
- Static export renders plugin slots, injects plugin CSS/scripts/config only on matching pages, and keeps `plugins/plugins.json` out of `dist/`; `toExcerpt` strips shortcode blocks.
- Intentionally excluded closed-source/private capabilities: no anonymous likes Worker, no vote/rating (require multi-user accounts), no comments/moments/status monitor/backup/Cloudflare config or personal data.
- Error page switched to the hmui-style frosted card (24px card, 23px capsule buttons, 14px message block) with light/dark theme support via `public/js/page-theme.js`.
- Article detail back button now uses the admin capsule style and turns theme colour on hover; theme colour output is sanitized by `lib/view-safe.js`.
- Theme dropdown now uses viewport-aware `public/js/popover-position.js` (portal to body, flip on overflow/obstacles, touch-point anchoring, rAF throttling); `lib/render.js` reuses a module-level Intl formatter.
- i18n: added `plugins.*` keys; all four languages aligned at 395 keys.

**UI foundation (synced from the main site, business logic removed)**

- `public/js/hm-ui.js` moved to a native `<dialog>` implementation, with toast bridging, safe external-link checks and a fallback when `<dialog>` is unsupported; dialogs now use the icon-free frosted-glass visual in `public/css/hm-ui.css`.
- Pagination is now capsule-shaped across the site with light/dark palettes and narrow-screen wrapping; dark mode explicitly covers the real DOM (`ul > li > a/span`).
- Admin buttons follow a unified 36px capsule spec. Form controls use a 12px radius, borderless `var(--surface-alt)` surface and a 3px brand-colour focus glow.
- Synced the generic editor skeleton: `.ed-page` / `.ed-header` / `.ed-card`, the capsule `.ed-back` button, the sticky frosted `.ed-actions` bar and `.ed-btn-primary` / `.ed-btn-cancel`.
- Added capsule filter tabs (`.comment-tabs` / `.filter-tab.active`) and `.dark` adaptations for inputs, textareas and selects (translucent background, border and focus highlight).
- No private main-site features were included (multi-user, status monitor, moments, custom pages, backup scripts or personal data).

**Fonts**

- Registered all six HarmonyOS Sans weights (100 / 300 / 400 / 500 / 700 / 900): added the five missing TTF files (Thin / Light / Medium / Bold / Black) so all six `@font-face` blocks use TTF; unified the `--font-sans` stack and preloaded Regular.

**Site settings fix**

- Social links are now written to the hidden field in real time, fixing links being cleared on submit. The server keeps the previous value when the hidden field is empty or submitted links are all rejected by the safety rules; intentionally removing all links still clears them.
- Social URLs now accept `http://` and scheme-less input (normalised to `https://`); unsafe-character filtering is unchanged.
- Adjusted the social row widths: the type selector is fixed at 120px and the URL input takes the remaining space; both still stack on mobile.

**i18n completeness (hard-coded strings removed across the site)**

- `public/js/hm-ui.js` now ships a built-in zh / en dictionary (switched by `body[data-lang]`, falling back to Chinese for missing entries); dialogs, confirms, external-link warnings and the tone-detection regexes all support both languages. The core copy of `hm-ui.js` diverges from the main site from this point (the main site stays Chinese-only).
- All admin interaction scripts (post editor, site settings, home settings, activity logs, login page, static-site search) now receive their strings via language-aware `data-*` attributes injected by the templates, keeping only English fallbacks — English sites no longer show Chinese popups or placeholders.
- The editor page body injects `data-msg-*` so title/body validation and image-upload errors go through i18n; the home carousel buttons use interpolated `home.carousel.slideN` aria-labels; social platform names now render per site language (知乎 / Zhihu, 微信 / WeChat).
- Upload type/content validation errors are localised and matched via an `err.code` marker instead of Chinese message matching; the error-page missing-key fallback is fixed to the `t(lang, key, fallback)` form (the previous `||` pattern never triggered because `t()` returns the key itself on a miss).
- Added 14 keys and removed 48 unreferenced ones; all four languages (zh / en / classical / mars) were aligned at 388 keys (now 395), so switching languages no longer falls back to Chinese.

**Security sync (aligned with the main myblog site, 2026-12-31)**

- Request-body hardening: `express.json` / `express.urlencoded` now set `inflate: false` (fixes the body-parser compressed-body trailing-byte crash, CVE-2026-111181). Dependencies updated: `body-parser` 1.20.9, `proxy-addr` 2.0.8, `dompurify` 3.5.3, `multer` 2.5.0, `markdown-it` 14.5.0 (`linkify-it` 5.0.5).
- Login CSRF protection: `GET/POST /admin/login` now mount CSRF validation and the login form carries a hidden `_csrf` field (the previous "login page is exempt" trade-off is removed).
- `safeCssUrl` in `lib/view-safe.js` rejects protocol-relative URLs (`//host`, `/\host`), matching the write-side `sanitizeUrl`.
- Password hashing upgrade: new hashes use hardened scrypt parameters (`N=65536, r=8, p=1, maxmem=128MB`, `v2:` prefix); legacy hashes still verify and are upgraded to v2 automatically on successful login (without touching `pwd_tag`, so other sessions stay valid). The password policy itself is unchanged (≥10 characters with two character classes).
- Image deletion optimisation: post deletion / emptying the trash now takes a single reference snapshot and unlinks asynchronously (no more per-image full-table scans, no event-loop blocking).

### v1.2.1 — 2026-12-05

**Security**

- Upload cleanup: article create/update and site logo/avatar uploads now delete the landed file when validation or DB persistence fails, preventing orphan files from accumulating.

### v1.2.0 — 2026-11-21

**Security**

- Migrated CSRF from the archived `csurf` to `csrf-sync` (Synchronizer Token Pattern). Tokens live in the session; normal forms only accept body/header tokens, and `?_csrf=` is accepted **only for multipart** uploads (CSRF must run before multer).
- Removed the `role` column — the project is single-user, so every logged-in user is an administrator (old databases migrate automatically on startup).
- Password policy: at least 10 characters with two character classes; changing the password invalidates other sessions while keeping the current one logged in.
- Upload hardening: magic-byte verification on every image path (including site settings) and `crypto.randomBytes` filenames.
- `sanitizeUrl` rejects quotes, brackets, backticks and whitespace; social links enforce a type whitelist.

**Data integrity**

- Non-string body fields (arrays/objects) are dropped instead of being silently written as `[object Object]`.
- Title/content are required on create; edits are **partial updates** (unsubmitted fields keep their values, an empty slug never rewrites the permalink).
- Delete/restore/purge/empty check `this.changes` and no longer report success for missing rows.
- Banner titles may contain `<`/`>` (stored as-is, escaped on output); `bannerItems` JSON is no longer sanitized as HTML.
- Email social links accept a bare address and are stored as `mailto:`.

**Static site & UX**

- `<body data-static>` is emitted again, restoring static-site search, tag filtering, sorting and pagination; `main.js` no longer hijacks Enter on static pages.
- Flash messages are filtered (length/tags/URLs); `toast.js` no longer duplicates `hm-ui` dialogs.
- Carousel dots are real buttons; `<html lang>` follows the site language; `SITE_TZ` is configurable.

**Performance & maintenance**

- Tag pool cache (60 s), admin list pagination (20/page), async orphan cleanup with `?dryRun=1`.
- `npm run check` validates every JS/EJS file; `lib/render.js` holds the single `fmtTime` implementation.

**Release assets**

- `myblog-core-1.2.0.tar.gz` / `.zip` — full source (includes Docker config, excludes `.env`, database and `node_modules`)
- `myblog-core-1.2.0-docker.zip` — Docker-only bundle (`Dockerfile` / `docker-compose.yml` / `.dockerignore` / `.env.example`)
- No prebuilt container image is published (the release environment has no Docker runtime); build it with `docker compose up -d --build`


### v1.1.2 — 2026-11-15

**Fixes**

- `public/_tmp` is now created automatically on startup. Previously only `db/`, `sessions/` and `public/uploads/` were created, while `Dockerfile` and this README both declared **four** directories — so the on-disk layout differed between Node and container deployment. Found by the deployment smoke test.
- No behavioural change to uploads: `multer` still writes to `public/uploads/<date>/`. `public/_tmp` is a reserved path that is explicitly blocked at `/_tmp/` (404).

**Docs**

- `.env.example` now explains that `NODE_ENV=production` marks the session cookie `Secure`, so it is only sent over HTTPS. Debugging over plain HTTP needs `NODE_ENV=development`, otherwise a successful login (`302 → /admin`) bounces straight back to the login page.

### v1.1.1 — 2026-11-15

- **Docker deployment**: multi-stage `Dockerfile` (sqlite3 compiled in the deps stage, unprivileged `node` user, built-in `HEALTHCHECK`), `docker-compose.yml` with three named volumes, `.dockerignore`, and the previously missing `.env.example`.
- Bilingual README gained a Docker quick start and kept the systemd + Nginx path.

### v1.1.0 — 2026-11-15

- First stable release: bundled HarmonyOS Sans (with `LICENSE_Fonts`), light SaaS footer palette, no placeholder image for cover-less cards, HarmonyOS device icon on the log page, and 150-character excerpts on the post list.

## License

- **This Repository (myblog-core)**: Licensed under the **[MIT + No Capture License (MITNC-1.1)](./LICENSE)** (`SPDX-License-Identifier: LicenseRef-MITNC-1.1`), based on the official frozen [`v1.1`](https://github.com/the-shop/mitnc/tree/v1.1) text.
  - **Free for everyone else, including commercial use**: Non-Excluded individuals, teams and companies receive MIT-style permissions to use, copy, modify, merge, publish, distribute, sublicense, and sell the Work.
  - **Who is excluded ("Excluded Parties")**: Entities (and their Controlled Groups) that train on publicly available third-party works and then either **block or degrade lawful public research while keeping internal models unrestricted** (asymmetric research restriction), or **gate frontier models behind invite-only / VIP partner tiers** without equivalent public access on fair published terms (asymmetric VIP gating) — plus staff, contractors, agents, crawlers, and pipelines acting for them. Safe harbors (open weights, narrow safety guardrails, sanctions/binding law, 90-day non-commercial pre-release windows, etc.) and the **30-day public cure / status-flip** mechanism are defined in [`LICENSE`](./LICENSE).
  - **Independent AI-assisted development is allowed**: Non-Excluded users may send the Work to any third-party AI service for their own session-scoped inference (Section 2(d)); the AI service gets no right to retain it beyond that scope or use it for training, evaluation, or distillation.
  - **Source-available, not OSI Open Source**: Excluding specific conduct/parties is incompatible with OSD §5, so this is a **source-available** license; git forges display it as `Other` / custom.
  - **Notice flow-down & TDM reservation**: Copies and Covered Artifacts must retain the copyright notice, this entire license and the SPDX identifier (Section 1); all text-and-data-mining rights are expressly reserved (including EU DSM Directive 2019/790 Art. 4(3) and equivalent laws worldwide).
  - **Historical versions**: Versions of this repository published under the MIT License before the MITNC-1.1 switch remain under MIT for copies already obtained; from this change onward, new code is licensed under MITNC-1.1.
- **Bundled Third-Party Assets**: See [Bundled Third-Party Assets & Licenses](#bundled-third-party-assets--licenses). Third-party components and fonts remain under their original licenses (e.g. HarmonyOS Sans remains free for commercial use under its own font license); the MITNC-1.1 exclusion applies only to this repository's own code.
- **Upstream Complete Project**: Personal private project (Proprietary), permanently closed-source. This repository does not contain its complete source code, deployment scripts, or private configurations. Unauthorized copying, modification, distribution, or commercial use is strictly prohibited without explicit written permission from the author.