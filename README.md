<div align="center">

<a href="https://github.com/loaf-network/flozen">
  <img src="src-tauri/icons/128x128@2x.png" width="128" alt="Flozen logo">
</a>

<h1>Flozen</h1>

<p>
  <strong>一款轻量、简洁的桌面音乐播放器</strong><br>
  Tauri v2 · Vue 3 · TypeScript<br>
  支持 Windows / macOS / Linux，当前接入网易云音乐
</p>

[![Release](https://img.shields.io/github/v/release/loaf-network/flozen?label=release&labelColor=1E293B&color=3B82F6)](https://github.com/loaf-network/flozen/releases/latest)
[![Stars](https://img.shields.io/github/stars/loaf-network/flozen?style=flat&labelColor=111827&color=F59E0B)](https://github.com/loaf-network/flozen/stargazers)
[![License](https://img.shields.io/github/license/loaf-network/flozen?labelColor=334155&color=10B981)](https://github.com/loaf-network/flozen/blob/main/LICENSE)

</div>

---

## 功能

- 🔐 网易云扫码 / Cookie 登录
- 🎵 推荐歌单、新歌速递、排行榜
- 🔍 搜索联想、热搜、连续加载
- 🎧 播放队列、随机 / 循环、播放历史、逐行歌词
- 📚 歌单浏览、新建歌单、收藏歌曲
- 🎨 深 / 浅色主题、5 套强调色、自定义 CSS / JS
- ⌨️ 系统媒体控制、`Ctrl/Cmd + K` 快速搜索

## 技术栈

Tauri v2 · Vue 3 · TypeScript · Vite · Tailwind CSS 4 · Vue Router

## 快速开始

环境要求：Node.js `^20.19.0 || ^22.13.0 || >=24`、Rust stable，以及对应平台的 Tauri 依赖。

```bash
npm install
npm run tauri dev
```

构建：

```bash
npm run build
npm run tauri build
```

Tauri 的开发和构建命令会校验并准备固定版本的 Node.js，以及锁定的网易云 API 依赖。干净环境下首次准备需要联网；下载较慢或只运行 `cargo check` 时，可先在项目根目录运行 `npm run prepare:ncm-worker`。手动为另一平台准备时，使用 `npm run prepare:ncm-worker -- <Rust 目标三元组>`。生成的运行时和依赖不纳入 Git。

代码检查：

```bash
npm run lint
npm run lint:check
```

## 接口配置

桌面安装包内置 Node.js 与 [NeteaseCloudMusicApiEnhanced](https://github.com/neteasecloudmusicapienhanced/api-enhanced)，无需另装 Node.js。Flozen 首次调用接口时启动进程，通过标准输入和输出调用 API 模块，不开启本地 HTTP 服务；空闲 60 秒后回收进程。这省掉了远程代理的一跳，但仍需联网访问网易云。

`VITE_API_NCM_BASE` 供浏览器开发使用。桌面端只在本地进程不可用或管道中断时，使用它重试不带凭据的公开读取；扫码登录、带 Cookie 的请求和写操作不会自动转发到远程服务。可在 `.env` 中配置自建的兼容服务。

内置 Node.js 运行时要求 macOS 13.5 或更高版本，Linux 需 glibc 2.28 或更高版本（并满足 Tauri 的系统依赖）。

首页在已登录时读取当前网易云账号的每日推荐，访客使用公开推荐；搜索页的四个榜单在展开时加载。

## 跨平台构建与发布

[GitHub Actions](.github/workflows/release.yml) 在 PR 和主分支提交上运行 Windows x64、macOS Intel / Apple 芯片、Linux x64 的原生检查和打包，不发布。Windows 产物为 MSI 和 NSIS，macOS 为两个架构各一份 DMG，Linux 为 DEB 和 AppImage。

`npm run release` 只在本地更新版本和变更日志、创建提交与 `v<版本号>` 标签。只有将匹配项目版本且有对应变更日志的标签推送到 GitHub，才会进入发布流程。四个构建全部成功、六份安装包全部通过校验后才发布。已有同名 Release（含草稿）不会被覆盖。

## 说明

- 本项目仅供个人学习使用，禁止商用或用于非法用途；与网易云音乐官方无关联。
- 部分歌曲受版权、会员或地区限制，可能无法播放。
- 使用本项目产生的后果由使用者自行承担。

## 致谢

- [NeteaseCloudMusicApiEnhanced](https://github.com/neteasecloudmusicapienhanced/api-enhanced)
- [SPlayer](https://github.com/SPlayer-Dev/SPlayer)
- [Mineradio](https://github.com/XxHuberrr/Mineradio)

界面优先使用系统已安装字体（包括 [MiSans](https://hyperos.mi.com/font/)），程序不内置字体文件。开发过程大量使用 AI，协作规范见 [AGENTS.md](AGENTS.md)。

## 许可证

[GPL-3.0](LICENSE)，由 `Loaf Network` 维护。音乐版权归原始权利人所有。
