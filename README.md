# 万域争锋 · 全球战略指挥

> 一款运行在 Windows 桌面 / 浏览器中的全球战略战争沙盘游戏 —— HTML5 + 原生 JavaScript + Electron 桌面外壳 + 本机 Node.js 核心服务。

玩家可从 203 个国家/地区中选择其一，在随机生成的世界或区域地图上发展城市、建设产业链、生产军队与装备、研发新式武器，并运用外交、情报、导弹、太空与联合国等手段与最多 100 个对手展开博弈。游戏同时配备完整的账号、大厅、商城、时长、支付、管理员后台与社区好友系统。

当前版本：**V1.0**

---

## 功能亮点

- **宏大战略沙盘**：203 个国家/地区、10 种对战模式、10 张战场地图，山川河流地形随机生成，领土每局随机分配。
- **深度军事体系**：174 种单位编制、480 种武器装备、171 位历史名将、36 种建筑设施，覆盖陆军 / 空军 / 海军 / 导弹 / 太空。
- **完整经济产业链**：石油、金币、钻石三种资源；主战坦克、飞机等装备需要钢铁冶炼、动力总成、航空轮毂等 11 类工业工厂配套；另有 9 类民用产业共 18 种商品。
- **多元玩法系统**：科研中心与自定义科研、外交与情报、联合国、天气预报、卫星与太空、工事驻军、战报与存档。
- **大厅与账号系统**：注册登录（三重校验 / 单设备在线 / 自动登出 / 锁号保护）、每日签到与任务、商城与时长卡、扫码支付流程、管理员后台与资金库、社区好友与兑换码。
- **服务端权威安全设计**：时长扣秒、商品目录、到账校验、管理员身份校验全部由本机核心服务 `vault-relay.js` 负责；核心数据 AES-256-GCM 加密存储，后台每 5 秒完整性巡检，检测到篡改自动锁定。
- **桌面应用与自动发布**：Electron 打包为单个便携 `.exe` 与商店 MSIX，GitHub Actions 自动构建、Authenticode 签名、生成校验和与构建来源证明并发布 Release。

> 说明：短信验证码、扫码支付等为本地模拟流程（验证码在页面显示，不涉及真实短信与资金），便于离线体验完整产品流程。

---

## 数据规模

| 数据 | 数量 |
|---|---:|
| 国家 / 地区 | 203 |
| 对战模式 | 10 |
| 战场地图 | 10 |
| 单位编制 | 174 |
| 武器装备 | 480 |
| 历史名将 | 171 |
| 建筑与设施 | 36（含 11 类工业工厂） |
| 民用产业 | 9 类 × 2 种商品 |
| 科研项目 | 13 项 + 自定义科研 |

对战模式：现代战争、闪电战、海空一体、导弹对决、经济争霸、情报暗战、全面战争、生存防守、联盟争锋、自定义沙盘。

地图：世界全图、欧亚大陆、亚太战区、欧洲战场、中东战场、非洲大陆、南北美洲、北极圈、大洋洲、群岛海域。

---

## 技术栈

| 层次 | 技术 |
|---|---|
| 界面 | HTML5、CSS3、原生 JavaScript（ES6+）、Canvas 2D |
| 桌面外壳 | Electron + electron-builder（便携 exe / MSIX） |
| 本机核心服务 | Node.js 内置模块（`http`、`fs`、`crypto`、`path`、`os`） |
| 数据存储 | 浏览器 `localStorage` + `%LOCALAPPDATA%\WYZF\core.dat`（AES-256-GCM 加密） |
| 构建与发布 | GitHub Actions（Windows Runner）、SHA256SUMS、Authenticode 签名、GitHub 构建来源证明（attestation） |

---

## 系统架构

