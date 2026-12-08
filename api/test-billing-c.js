// 1208 付费体系·场2 集成自测(剧本C·执法矩阵)——本地库+本地 api 专用(docs/billing-master-plan.md 验收节)
// 跑法: 本地 api 起后 `node test-billing-c.js`(在 api 目录); 前置: 场1已跑(两测试用户 990…01/02 在库)+add-billing.sql 已跑
// 矩阵: 五态 × 三检查点(A 建房/进房乐手/切乐手·B 公告牌月额度) × 闸开/关
// 缓存: getBillingConfig 与 ensureUserCache 各 60s TTL, 改库后等 61s 自然过期——全程约 6 分钟, 零重启
// 清场纪律: 每幕自清(建房即删/成员即删/公告即删), 收口全复位; 机审引擎本地无 key=fail-open 放行(1104 高铁原则不降级, 异常分支放行是设计内)
const jwt = require('jsonwebtoken')
const { Client } = require('pg')

const BASE = 'http://localhost:3001'
const SECRET = 'jamony-dev-secret-change-in-prod' // server.js 本地兜底值(生产另有真值)
const UID_FREE = 990000000000001
const UID_VIP = 990000000000002
const ROOM_ID = 990000000000201 // 直插测试房(SQL 造, 不走 API: 零频控零机审)
const ROOM_CODE = 'TBLC1'

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const token = (id, nick) => jwt.sign({ id, nickname: nick, ver: 0 }, SECRET, { expiresIn: '1h' })

let pass = 0
let fail = 0
function check(name, cond, detail) {
  if (cond) { pass++; console.log(`  ✅ ${name}`) }
  else { fail++; console.log(`  ❌ ${name} — ${detail}`) }
}
const isPlanBlock = (r) => r.status === 403 && r.body?.code === 'PLAN_REQUIRED'
const notPlanBlock = (r) => !isPlanBlock(r)

async function api(id, nick, path, method, body) {
  const r = await fetch(`${BASE}${path}`, {
    method,
    headers: { 'content-type': 'application/json', cookie: `jamony_token=${token(id, nick)}` },
    body: body ? JSON.stringify(body) : undefined,
  })
  return { status: r.status, body: await r.json().catch(() => null) }
}
const createRoom = (id, nick) => api(id, nick, '/api/rooms', 'POST', { name: '剧本C测试房', description: '', style: '摇滚', proficiency: 'mf', maxMusicians: 5 })
const join = (id, nick, role) => api(id, nick, `/api/rooms/${ROOM_CODE}/join`, 'POST', { role })
const switchRole = (id, nick, newRole) => api(id, nick, `/api/rooms/${ROOM_CODE}/switch-role`, 'POST', { newRole })
const postNotice = (id, nick) => api(id, nick, '/api/notices', 'POST', { type: 'online', title: '剧本C测试', body: '剧本C测试正文', city: '', style: '' })

