// 1209 付费·场4 剧本D(支付收尾·掉单/退款账目链)——本地库+本地 api 专用
// 跑法: PAYMENT_ALLOW_MOCK=1 ADMIN_INTERNAL_KEY=dev-internal-key 起本地 api 后 `node test-billing-d.js`(在 api 目录)
// 前置: add-billing.sql 已跑; billing_config 闸开+vip.prices.monthly=10(本剧本幕0自布)
// 五幕: ①全链 ②掉单捞回(扣回调→scanPendingOrders 捞回)+僵尸清理 ③幂等 ④金额不符拒落账 ⑤退款账目链(admin 工具制·A 案立即收权)
// 覆盖 1209 定案: 退款=全额/立即降 free/标记已退兜底/仅 paid 可退
const jwt = require('jsonwebtoken')
const { Client } = require('pg')

const BASE = 'http://localhost:3001'
const SECRET = 'jamony-dev-secret-change-in-prod'
const ADMIN_KEY = 'dev-internal-key' // 须与起 api 时 ADMIN_INTERNAL_KEY 一致
const UID = 990000000000001

const token = () => jwt.sign({ id: UID, nickname: 'billing-test-free', ver: 0 }, SECRET, { expiresIn: '1h' })

let pass = 0
let fail = 0
function check(name, cond, detail) {
  if (cond) { pass++; console.log(`  ✅ ${name}`) }
  else { fail++; console.log(`  ❌ ${name} — ${detail}`) }
}
async function api(path, method, body) {
  const r = await fetch(`${BASE}${path}`, {
    method,
    headers: { 'content-type': 'application/json', cookie: `jamony_token=${token()}` },
    body: body ? JSON.stringify(body) : undefined,
  })
  return { status: r.status, body: await r.json().catch(() => null) }
}
async function adminApi(path, method, body) {
  const r = await fetch(`${BASE}${path}`, {
    method,
    headers: { 'content-type': 'application/json', 'x-admin-key': ADMIN_KEY },
    body: body ? JSON.stringify(body) : undefined,
  })
  return { status: r.status, body: await r.json().catch(() => null) }
}
const orderRow = async (db, id) => (await db.query('SELECT * FROM orders WHERE id = $1', [id])).rows[0]
const subRows = async (db) => (await db.query('SELECT * FROM user_subscriptions WHERE user_id = $1 ORDER BY id', [UID])).rows

