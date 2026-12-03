# Changelog

## 0.1.1 — 2026-12-04

- 修 busyHold 全池连坐：单账号的持续 3008/3009/3010 并发拒只停该账号
  （`BUSY_ACCOUNT_N=3` 次/分钟 → 自停 `BUSY_ACCOUNT_HOLD=60s`，可经
  `ZCODE_BUSY_ACCOUNT_N` / `ZCODE_BUSY_ACCOUNT_HOLD_MS` / `ZCODE_BUSY_SPREAD`
  覆盖）；只有跨 `BUSY_SPREAD=3` 个不同账号扩散、窗口内仍累计满
  `BUSY_N=5` 才武装整机 3 分钟 hold（出口 IP 真饱和，防 405 封网）。
- `busyHeldAnswer(key)` 区分「本账号休息、其它账号继续」与「整个网络停」，
  `Retry-After` 跟随实际到期时间。
- `MODELS` 兜底表补上 `GLM-5.4`：配置读失败时不再丢模型与勾选
  （修 `zcode-bulk: [GLM-5.4] left its plugin's list, and its picks`）。
- package.json 去掉 UTF-8 BOM。
- 测试：`node test/test_busyhold.mjs` 12/12（busyHold 账号级/全局/到期语义）。

## 0.1.0 — 2026-11-29

- 首个版本：基于官方 `@magpie-community/opencode-zcode-auth` 0.1.75 的 `index.mjs` 蓝本。
- provider id 改为 `zcode-bulk`，名称 `ZCode Bulk`，`maxConcurrency: 3`。
- 新增 `auth.import`：读取 `{"keys":[{access,refresh,accountId,uid,email}]}`，成功项顶层返回原 `refresh` 字符串（BUG #3 契约）。
- 新增 `panel/pool.html` 账号池面板（邮箱、plan、has_key、JWT 过期、状态）。
- loader、plansOf 双路由、Start Plan dress/startHeaders、freeFirst、edge hold、busyCap、startGate、1s/2s 重试、405/3012 与 3008/3009/3010 映射、usage、checkin、models 均照抄官方。
- 测试：`node --test test/*.test.mjs`，11/11 通过。