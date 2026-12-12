/**
 * 网易云音源在应用里仅保留稳定的 provider id，用于播放器识别 NCM 专属行为
 * （音质降级、收藏、打卡等）。实际搜索/播放/歌词由已安装的 netease 插件提供。
 */
export const NETEASE_PROVIDER_ID = "netease"
