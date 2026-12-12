# Changelog

## [2.1.0](https://github.com/loaf-network/flozen/compare/v2.0.0...v2.1.0) (2026-12-12)

### Features

* **about:** 显示内置 NCM API 版本 ([3318803](https://github.com/loaf-network/flozen/commit/331880302a7a44a1a554f07162b3db4bccb6742f))
* **discover:** 重做首页并按账号推荐，榜单移入搜索 ([d9a894e](https://github.com/loaf-network/flozen/commit/d9a894e4357a221d3a8a6aa8c701be6ab497cdcf))
* **ncm:** 内置网易云管道工作进程并整合首页 ([358e355](https://github.com/loaf-network/flozen/commit/358e3559d30712e2bf002f9ae3da21a39ec2bc16))
* **plugins:** 将内置网易云插件切换为 worker 隔离 ([b076f21](https://github.com/loaf-network/flozen/commit/b076f21281df5559c770d2aff89b8bc2e01650df))
* **plugins:** 网易云改为预置可选插件 ([3447e3a](https://github.com/loaf-network/flozen/commit/3447e3a98873131e3bf83fc736bb7b30787deafd))
* **plugins:** 引入插件宿主并重构界面与发布流程 ([243dc63](https://github.com/loaf-network/flozen/commit/243dc63df789804c56491fc9dd522003f1757733))
* **plugins:** 支持在线安装和插件账号并迁移网易云插件 ([032859d](https://github.com/loaf-network/flozen/commit/032859d3aa37b2c33f71bc43293e2b0f9c432ed2))
* **search:** 并排展示四个榜单的前十五项 ([88222a1](https://github.com/loaf-network/flozen/commit/88222a104de179877875a0d282d8fab3e061c170))

### Bug Fixes

* 规范插件宿主命名并修复账号与菜单显示 ([6761efb](https://github.com/loaf-network/flozen/commit/6761efb8647644dab3660442f67e651d83b1cc2a))
* 修复账号弹窗关闭闪烁 ([7110a87](https://github.com/loaf-network/flozen/commit/7110a87a261864e2600af6e0a415e55efd1739aa))
* **player:** 恢复 Apple Music 式聚焦歌词 ([a0ce3dc](https://github.com/loaf-network/flozen/commit/a0ce3dc50164eee67a8db1503133b0f4c06973b0))

### Performance Improvements

* **player:** 减少持续刷新并按可见性调度动效 ([0747029](https://github.com/loaf-network/flozen/commit/07470297596aa3fa78814f8452030d3dac832b0f))

## [2.0.0](https://github.com/loaf-network/flozen/compare/v1.2.2...v2.0.0) (2026-12-05)

### Features

* refine shell and remove shadcn-vue remnants ([3aac5db](https://github.com/loaf-network/flozen/commit/3aac5dbf1e18201eccc9a2168e8bc384c073404f))
* rewrite UI with Apple-inspired design system ([d418155](https://github.com/loaf-network/flozen/commit/d41815597d02e505793b2b5610255b466df699f7))

### Bug Fixes

* align settings section headings with cards ([c8790f3](https://github.com/loaf-network/flozen/commit/c8790f3980e2671b4e62bc60af043fce53a97fd8))
* balance settings group vertical spacing ([a463b6c](https://github.com/loaf-network/flozen/commit/a463b6cb1b270ac32d18d1b257028406fd5d7662))
* polish player transitions and reactive audio bars ([956f448](https://github.com/loaf-network/flozen/commit/956f4489f285bb42ecb4b8012faafe56c8c3e704))
* remove player titlebar bottom hairline ([7eef918](https://github.com/loaf-network/flozen/commit/7eef918a87f7a3775ac2d8abf579aeac7b7e36c2))
* size command palette to its content ([4cc843f](https://github.com/loaf-network/flozen/commit/4cc843f9c65516648bcd33836cd4872e57d9e49c))

## [1.2.2](https://github.com/loaf-network/flozen/compare/v1.2.1...v1.2.2) (2026-08-09)

### Bug Fixes

- 切歌造成状态异常 ([3069dc9](https://github.com/loaf-network/flozen/commit/3069dc9b0183b87b082305e2a7cb365255ff8567))

### Performance Improvements

- 优化组件导入方式并清理构建警告 ([943871f](https://github.com/loaf-network/flozen/commit/943871feaf953e12f8ca7b0f5587d1d150dd0498))

## [1.2.1](https://github.com/loaf-network/flozen/compare/v1.2.0...v1.2.1) (2026-08-05)

### Bug Fixes

- PlayerSnapshot 类型未同步 ([039140f](https://github.com/loaf-network/flozen/commit/039140fc05bb8775293e02c8bfa51f613d0b906c))

## [1.2.0](https://github.com/loaf-network/flozen/compare/v1.1.0...v1.2.0) (2026-08-05)

### Features

- 增加音质切换与完善歌曲相关功能 ([80d814b](https://github.com/loaf-network/flozen/commit/80d814b77b6ce59bd7443be47139ea8e41525a95))
- **search:** 实现搜索状态持久化 ([0ed85ad](https://github.com/loaf-network/flozen/commit/0ed85ad6725ea50dd4f2c0a1765684315cb041ae))

### Bug Fixes

- 搜索界面无法正常显示，同时去除了 SongWall ([c7838fc](https://github.com/loaf-network/flozen/commit/c7838fcda4072e669c71e03b94febbca551850c7)), closes [#1](https://github.com/loaf-network/flozen/issues/1)

## [1.1.0](https://github.com/loaf-network/flozen/compare/v1.0.2...v1.1.0) (2026-07-30)

### Bug Fixes

- 还没修好哈哈 ([89991b0](https://github.com/loaf-network/flozen/commit/89991b01835f639e23b405c2025c23dd9bbbaaad))
- 修复版本更新同步问题 ([9936dbd](https://github.com/loaf-network/flozen/commit/9936dbdd004ed71f32ac2f2a32ddf7cceb0771b6))
- 修复版本同步问题 ([af1ea51](https://github.com/loaf-network/flozen/commit/af1ea5191ff69ebd716517ebf417571ccaaf1aba))
- 修复更新后文件不提交的问题 ([a82ae11](https://github.com/loaf-network/flozen/commit/a82ae11a3100b8227f4ab224c2bb89af86d2d023))
- 这次绝对修好了 ([6ced0bf](https://github.com/loaf-network/flozen/commit/6ced0bffae2bca62ed3d023f1525ceb9802995b4))

## [1.0.3](https://github.com/loaf-network/flozen/compare/v1.0.2...v1.0.3) (2026-07-30)

### Bug Fixes

- 修复版本更新同步问题 ([9936dbd](https://github.com/loaf-network/flozen/commit/9936dbdd004ed71f32ac2f2a32ddf7cceb0771b6))
- 修复版本同步问题 ([af1ea51](https://github.com/loaf-network/flozen/commit/af1ea5191ff69ebd716517ebf417571ccaaf1aba))

## [1.0.2](https://github.com/loaf-network/flozen/compare/v1.0.1...v1.0.2) (2026-07-29)

### Bug Fixes

- **ui:** 优化播放列表侧边栏逻辑并更新 API 类型定义 ([0aad450](https://github.com/loaf-network/flozen/commit/0aad450bd373207b183be579c3e570b1f113f5e1))

## [1.0.1](https://github.com/loaf-network/flozen/compare/v1.0.0...v1.0.1) (2026-07-29)

## 1.0.0 (2026-07-29)

### Features

- 播放页键盘控制 ([d2639c0](https://github.com/loaf-network/flozen/commit/d2639c0ee93162239f43add19dbbb41c34c6a1ae))
- 歌单列表与信息刷新功能 ([bbeff28](https://github.com/loaf-network/flozen/commit/bbeff282a661b82813586900748ff3060e812fa0))
- 歌曲预加载与更智能地随机 ([468e7f5](https://github.com/loaf-network/flozen/commit/468e7f5ad28fbe25c825741002af581333dd8448))
- 加入了 GPU 调度设置与持久化播放列表 ([387eb86](https://github.com/loaf-network/flozen/commit/387eb86ed8c46a96f73f465dbcf49f0a7f33e398))
- 加入了播放列表功能与系统媒体控制支持 ([7b619a6](https://github.com/loaf-network/flozen/commit/7b619a630e99a35f54033295de98346b4399a274))
- 清除播放历史记录 ([2e0b739](https://github.com/loaf-network/flozen/commit/2e0b7397c0410ef394aff6f24955d1194a5ec37f))
- 实现网易云登录与设置页 ([65d0a3b](https://github.com/loaf-network/flozen/commit/65d0a3bfbfb87585e3d816385d3716ee349495c3))
- 添加自动更新网易云用户信息 ([efd78fc](https://github.com/loaf-network/flozen/commit/efd78fc171c7af6248de12562207c89872b76532))
- 完成播放页 ([903aa3f](https://github.com/loaf-network/flozen/commit/903aa3fdbc5cebc3bb06f475851f33ea3ad33ba9))
- 为网易云请求加入 realIP 参数 ([50504f7](https://github.com/loaf-network/flozen/commit/50504f71cb134d669f2a5bca742dbb13f4290040))
- 至少能放歌了不是吗。 ([e1574c7](https://github.com/loaf-network/flozen/commit/e1574c704e241e3e34118849a3ad719df3a50001))
- **ui:** 新增发现页并增强播放器功能，要求强制登录。 ([23f50a0](https://github.com/loaf-network/flozen/commit/23f50a0fa120a02301c04108d282189018e19985))
- **ui:** 新增工具箱设置页面并启用窗口大小调整权限 ([0412221](https://github.com/loaf-network/flozen/commit/04122215441c37904e0be4bea534de2caf9ef43c))

### Bug Fixes

- 修复进入播放器时正在播放歌词不居中的问题 ([b74287b](https://github.com/loaf-network/flozen/commit/b74287bc53b9fb5194e261bda2844b3b86267069))
- 修复了样式不统一与歌单无法正常加载的问题。 ([df815bb](https://github.com/loaf-network/flozen/commit/df815bbf790f02f2a4ecd4d2d04b6d64f808911e))