```
┌─────────────────────────────────────────────────────┐
│  桌面应用窗口（Electron / 浏览器 --app 模式）         │
│  index.html + styles.css                            │
│  ├─ data.js         静态游戏数据                     │
│  ├─ account.js      账号/钱包/商城/时长/社区 数据层   │
│  ├─ lobby.js        大厅/商城/支付/任务/后台 界面     │
│  ├─ game.js         战场渲染、单位、建筑、科研、战斗  │
│  ├─ core-bridge.js  本机核心服务桥接                 │
│  └─ qrcode.js       二维码生成                       │
└────────────────────┬────────────────────────────────┘
                     │ HTTP (127.0.0.1:8095)
                     ▼
┌─────────────────────────────────────────────────────┐
│  vault-relay.js（本机核心服务 / Node.js）             │
│  ├─ 核心数据加密存储（%LOCALAPPDATA%\WYZF\core.dat）  │
│  ├─ 时长计时与扣秒（服务端权威）                      │
│  ├─ 商品目录 / 订单 / 到账校验 / 发货内容             │
│  ├─ 管理员实名档案 / 暗号哈希校验                    │
│  ├─ 资金流水与提现记录                               │
│  ├─ 手机扫码识别中继（/api/vault/*）                 │
│  └─ 完整性巡检（每 5 秒）与篡改自动锁定               │
└─────────────────────────────────────────────────────┘
```

---

## 快速开始

### 方式一：直接下载安装包（推荐）

