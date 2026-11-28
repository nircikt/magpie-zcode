# Changelog

## 0.1.0 — 2026-11-29

- 首个版本：基于官方 `@magpie-community/opencode-zcode-auth` 0.1.75 的 `index.mjs` 蓝本。
- provider id 改为 `zcode-bulk`，名称 `ZCode Bulk`，`maxConcurrency: 3`。
- 新增 `auth.import`：读取 `{"keys":[{access,refresh,accountId,uid,email}]}`，成功项顶层返回原 `refresh` 字符串（BUG #3 契约）。
- 新增 `panel/pool.html` 账号池面板（邮箱、plan、has_key、JWT 过期、状态）。
- loader、plansOf 双路由、Start Plan dress/startHeaders、freeFirst、edge hold、busyCap、startGate、1s/2s 重试、405/3012 与 3008/3009/3010 映射、usage、checkin、models 均照抄官方。
- 测试：`node --test test/*.test.mjs`，11/11 通过。