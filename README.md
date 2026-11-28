# magpie-zcode-bulk

把 ZCode 批量注册得到的会话一次性导入 magpie 的插件方案。provider id 为 **`zcode-bulk`**，显示名 **ZCode Bulk**，与官方 `zcode` 插件互不冲突。

模型：`GLM-5.3`、`GLM-5.3-Flash`、`GLM-5.2`、`GLM-5-Turbo`（context 1M / output 128K，推理档位照抄官方）。

## 功能

- **批量导入**：`auth.import` 读取 `{"keys":[{access,refresh,accountId,uid,email}]}`，每条返回顶层含 `refresh` 的成功项（规避 magpie `keptAs()` 的 BUG #3）。
- **双路由**：`plansOf` 与官方一致——无 Coding Plan 的 ZCode 会话走 Start Plan；有 Coding Plan 的账号同时保留 Start Plan 赠额，普通模型在 `freeFirst` 开启时先花赠额。
- **Start Plan 请求伪装**：`X-Title: Z Code@electron`、`x-query-id`、`x-session-id`、三条系统 block、`<system-reminder>` 日期轮、`metadata.user_id`。
- **并发与风控**：每账号 3 in-flight、全机 6；`freeFirst`、edge hold、busyCap、startGate；429/3008/3009/3010 按 1s、2s 重试；405/3012 账号风控与 405 block page 的 IP edge hold 映射。
- **额度 / 签到 / 模型**：`usage`、`checkin`、`models` 整体照抄官方。
- **账号池面板**：`panel/pool.html`（slot: provider），显示邮箱、plan、has_key、JWT 过期与状态。

## 安装

```sh
magpie plugin add ./magpie-zcode-bulk
```

装好后启用 provider：

```sh
magpie provider on zcode-bulk
```

## 导入文件格式

`registrar` 导出的会话 JSON：

```json
{
  "keys": [
    {
      "access": "<zcode-api-key 或 Start Plan jwt>",
      "refresh": "{\"site\":\"zai\",\"device\":\"...\",\"key\":\"<id>.<secret>\",\"base\":\"https://api.z.ai/api/anthropic\",\"jwt\":\"<jwt>\",\"plan\":\"ZCode Start Plan\"}",
      "accountId": "user@example.com",
      "uid": "69681795260751741",
      "email": "user@example.com"
    }
  ]
}
```

- `refresh` 必须是**原 JSON 字符串**（不是对象）；插件会原样放到成功项顶层。
- `access` 优先取条目里的 `access`，否则回退到 `refresh` 里的 `key` / `jwt`。
- `accountId` 作为 magpie 账号名；`metadata.email` 用于 settle 去重。
- 也接受顶层直接是 JSON 数组。

导入：

```sh
magpie accounts import zcode-bulk sessions.json --yes
```

## 测试

```sh
# 本机无 bun 时用 node
node --test test/*.test.mjs
# 有 bun 时
bun test test/*.test.mjs
```

测试不访问真实 magpie 配置，也不访问上游（网络路径全部 mock）。

## 与官方 `zcode` 的差异

| 项 | 官方 | 本插件 |
|---|---|---|
| provider id | `zcode` | `zcode-bulk` |
| 名称 | ZCode | ZCode Bulk |
| `maxConcurrency` | 3 | 3 |
| `auth.import` | 无 | 有（顶层 `refresh` schema） |
| panel | 无 | `panel/pool.html` 账号池 |
| loader / plansOf / dress / usage / checkin / models | — | 整体照抄，仅改 provider 常量与名称 |

## 许可

MIT