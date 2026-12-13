#!/usr/bin/env node
/* 1213 四道闸④·服务端终审 E2E 矩阵(真琴校准夜实弹跑点=生产;需欢哥在场——房内真人录音是第一动作)
 *
 * 用法:
 *   node test-publish-gates.js <ROOM_CODE> <SESSION_ID> <TOKEN> <TRACK_IDS_CSV> [BASE_URL]
 *   例: node test-publish-gates.js ABCD12 1234567890 'eyJ...' '111,222' https://app.jamonyapp.com
 *
 * 前置:
 *   - 欢哥在房内(musician)、目标 session 已停录且至少一条授权人类轨
 *   - 持锁态: 欢哥客户端点「去发表」即持锁(publish 4571 硬闸=提交人须持锁人;负路径不消耗锁,可连跑)
 *   - TOKEN = 发表人 JWT(铸真人 token 必带 ver:<users.token_version>, 1205 判例;鉴权走 jamony_token cookie 非 Bearer, 1213 实证)
 *   - TRACK_IDS_CSV = 该 session 全部授权人类轨 id(服务端权威集合对齐要求恰好覆盖;查法:
 *     sudo -u postgres psql jamony -tAc "SELECT id FROM session_tracks WHERE session_id=<SID> AND allow_use AND NOT is_system")
 *
 * 矩阵(全部负路径,不消耗 session——发表成功的正路径由欢哥真机走完整客户端链):
 *   A1 选区 59s        → 期望 DURATION_SHORT (时长硬闸,判定权重最高)
 *   A2 选区 60s+拉没轨  → 期望 FADER_LOW     (60s 边界放行=时长闸过,参数域接棒;若回 DURATION_SHORT=边界 bug)
 *   B1 全曲+全轨0.001  → 期望 FADER_LOW     (全曲缺省路径,推子维度)
 *   B2 全曲+master0.001→ 期望 FADER_LOW     (总线维度,欢哥1126拍板 master 入算)
 *   C0 缺 mix_params   → 期望 400 请升级客户端 (既有闸4回归,新代码不破旧拦截)
 *   每案后 delay 300ms;A2/B1/B2 用低电平组合=负路径,不产生 works 行,session 保留 authorizing
 *
 * 校准数据: 全部跑完后 energy_audit 已自动留档每轨 value_db(文件RMS)/effective_db(有效电平)——
 *   SELECT gate, value_db, effective_db, detail FROM energy_audit WHERE session_id=<SID> ORDER BY created_at;
 *   欢哥稀疏演奏(三角铁/轻扫)的实测分布摆桌 → 拍 -50 还是 -55(admin 参数页改,5 分钟内生效)
 */
const [ROOM, SID, TOKEN, TRACKS_CSV, BASE] = process.argv.slice(2)
if (!ROOM || !SID || !TOKEN || !TRACKS_CSV) {
  console.error('用法: node test-publish-gates.js <ROOM_CODE> <SESSION_ID> <TOKEN> <TRACK_IDS_CSV> [BASE_URL]')
  process.exit(1)
}
const base = BASE || 'https://app.jamonyapp.com'
const trackIds = TRACKS_CSV.split(',').map(s => Number(s.trim())).filter(Number.isFinite)

const mixParams = (gains, master, range) => JSON.stringify({
  version: 1, master,
  tracks: trackIds.map(id => ({ track_id: id, gain: gains, pan: 0 })),
  ...(range ? { range } : {}),
  rendered_at: new Date().toISOString(),
})

async function publish(mp, label, expect) {
  const fd = new FormData()
  fd.append('mix_params', mp)
  fd.append('title', '闸④E2E(勿发)')
  fd.append('style', '布鲁斯')
  fd.append('copyright', '原创')
  fd.append('agreed', 'true')
  const r = await fetch(`${base}/api/rooms/${ROOM}/sessions/${SID}/publish`, {
    method: 'POST', headers: { Cookie: `jamony_token=${TOKEN}` }, body: fd,
  })
  const j = await r.json().catch(() => ({}))
  const verdict = (expect === 'FADER_LOW' && j.code === 'FADER_LOW') ||
    (expect === 'DURATION_SHORT' && j.code === 'DURATION_SHORT') ||
    (expect === 'UPGRADE' && /升级/.test(j.msg || '')) ? '✅' : '❌'
  console.log(`${verdict} ${label} → ${r.status} code=${j.code || '-'} msg=${(j.msg || '').slice(0, 50)}`)
}

const sleep = ms => new Promise(r => setTimeout(r, ms))
;(async () => {
  console.log(`E2E 矩阵: 房${ROOM} session ${SID} 轨[${trackIds.join(',')}] → ${base}`)
  await publish(mixParams(1, 1, { a: 0, b: 59 }), 'A1 选区59s(时长闸)', 'DURATION_SHORT'); await sleep(300)
  await publish(mixParams(0.001, 1, { a: 0, b: 60 }), 'A2 选区60s+拉没(边界+参数域)', 'FADER_LOW'); await sleep(300)
  await publish(mixParams(0.001, 1), 'B1 全曲+全轨0.001(全曲路径)', 'FADER_LOW'); await sleep(300)
  await publish(mixParams(1, 0.001), 'B2 全曲+master0.001(总线维度)', 'FADER_LOW'); await sleep(300)
  await publish('undefined-missing', 'C0 缺mix_params(闸4回归)', 'UPGRADE')
  console.log('\n毕。校准数据: psql 查 energy_audit session_id=' + SID + '(value_db=文件RMS/effective_db=有效电平)')
})().catch(e => { console.error('矩阵中断:', e.message); process.exit(1) })
