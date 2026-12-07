// 1207 付费体系·场1 集成自测(剧本A/B)——本地库+本地 api 专用(docs/billing-master-plan.md 验收节)
// 跑法: 本地 api 起后 `node test-billing.js`(在 api 目录); 前置: migrations/add-billing.sql 已跑+两个测试用户 990…01/02 已插
// 判定缓存 60s TTL(与封号同款口径), 每幕改库后等 61s 让缓存自然过期——全程约 5 分钟, 零重启
// 幕表: A 五态判定(me.plan) + B 票前判定(join musician×闸开闭×档位) + 复位清场
const jwt = require('jsonwebtoken')
const { Client } = require('pg')

const BASE = 'http://localhost:3001'
const SECRET = 'jamony-dev-secret-change-in-prod' // server.js 本地兜底值(生产另有真值)
const UID_FREE = 990000000000001
const UID_VIP = 990000000000002

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const token = (id, nick) => jwt.sign({ id, nickname: nick, ver: 0 }, SECRET, { expiresIn: '1h' })

let pass = 0
let fail = 0
function check(name, cond, detail) {
  if (cond) { pass++; console.log(`  ✅ ${name}`) }
  else { fail++; console.log(`  ❌ ${name} — ${detail}`) }
}

async function me(id, nick) {
  const r = await fetch(`${BASE}/api/me`, { headers: { cookie: `jamony_token=${token(id, nick)}` } })
  return { status: r.status, body: await r.json().catch(() => null) }
}
async function join(id, nick, role) {
  const r = await fetch(`${BASE}/api/rooms/TESTROOM1/join`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', cookie: `jamony_token=${token(id, nick)}` },
    body: JSON.stringify({ role }),
  })
  return { status: r.status, body: await r.json().catch(() => null) }
}

async function main() {
  // 库操作走本地 postgres 超管(jamony_api 对 site_config 只读, 剧本要改闸)
  const db = new Client({ user: 'postgres', host: 'localhost', database: 'jamony', port: 5432 })
  await db.connect()
  await db.query('DELETE FROM user_subscriptions WHERE user_id IN ($1,$2)', [UID_FREE, UID_VIP])
  await db.query(`UPDATE site_config SET value = jsonb_set(value, '{enabled}', 'false'::jsonb) WHERE key='billing_config'`)

  console.log('【幕1】闸关(限时免费态)· 无订阅')
  const m1f = await me(UID_FREE, 'billing-test-free')
  check('me 200', m1f.status === 200, `status=${m1f.status} body=${JSON.stringify(m1f.body)}`)
  check('免费用户 plan=free', m1f.body?.user?.plan === 'free', `plan=${m1f.body?.user?.plan}`)
  check('免费用户 promo=true(限时免费)', m1f.body?.user?.promo === true, `promo=${m1f.body?.user?.promo}`)
  const j1a = await join(UID_FREE, 'billing-test-free', 'musician')
  check('闸关·免费·musician → 判定放行走到查房(404=房间不存在)', j1a.status === 404, `status=${j1a.status} body=${JSON.stringify(j1a.body)}`)

  console.log('【幕2】插 VIP 订阅行 → 等 61s(缓存过期)')
  await db.query(
    `INSERT INTO user_subscriptions (id, user_id, plan, status, period_start, period_end, source)
     VALUES (990000000000101, $1, 'vip', 'active', NOW(), NOW() + interval '30 days', 'purchase')`,
    [UID_VIP]
  )
  await sleep(61000)
  const m2 = await me(UID_VIP, 'billing-test-vip')
  check('VIP 用户 plan=vip', m2.body?.user?.plan === 'vip', `plan=${m2.body?.user?.plan}`)
  check('闸关时 promo 仍=true(档位照发,徽章显限免)', m2.body?.user?.promo === true, `promo=${m2.body?.user?.promo}`)

  console.log('【幕3】闸开(enabled=true)→ 等 61s')
  await db.query(`UPDATE site_config SET value = jsonb_set(value, '{enabled}', 'true'::jsonb) WHERE key='billing_config'`)
  await sleep(61000)
  const j1 = await join(UID_FREE, 'billing-test-free', 'musician')
  check('闸开·免费·musician → 403 PLAN_REQUIRED', j1.status === 403 && j1.body?.code === 'PLAN_REQUIRED', `status=${j1.status} body=${JSON.stringify(j1.body)}`)
  const j2 = await join(UID_VIP, 'billing-test-vip', 'musician')
  check('闸开·VIP·musician → 放行至查房(404)', j2.status === 404, `status=${j2.status} body=${JSON.stringify(j2.body)}`)
  const j3 = await join(UID_FREE, 'billing-test-free', 'listener')
  check('闸开·免费·listener → 不拦(404)', j3.status === 404, `status=${j3.status}`)
  const m3 = await me(UID_VIP, 'billing-test-vip')
  check('闸开·VIP·promo=false', m3.body?.user?.promo === false, `promo=${m3.body?.user?.promo}`)

  console.log('【幕4】过期行(period_end 过去)→ 等 61s')
  await db.query(`UPDATE user_subscriptions SET period_end = NOW() - interval '1 day' WHERE user_id = $1`, [UID_VIP])
  await sleep(61000)
  const m4 = await me(UID_VIP, 'billing-test-vip')
  check('过期订阅 plan=free', m4.body?.user?.plan === 'free', `plan=${m4.body?.user?.plan}`)
  const j4 = await join(UID_VIP, 'billing-test-vip', 'musician')
  check('过期·musician → 403', j4.status === 403, `status=${j4.status}`)

  console.log('【幕5】refunded → free; svip → svip(各等 61s)')
  await db.query(`UPDATE user_subscriptions SET period_end = NOW() + interval '30 days', status = 'refunded' WHERE user_id = $1`, [UID_VIP])
  await sleep(61000)
  const m5 = await me(UID_VIP, 'billing-test-vip')
  check('refunded 订阅 plan=free', m5.body?.user?.plan === 'free', `plan=${m5.body?.user?.plan}`)
  await db.query(`UPDATE user_subscriptions SET status = 'active', plan = 'svip' WHERE user_id = $1`, [UID_VIP])
  await sleep(61000)
  const m6 = await me(UID_VIP, 'billing-test-vip')
  check('svip 订阅 plan=svip', m6.body?.user?.plan === 'svip', `plan=${m6.body?.user?.plan}`)
  const j6 = await join(UID_VIP, 'billing-test-vip', 'musician')
  check('svip·musician → 放行(404)', j6.status === 404, `status=${j6.status}`)

  // 复位: 闸关+清订阅(测试用户 990…01/02 留库, 下场复用)
  await db.query(`UPDATE site_config SET value = jsonb_set(value, '{enabled}', 'false'::jsonb) WHERE key='billing_config'`)
  await db.query('DELETE FROM user_subscriptions WHERE user_id IN ($1,$2)', [UID_FREE, UID_VIP])
  await db.end()

  console.log(`\n===== 剧本A/B 收口: ${pass} 绿 / ${fail} 红 =====`)
  process.exit(fail ? 1 : 0)
}
main().catch((e) => { console.error('剧本异常:', e); process.exit(2) })