async function main() {
  const db = new Client({ user: 'postgres', host: 'localhost', database: 'jamony', port: 5432 })
  await db.connect()

  // ===== 幕0: 布景(闸关+清订阅+直插测试房+免费号预插 1 条本月过期公告=月计数 1) =====
  await db.query('DELETE FROM user_subscriptions WHERE user_id IN ($1,$2)', [UID_FREE, UID_VIP])
  await db.query(`UPDATE site_config SET value = jsonb_set(value, '{enabled}', 'false'::jsonb) WHERE key='billing_config'`)
  await db.query('DELETE FROM rooms WHERE id = $1', [ROOM_ID])
  await db.query(
    `INSERT INTO rooms (id, name, description, style, host_id, max_musicians, server_port, is_private, password, room_code, proficiency, status)
     VALUES ($1, '剧本C测试房', '', '', $2, 5, 19990, false, NULL, $3, 'mf', 'active')`,
    [ROOM_ID, UID_FREE, ROOM_CODE]
  )
  await db.query('DELETE FROM notices WHERE user_id IN ($1,$2)', [UID_FREE, UID_VIP])
  await db.query(
    `INSERT INTO notices (id, user_id, nickname, type, title, body, city, style, bg_index, expire_at, status)
     VALUES (990000000000301, $1, 'billing-test-free', 'offline', '占位', '占位', '其他', '未分类', 1, NOW() - interval '1 day', 'active')`,
    [UID_FREE]
  )

  console.log('【幕1】闸关(限时免费)·免费用户·基线=公测期行为零变化')
  const c1 = await createRoom(UID_FREE, 'billing-test-free')
  check('建房·闸关 → 不被权益拦(200)', notPlanBlock(c1), `status=${c1.status} body=${JSON.stringify(c1.body)}`)
  if (c1.body?.ok) await db.query('DELETE FROM rooms WHERE id = $1', [c1.body.room.id]) // API 建的房即清(连带 member 由幕间清)
  await db.query('DELETE FROM room_members WHERE user_id IN ($1,$2)', [UID_FREE, UID_VIP])
  const j1 = await join(UID_FREE, 'billing-test-free', 'musician')
  check('进房乐手·闸关 → 200', j1.status === 200 && j1.body?.ok, `status=${j1.status} body=${JSON.stringify(j1.body)}`)
  const s1 = await switchRole(UID_FREE, 'billing-test-free', 'listener')
  check('切听众·闸关 → 200', s1.body?.ok, `body=${JSON.stringify(s1.body)}`)
  const n1 = await postNotice(UID_FREE, 'billing-test-free')
  check('公告·闸关(月计数已1) → B门短路放行(≠403 PLAN_REQUIRED)', notPlanBlock(n1), `status=${n1.status} body=${JSON.stringify(n1.body)}`)
  await db.query(`DELETE FROM notices WHERE user_id IN ($1,$2) AND id <> 990000000000301`, [UID_FREE, UID_VIP])
  await db.query('DELETE FROM room_members WHERE user_id IN ($1,$2)', [UID_FREE, UID_VIP])

  console.log('【幕2】闸开·免费用户(等 61s 双缓存过期)')
  await db.query(`UPDATE site_config SET value = jsonb_set(value, '{enabled}', 'true'::jsonb) WHERE key='billing_config'`)
  await sleep(61000)
  const c2 = await createRoom(UID_FREE, 'billing-test-free')
  check('建房·闸开·免费 → 403 PLAN_REQUIRED', isPlanBlock(c2), `status=${c2.status} body=${JSON.stringify(c2.body)}`)
  const j2 = await join(UID_FREE, 'billing-test-free', 'musician')
  check('进房乐手·闸开·免费 → 403 PLAN_REQUIRED', isPlanBlock(j2), `status=${j2.status} body=${JSON.stringify(j2.body)}`)
  // 切乐手: 先 SQL 造 listener 成员(绕过 join), 断言拦截且角色未被改动
  await db.query(`INSERT INTO room_members (room_id, user_id, nickname, role) VALUES ($1, $2, 'billing-test-free', 'listener')`, [ROOM_ID, UID_FREE])
  const s2 = await switchRole(UID_FREE, 'billing-test-free', 'musician')
  check('切乐手·闸开·免费 → 403 PLAN_REQUIRED', isPlanBlock(s2), `status=${s2.status} body=${JSON.stringify(s2.body)}`)
  const roleAfter = await db.query('SELECT role FROM room_members WHERE room_id = $1 AND user_id = $2', [ROOM_ID, UID_FREE])
  check('切乐手被拦后角色仍=listener(UPDATE 未执行)', roleAfter.rows[0]?.role === 'listener', `role=${roleAfter.rows[0]?.role}`)
  const n2 = await postNotice(UID_FREE, 'billing-test-free')
  check('公告·闸开·免费·月计数1 → 403 PLAN_REQUIRED', isPlanBlock(n2), `status=${n2.status} body=${JSON.stringify(n2.body)}`)
  check('公告拦截文案=⑤定稿逐字', n2.body?.msg === '本月免费公告额度(1条)已用完，请升级付费会员。', `msg=${n2.body?.msg}`)
  await db.query('DELETE FROM notices WHERE id = 990000000000301') // 清月计数 → 测额度内放行
  const n3 = await postNotice(UID_FREE, 'billing-test-free')
  check('公告·闸开·免费·月计数0 → 额度内放行(≠403 PLAN_REQUIRED)', notPlanBlock(n3), `status=${n3.status} body=${JSON.stringify(n3.body)}`)
  await db.query('DELETE FROM notices WHERE user_id = $1', [UID_FREE])
  await db.query('DELETE FROM room_members WHERE user_id IN ($1,$2)', [UID_FREE, UID_VIP])

  console.log('【幕3】闸开·VIP(插订阅行·等 61s)')
  await db.query(
    `INSERT INTO user_subscriptions (id, user_id, plan, status, period_start, period_end, source)
     VALUES (990000000000101, $1, 'vip', 'active', NOW(), NOW() + interval '30 days', 'purchase')`,
    [UID_VIP]
  )
  await sleep(61000)
  const c3 = await createRoom(UID_VIP, 'billing-test-vip')
  check('建房·闸开·VIP → 不拦', notPlanBlock(c3), `status=${c3.status} body=${JSON.stringify(c3.body)}`)
  if (c3.body?.ok) await db.query('DELETE FROM rooms WHERE id = $1', [c3.body.room.id])
  await db.query('DELETE FROM room_members WHERE user_id = $1', [UID_VIP])
  const j3 = await join(UID_VIP, 'billing-test-vip', 'musician')
  check('进房乐手·闸开·VIP → 200', j3.status === 200 && j3.body?.ok, `status=${j3.status}`)
  const s3 = await switchRole(UID_VIP, 'billing-test-vip', 'musician')
  check('切乐手·闸开·VIP → 200', s3.body?.ok, `body=${JSON.stringify(s3.body)}`)
  // 公告: 预插 2 条本月(超免费额度) → VIP 不限量
  for (let i = 0; i < 2; i++) {
    await db.query(
      `INSERT INTO notices (id, user_id, nickname, type, title, body, city, style, bg_index, expire_at, status)
       VALUES ($1, $2, 'billing-test-vip', 'offline', '占位', '占位', '其他', '未分类', 1, NOW() - interval '1 day', 'active')`,
      [990000000000302 + i, UID_VIP]
    )
  }
  const n4 = await postNotice(UID_VIP, 'billing-test-vip')
  check('公告·闸开·VIP·月计数2 → 不限量放行(≠403)', notPlanBlock(n4), `status=${n4.status} body=${JSON.stringify(n4.body)}`)
  await db.query('DELETE FROM notices WHERE user_id = $1', [UID_VIP])
  await db.query('DELETE FROM room_members WHERE user_id IN ($1,$2)', [UID_FREE, UID_VIP])

  console.log('【幕4】闸开·过期订阅(=免费语义·等 61s)')
  await db.query(`UPDATE user_subscriptions SET period_end = NOW() - interval '1 day' WHERE user_id = $1`, [UID_VIP])
  await sleep(61000)
  const j4 = await join(UID_VIP, 'billing-test-vip', 'musician')
  check('进房乐手·闸开·过期订阅 → 403 PLAN_REQUIRED', isPlanBlock(j4), `status=${j4.status} body=${JSON.stringify(j4.body)}`)
  const c4 = await createRoom(UID_VIP, 'billing-test-vip')
  check('建房·闸开·过期订阅 → 403 PLAN_REQUIRED', isPlanBlock(c4), `status=${c4.status}`)

  console.log('【幕5】闸开·refunded(=免费语义·等 61s)')
  await db.query(`UPDATE user_subscriptions SET period_end = NOW() + interval '30 days', status = 'refunded' WHERE user_id = $1`, [UID_VIP])
  await sleep(61000)
  const j5 = await join(UID_VIP, 'billing-test-vip', 'musician')
  check('进房乐手·闸开·refunded → 403 PLAN_REQUIRED', isPlanBlock(j5), `status=${j5.status}`)

  // ===== 收口: 复位清场(测试房/成员/公告/订阅全清, 闸回关; 990 测试用户留库下场复用) =====
  await db.query(`UPDATE site_config SET value = jsonb_set(value, '{enabled}', 'false'::jsonb) WHERE key='billing_config'`)
  await db.query('DELETE FROM user_subscriptions WHERE user_id IN ($1,$2)', [UID_FREE, UID_VIP])
  await db.query('DELETE FROM room_members WHERE room_id = $1', [ROOM_ID])
  await db.query('DELETE FROM room_visits WHERE user_id IN ($1,$2)', [UID_FREE, UID_VIP]) // 按 user 清(API 建房/进房的 visit 段一并覆盖)
  await db.query('DELETE FROM rooms WHERE id = $1', [ROOM_ID])
  await db.query('DELETE FROM notices WHERE user_id IN ($1,$2)', [UID_FREE, UID_VIP])
  await db.query('DELETE FROM moderation_logs WHERE user_id IN ($1,$2)', [UID_FREE, UID_VIP])
  await db.query('DELETE FROM room_members WHERE user_id IN ($1,$2)', [UID_FREE, UID_VIP])
  await db.end()

  console.log(`\n===== 剧本C 收口: ${pass} 绿 / ${fail} 红 =====`)
  process.exit(fail ? 1 : 0)
}
main().catch((e) => { console.error('剧本异常:', e); process.exit(2) })
