// magpie-zcode-bulk 入口。
// 官方 ZCode 插件整体照抄，只改 provider 常量（zcode-bulk）、名称与 maxConcurrency。
// 入口只导出插件函数与 _internal，避免 magpie 把辅助函数当成第二个插件。
import PROMPT from "./prompt.mjs"

export { ZCodeAuthPlugin } from "./core.mjs"
export { _internal } from "./core.mjs"
export { PROMPT }