前往 [Releases](https://github.com/NovaMindLab/TheWorWordOf2/releases) 下载最新版本：

| 文件 | 说明 |
|---|---|
| `WanYuZhengFeng-<版本>-portable.exe` | Windows 10/11 x64 便携版，双击即可运行，无需安装 Node.js |
| `WanYuZhengFeng-<版本>-store.appx` | 商店版 MSIX 包（供 Microsoft Store 提交使用） |
| `SHA256SUMS.txt` | 发布包 SHA256 校验和 |

便携版 exe 已做 Authenticode 签名（签名者 `CN=NovaMindLab`，自签名证书），可在文件属性 → 数字签名中查看。

### 方式二：从源码运行

环境要求：Node.js 22 及以上、Microsoft Edge 或 Google Chrome。

```powershell
npm install
npm start
```

或双击 `启动万域争锋.bat`：后台启动 `vault-relay.js` 核心服务（端口 8095），并以应用窗口模式打开 `index.html`。

首次启动后进入登录界面，可注册普通账号，或使用管理员账号登录体验完整后台功能。

---

## 目录结构

```
TheWorWordOf2/
├─ index.html                 主页面（登录、大厅、战场、聊天等）
├─ styles.css                 全部界面样式
├─ data.js                    静态游戏数据（国家/模式/地图/单位/武器/将领）
├─ game.js                    战场核心逻辑（渲染、单位、建筑、科研、战斗、AI 等）
├─ account.js                 账号、钱包、管理员、商城、时长、社区数据层
├─ lobby.js                   大厅、商城、支付、任务、社区、管理后台界面
├─ core-bridge.js             客户端到本机核心服务的桥接
├─ vault-relay.js             本机核心服务（8095 端口）
├─ vault-scan.html            手机扫码识别页
├─ qrcode.js                  二维码生成库
├─ editor.html / editor-server.js / 启动编辑器.vbs   数据与地图编辑器
├─ 启动万域争锋.bat / 卸载万域争锋.bat
├─ electron/main.js           Electron 桌面外壳入口
├─ build/appx/                Microsoft Store 图标资源
├─ package.json               构建、依赖与 electron-builder 配置
├─ 发布.ps1                   本地一键发布脚本
├─ .github/workflows/release.yml   GitHub Actions 自动构建与发布流程
├─ wiki/                      项目 Wiki 文档
├─ 万域争锋-*.pdf             软件著作权登记材料
└─ 需求单-大厅系统.md
```

---

## 构建与发布

### GitHub Actions（自动）

工作流 [.github/workflows/release.yml](.github/workflows/release.yml) 在推送 `v*` 标签或手动触发时执行：

1. `npm ci` 安装依赖并校验脚本语法；
2. 构建便携版 exe，使用仓库 Secrets 中的证书（`WYZF_SIGN_PFX` / `WYZF_SIGN_PFX_PASSWORD`）进行 Authenticode 签名并校验签名；
3. 构建商店版 MSIX（不自行签名，由 Microsoft Store 在审核通过后签名）；
4. 生成 `SHA256SUMS.txt` 与 GitHub 构建来源证明（attestation）；
5. 上传构建产物；标签触发时自动创建 GitHub Release。

### 本地一键发布

```powershell
.\发布.ps1                       # 自动递增补丁版本并发布（如 1.0.0 -> 1.0.1）
.\发布.ps1 -Version 1.0.1        # 指定版本发布
.\发布.ps1 -Version 1.0.1 -Download   # 构建完成后下载产物到 release\v1.0.1\
.\发布.ps1 -NoWait               # 只推送标签，不等待构建结果
```

脚本会自动提交 `package.json` 版本变更、创建标签、推送 `main` 与标签、等待 Actions 构建完成并输出 Release 链接。

### 上架 Microsoft Store

- 提交包使用自动生成的 `WanYuZhengFeng-<版本>-store.appx`，**无需自行签名**；
- 向 Partner Center 提交前，请在 Microsoft Partner Center 保留应用名称，并将其中的 `Identity Name` 与 `Publisher` 通过以下任一方式传入构建：
  - 手动触发 Actions（`workflow_dispatch`）时填写 `publisher` / `identity_name` 输入框；
  - 或在仓库 Settings → Variables 中设置 `MSIX_PUBLISHER` / `MSIX_IDENTITY_NAME`。
- 当前默认值 `CN=NovaMindLab` / `NovaMindLab.WanYuZhengFeng` 仅为占位值。

---

## 数据与安全

- 核心数据文件：`%LOCALAPPDATA%\WYZF\core.dat`（AES-256-GCM 加密，保存管理员档案、时长、订单、资金流水等）；
- 重置核心数据（会清空管理员档案、时长、订单等，请谨慎操作）：

```powershell
Stop-Process -Name node -Force -ErrorAction SilentlyContinue
Remove-Item (Join-Path $env:LOCALAPPDATA 'WYZF\core.dat') -Force
```

- 设计原则：关键规则不信任客户端（时长、价格、发货内容、到账校验、管理员身份以核心服务为准）；核心服务离线时安全功能直接拦截；核心文件被篡改时自动锁定；
- 详细安全设计与边界说明见 [wiki/05-安全与核心服务.md](wiki/05-安全与核心服务.md)。

---

## 项目文档

完整文档位于 [wiki/](wiki/) 目录：

| 文档 | 内容 |
|---|---|
| [01-项目概述与架构](wiki/01-项目概述与架构.md) | 项目定位、总体架构、分层设计、数据流 |
| [02-开发历程与需求迭代](wiki/02-开发历程与需求迭代.md) | 各阶段需求、实现过程、问题与修复 |
| [03-核心玩法系统](wiki/03-核心玩法系统.md) | 国家、地图、模式、单位、武器、建筑、产业链、科研、外交、情报、联合国等 |
| [04-大厅账号与付费系统](wiki/04-大厅账号与付费系统.md) | 注册登录、安全策略、管理员实名、商城、时长、扫码支付、资金库、社区好友 |
| [05-安全与核心服务](wiki/05-安全与核心服务.md) | 本机核心服务、加密存储、完整性巡检、防绕过、自动锁定 |
| [06-文件结构与模块说明](wiki/06-文件结构与模块说明.md) | 目录树、文件职责、全局对象、本地存储键 |
| [07-测试与验收记录](wiki/07-测试与验收记录.md) | 回归测试、专项测试、防绕过探测 |
| [08-软著材料与版本信息](wiki/08-软著材料与版本信息.md) | 软件著作权登记材料与版本信息 |
| [09-运行运维与迁移指南](wiki/09-运行运维与迁移指南.md) | 启动、核心服务、端口、备份、更新流程 |
| [10-变更记录](wiki/10-变更记录.md) | 按阶段汇总的主要变更 |

---

## 版本与著作权

- 软件全称：万域争锋全球战略指挥游戏软件
- 版本号：V1.0
- 著作权人：侯子桓
- 软件著作权登记材料见根目录 `万域争锋-程序鉴别材料.pdf`、`万域争锋-文档鉴别材料（用户操作手册）.pdf`、`万域争锋-其他相关证明材料.pdf`。