async function main() {
  const db = new Client({ user: 'postgres', host: 'localhost', database: 'jamony', port: 5432 })
  await db.connect()

  console.log('【幕0】布景(清场+闸开+测试价)')
  await db.query('DELETE FROM user_subscriptions WHERE user_id = $1', [UID])
  await db.query('DELETE FROM orders WHERE user_id = $1', [UID])
  await db.query(`UPDATE site_config SET value = jsonb_set(jsonb_set(value, '{enabled}', 'true'::jsonb), '{plans,vip,prices}', '{"monthly":10}'::jsonb) WHERE key='billing_config'`)
  const p0 = await api('/api/billing/plans')
  if (p0.body?.promo === true) {
    // 60s 配置缓存未过期: 等它翻
    console.log('  (等 60s 配置缓存过期...)')
    await new Promise((r) => setTimeout(r, 61000))
  }
  const p1 = await api('/api/billing/plans')
  check('闸开 promo=false + mock 渠道在列', p1.body?.promo === false && (p1.body?.channels || []).includes('mock'), JSON.stringify(p1.body))

  console.log('【幕1】全链: 下单→支付→paid→订阅→plan 即时生效')
  const o1 = await api('/api/billing/orders', 'POST', { plan: 'vip', period: 'monthly', channel: 'mock' })
  check('下单 ok', o1.body?.ok === true && /^mock:\/\//.test(o1.body?.payContent || ''), JSON.stringify(o1.body))
  const oid1 = String(o1.body?.orderId)
  const mp1 = await api(`/api/billing/mock-pay/${oid1}`, 'POST')
  check('支付落账', mp1.body?.ok === true, JSON.stringify(mp1.body))
  const q1 = await api(`/api/billing/orders/${oid1}`)
  check('轮询 paid + plan=vip(缓存已清)', q1.body?.order?.status === 'paid' && q1.body?.plan === 'vip', JSON.stringify(q1.body))
  const s1 = await subRows(db)
  check('订阅行 active/vip', s1.length === 1 && s1[0].plan === 'vip' && s1[0].status === 'active', JSON.stringify(s1))

  console.log('【幕2】掉单捞回(扣回调→扫描捞回)+僵尸清理')
  const o2 = await api('/api/billing/orders', 'POST', { plan: 'vip', period: 'monthly', channel: 'mock' })
  const oid2 = String(o2.body?.orderId)
  await api(`/api/billing/mock-channel-paid/${oid2}`, 'POST') // 渠道收钱, 回调丢失
  await db.query("UPDATE orders SET created_at = NOW() - interval '6 minutes' WHERE id = $1", [oid2]) // 过 5min 扫描门槛
  const r2b = (await orderRow(db, oid2))
  check('落账前仍 pending(钱在渠道手里)', r2b?.status === 'pending', r2b?.status)
  await api('/api/billing/mock-scan', 'POST')
  const r2a = (await orderRow(db, oid2))
  check('扫描捞回: paid + trade_no 回填', r2a?.status === 'paid' && /^mock-/.test(r2a?.trade_no || ''), JSON.stringify(r2a?.status) + ' ' + r2a?.trade_no)
  const s2 = await subRows(db)
  check('捞回落账: 订阅顺延单行未增', s2.length === 1 && s2[0].status === 'active', `${s2.length}行`)
  const o3 = await api('/api/billing/orders', 'POST', { plan: 'vip', period: 'monthly', channel: 'mock' })
  const oid3 = String(o3.body?.orderId)
  await db.query("UPDATE orders SET created_at = NOW() - interval '16 minutes' WHERE id = $1", [oid3]) // 超龄+未付
  await api('/api/billing/mock-scan', 'POST')
  const r3 = (await orderRow(db, oid3))
  check('僵尸清理: 未付超15min → closed', r3?.status === 'closed', r3?.status)

  console.log('【幕3】幂等(重复发现不双落)')
  const before = s2[0].period_end
  await api('/api/billing/mock-scan', 'POST') // oid2 渠道侧仍标付, 扫描再查一遍
  const s3 = await subRows(db)
  check('再扫描: period_end 不变(already-paid 消化)', s3.length === 1 && new Date(s3[0].period_end).getTime() === new Date(before).getTime(), `${before} → ${s3[0]?.period_end}`)

  console.log('【幕4】金额不符拒落账')
  const o4 = await api('/api/billing/orders', 'POST', { plan: 'vip', period: 'monthly', channel: 'mock' })
  const oid4 = String(o4.body?.orderId)
  await api(`/api/billing/mock-channel-paid/${oid4}`, 'POST', { amountFen: 11 }) // 应收10 实收11
  await db.query("UPDATE orders SET created_at = NOW() - interval '6 minutes' WHERE id = $1", [oid4])
  await api('/api/billing/mock-scan', 'POST')
  const r4 = (await orderRow(db, oid4))
  check('金额不符: 订单拒落账仍 pending', r4?.status === 'pending', r4?.status)
  await db.query("UPDATE orders SET created_at = NOW() - interval '16 minutes' WHERE id = $1", [oid4])
  await api('/api/billing/mock-scan', 'POST') // 僵尸清理收尾(留净场)

  console.log('【幕5】退款账目链(admin 工具制·1209 定案)')
  const rf1 = await adminApi(`/api/admin-internal/billing/orders/${oid1}/refund`, 'POST', { reason: '剧本D·误扣测试' })
  check('admin 真退 ok', rf1.status === 200 && rf1.body?.ok === true, JSON.stringify(rf1.body))
  const r5 = (await orderRow(db, oid1))
  check('订单 refunded + refunded_at 落档', r5?.status === 'refunded' && !!r5?.refunded_at, JSON.stringify(r5?.status))
  const s5 = await subRows(db)
  check('订阅行全终止(A案: 人退即降 free)', s5.length === 1 && s5[0].status === 'refunded', JSON.stringify(s5.map((x) => x.status)))
  const q5 = await api('/api/billing/notice-quota')
  check('plan 即时降 free(缓存已清, 行为面: 额度哨兵回落 limit=1)', q5.body?.ok === true && q5.body?.limit === 1, JSON.stringify(q5.body))
  const rf2 = await adminApi(`/api/admin-internal/billing/orders/${oid1}/refund`, 'POST', { reason: '再退' })
  check('重复退款被拒(仅 paid 可退)', rf2.status === 409, JSON.stringify(rf2))
  const rf3 = await adminApi(`/api/admin-internal/billing/orders/${oid1}/refund`, 'POST', {})
  check('缺原因被拒(留痕必填)', rf3.status === 400, JSON.stringify(rf3))
  const mk1 = await adminApi(`/api/admin-internal/billing/orders/${oid2}/mark-refunded`, 'POST', { reason: '剧本D·商户台手动退补账' })
  check('标记已退款 ok(兜底路)', mk1.status === 200 && mk1.body?.ok === true, JSON.stringify(mk1.body))
  const r6 = (await orderRow(db, oid2))
  check('oid2 refunded + refunded_at', r6?.status === 'refunded' && !!r6?.refunded_at, JSON.stringify(r6?.status))
  const mk2 = await adminApi(`/api/admin-internal/billing/orders/${oid2}/mark-refunded`, 'POST', { reason: '再标' })
  check('重复标记被拒', mk2.status === 409, JSON.stringify(mk2))
  const noKey = await fetch(`${BASE}/api/admin-internal/billing/orders/${oid1}/refund`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' })
  check('无内部钥被拒(403)', noKey.status === 403, String(noKey.status))

  console.log('【清场】')
  await db.query('DELETE FROM user_subscriptions WHERE user_id = $1', [UID])
  await db.query('DELETE FROM orders WHERE user_id = $1', [UID])
  await db.end()
  console.log(`\n===== 场4·剧本D(掉单/退款) 收口: ${pass} 绿 / ${fail} 红 =====`)
  process.exit(fail ? 1 : 0)
}
main().catch((e) => { console.error('剧本异常:', e); process.exit(2) })
