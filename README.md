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

代码检查：

```bash
npm run lint
npm run lint:check
```

## 接口配置

默认 API 地址为 `VITE_API_NCM_BASE=https://netease-music-ae.loaf.dpdns.org`。可在 `.env` 中替换为自建的 [NeteaseCloudMusicApiEnhanced](https://github.com/neteasecloudmusicapienhanced/api-enhanced) 服务。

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
