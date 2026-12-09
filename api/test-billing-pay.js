// 1208 付费·场3 集成自测(订单链·mock 渠道)——本地库+本地 api 专用
// 跑法: PAYMENT_ALLOW_MOCK=1 起本地 api 后 `node test-billing-pay.js`(在 api 目录)
// 前置: add-billing.sql + add-billing-pay.sql 已跑; 本地闸开且 plans.vip.prices 填了测试价(monthly=10 分)
// 覆盖: plans 下发/下单/pending 拒新单/mock 支付/轮询(plan 即时生效)/重复回调幂等/订阅落行/续费顺延/清场
// 真渠道(微信/支付宝)联通=生产 0.1 元实弹另测(本剧本零外部依赖)
const jwt = require('jsonwebtoken')
const { Client } = require('pg')

const BASE = 'http://localhost:3001'
const SECRET = 'jamony-dev-secret-change-in-prod'
const UID = 990000000000001

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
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

async function main() {
  const db = new Client({ user: 'postgres', host: 'localhost', database: 'jamony', port: 5432 })
  await db.connect()
  await db.query('DELETE FROM orders WHERE user_id = $1', [UID])
  await db.query('DELETE FROM user_subscriptions WHERE user_id = $1', [UID])
  await db.query(`UPDATE site_config SET value = jsonb_set(value, '{plans,vip,prices}', '{"monthly":10}'::jsonb) WHERE key='billing_config'`)

  console.log('【幕1】plans 下发(闸开+测试价)')
  const p1 = await api('/api/billing/plans')
  check('plans 200 且 promo=false', p1.body?.ok === true && p1.body?.promo === false, JSON.stringify(p1.body))
  check('channels 含 mock', Array.isArray(p1.body?.channels) && p1.body.channels.includes('mock'), JSON.stringify(p1.body?.channels))
  check('vip 月度价=10分', p1.body?.plans?.vip?.prices?.monthly === 10, JSON.stringify(p1.body?.plans?.vip))

  console.log('【幕2】下单→拒新单→支付→轮询')
  const o1 = await api('/api/billing/orders', 'POST', { plan: 'vip', period: 'monthly', channel: 'mock' })
  check('下单 ok(qr)', o1.body?.ok === true && o1.body?.payType === 'qr' && /^mock:\/\//.test(o1.body?.payContent || ''), JSON.stringify(o1.body))
  const oid1 = o1.body?.orderId
  const o2 = await api('/api/billing/orders', 'POST', { plan: 'vip', period: 'monthly', channel: 'mock' })
  check('pending 复用(3.5 订单模型: 同通道同档位返同单)', o2.body?.ok === true && String(o2.body?.orderId) === String(oid1), JSON.stringify(o2.body))
  const mp = await api(`/api/billing/mock-pay/${oid1}`, 'POST')
  check('mock 支付落账', mp.body?.ok === true, JSON.stringify(mp.body))
  const q1 = await api(`/api/billing/orders/${oid1}`)
  check('轮询 status=paid', q1.body?.order?.status === 'paid', JSON.stringify(q1.body))
  check('付费即时生效 plan=vip(缓存已清)', q1.body?.plan === 'vip', `plan=${q1.body?.plan}`)
  const mp2 = await api(`/api/billing/mock-pay/${oid1}`, 'POST')
  check('重复回调幂等(already-paid)', mp2.body?.ok === false && mp2.body?.reason === 'already-paid', JSON.stringify(mp2.body))

  console.log('【幕3】订阅落行与续费顺延')
  const s1 = await db.query('SELECT plan, status, period_end FROM user_subscriptions WHERE user_id = $1', [UID])
  const d1 = s1.rows[0]?.period_end
  check('订阅行 vip/active', s1.rows[0]?.plan === 'vip' && s1.rows[0]?.status === 'active', JSON.stringify(s1.rows[0]))
  const o3 = await api('/api/billing/orders', 'POST', { plan: 'vip', period: 'monthly', channel: 'mock' })
  const mp3 = await api(`/api/billing/mock-pay/${o3.body?.orderId}`, 'POST')
  check('第二单支付 ok', mp3.body?.ok === true, JSON.stringify(mp3.body))
  const s2 = await db.query('SELECT period_end FROM user_subscriptions WHERE user_id = $1 AND plan = $2 AND status = $3', [UID, 'vip', 'active'])
  check('同 plan 顺延(+30天, 单行未新增)', s2.rows.length === 1 && new Date(s2.rows[0].period_end).getTime() > new Date(d1).getTime(), `${s2.rows.length}行 d1=${d1} d2=${s2.rows[0]?.period_end}`)

  console.log('【幕4】守卫回归')
  const o4 = await api('/api/billing/orders', 'POST', { plan: 'vip', period: 'monthly', channel: 'alipay' })
  check('本地无 alipay 渠道 → 渠道无效', o4.body?.ok === false && (o4.body?.msg || '').includes('支付渠道无效'), JSON.stringify(o4.body))

  // 清场(闸保持开+测试价保留给 UI 手验; 订阅先删再删订单——FK: user_subscriptions.order_id 引用 orders)
  await db.query('DELETE FROM user_subscriptions WHERE user_id = $1', [UID])
  await db.query('DELETE FROM orders WHERE user_id = $1', [UID])
  await db.end()
  console.log(`\n===== 场3·订单链(mock) 收口: ${pass} 绿 / ${fail} 红 =====`)
  process.exit(fail ? 1 : 0)
}
main().catch((e) => { console.error('剧本异常:', e); process.exit(2) })
