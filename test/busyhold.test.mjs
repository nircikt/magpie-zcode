// 验证 magpie-zcode-bulk 的 busyHold 补丁：账号级 hold 不再连坐全池
// 用法: node --experimental-default-type=module test_busyhold.mjs   (or node test_busyhold.mjs, .mjs 已足够)
import { pathToFileURL } from "node:url"

const CORE =
  process.env.ZC_CORE ||
  "D:/DSH NEXT/0/01-magpie/plugins/node_modules/magpie-zcode-bulk/core.mjs"
const { _internal } = await import(pathToFileURL(CORE).href)
const { busyHold, busyCap, busyHeld, busyHeldAnswer, BUSY_ACCOUNT_N, BUSY_SPREAD, BUSY_HOLD, BUSY_HOLD_MARK } = _internal

const clock = { t: 1_700_000_000_000 }
busyHold.now = () => clock.t
const reset = () => {
  busyHold.byKey.clear()
  busyHold.spread.length = 0
  busyHold.hits.length = 0
  busyHold.until = 0
  clock.t += 10 * 60_000
}

let fail = 0
const check = (name, got, want) => {
  const ok = JSON.stringify(got) === JSON.stringify(want)
  if (!ok) fail++
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}: got=${JSON.stringify(got)} want=${JSON.stringify(want)}`)
}

// --- case 1: 一个账号自己连跑 → 只停它自己
reset()
for (let i = 0; i < BUSY_ACCOUNT_N; i++) {
  busyCap("acc-A")
  clock.t += 1_000
}
check("1.同一账号达到阈值后该账号被 hold", busyHeld("acc-A"), true)
check("1.其它账号不受影响", busyHeld("acc-B"), false)
check("1.全局 hold 未被武装", busyHeld(), false)
const ans = busyHeldAnswer("acc-A")
check("1.回答仍是 429", ans.status, 429)
check("1.带 busy-hold 标记", ans.headers.get(BUSY_HOLD_MARK), "1")
check("1.Retry-After 在账号级窗口内", Number(ans.headers.get("retry-after")) <= 60, true)

// --- case 2: 同一账号在自身 hold 期间继续被拒 → 不再累加全局
reset()
for (let i = 0; i < BUSY_ACCOUNT_N * 3; i++) {
  busyCap("acc-A")
  clock.t += 200
}
check("2.狂拒同一账号也不会武装全局", busyHeld(), false)

// --- case 3: 3 个账号各 2 次（都未到个人阈值）→ 出口饱和，武装全局
reset()
for (const k of ["acc-B", "acc-C", "acc-D"]) {
  for (let i = 0; i < BUSY_ACCOUNT_N - 1; i++) {
    busyCap(k)
    clock.t += 300
  }
}
check("3.跨 3 个账号扩散后武装全局", busyHeld(), true)
check("3.全局生效时别的账号也被 hold", busyHeld("acc-Z"), true)
check("3.全局 hold 时长 = 3 分钟", Math.round((busyHold.until - clock.t) / 60000), Math.round(BUSY_HOLD / 60000))

// --- case 4: 全局 hold 过期后自动解除
clock.t = busyHold.until + 1
check("4.到期自动解除", busyHeld(), false)

// --- case 5: 账号级 hold 到期后自动解除
reset()
for (let i = 0; i < BUSY_ACCOUNT_N; i++) busyCap("acc-E")
const untilA = busyHold.byKey.get("acc-E").until
clock.t = untilA + 1
check("5.账号级 hold 到期后解除", busyHeld("acc-E"), false)

console.log(fail ? `\n${fail} FAILED` : "\nALL PASS")
process.exit(fail ? 1 : 0)
