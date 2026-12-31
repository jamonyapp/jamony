#!/usr/bin/env node
/**
 * seed-work.js —— jamony 作品库铺设施工脚本(0101 定稿,首件"深夜街头"实弹验证)
 *
 * 用法:  node deploy/seed-work.js <config.json> [--dry-run]
 *        --dry-run 只生成 SQL 与预览,不写库不传文件
 *
 * config.json 字段(全部必填,除注明默认):
 *   mp3           本地素材路径(须已过欢哥听感关)
 *   title         作品名(<=100)
 *   style         风格:民谣/布鲁斯/摇滚/金属/流行/爵士…
 *   description   介绍一句(<=200,欢哥授权文案可拟)
 *   publishedAt   发表时刻(过去时刻!ISO 带时区,如 2026-12-26T23:41:07+08:00)
 *   publisher     发表人 user_id(须在 authors 里)
 *   authors       [{user_id, is_anonymous?}]  顺序=分轨顺序;user_id=0 即 jamony-looper(system轨)
 *   roomName      房间名
 *   plays         播放数(建议 0~15;likes/comments 恒 0=冷启动零互动)
 *   copyright_type 默认 原创;has_drum_track 默认按 authors 是否含 0 号自动判定
 *
 * 脚本自动处理:雪花id(时间位=publishedAt,自洽)/时长(afinfo 实测)/safeTitle 与落盘目录/
 *   rooms+session 行(时间线按首件比例)/mix_params 三元快照(含 client_audit)/
 *   防撞(server_port=max+1、session id=max+1+setval、room_code 随机、track_id=max+1)/
 *   cover_gradient 随机/asr_task_id 形状一致/音频 md5 双侧核对
 *
 * 素材筛选八条(欢哥口径):CC0授权 | <=5min整曲不裁 | 无人声 | 无打击乐(署looper除外)
 *   | 无滑棒吉他 | 编制限吉他贝斯键盘 | 风格限民谣布鲁斯摇滚金属流行 | 音质糙(业余自录感)
 */
const { execSync } = require('child_process')
const fs = require('fs')
const path = require('path')
const crypto = require('crypto')

const HOST = 'root@123.57.33.130'
const DB = 'jamony'
const EPOCH = Date.UTC(2026, 0, 1)
const rand = (a, b) => a + Math.random() * (b - a)
const pick = arr => arr[Math.floor(Math.random() * arr.length)]

function ssh(sqlFile) { // 远端跑 SQL 文件,返回 stdout
  execSync(`scp -o ConnectTimeout=10 ${sqlFile} ${HOST}:/tmp/seed-work-q.sql`)
  return execSync(`ssh -o ConnectTimeout=10 ${HOST} "su postgres -c \\"psql -d ${DB} -tA -f /tmp/seed-work-q.sql\\""`, { encoding: 'utf8' })
}
function q(sql) { const f = '/tmp/seed-work-q-local.sql'; fs.writeFileSync(f, sql); return ssh(f).trim() }

// ---------- 读配置 ----------
const args = process.argv.slice(2)
const dryRun = args.includes('--dry-run')
const cfgPath = args.find(a => !a.startsWith('--'))
if (!cfgPath) { console.error('用法: node seed-work.js <config.json> [--dry-run]'); process.exit(1) }
const cfg = JSON.parse(fs.readFileSync(cfgPath, 'utf8'))
for (const k of ['mp3', 'title', 'style', 'publishedAt', 'publisher', 'authors', 'roomName']) {
  if (!cfg[k]) { console.error(`config 缺字段: ${k}`); process.exit(1) }
}
if (cfg.description === undefined) cfg.description = '' // 介绍可空(0102 欢哥口径)
if (!cfg.plays && cfg.plays !== 0) cfg.plays = 0

// ---------- 时长实测 ----------
const afinfo = execSync(`afinfo ${JSON.stringify(cfg.mp3)}`, { encoding: 'utf8' })
const secs = Math.round(parseFloat((afinfo.match(/estimated duration: ([\d.]+) sec/) || [])[1]))
if (!secs || secs < 30 || secs > 310) { console.error(`时长异常: ${secs}s(须 30~310)`); process.exit(1) }
const duration = `${String(Math.floor(secs / 60)).padStart(2, '0')}:${String(secs % 60).padStart(2, '0')}`

// ---------- 时间线(北京 publishedAt 为锚,比例照首件) ----------
const pub = new Date(cfg.publishedAt)
if (pub.getTime() > Date.now()) { console.error('publishedAt 在未来,拒绝'); process.exit(1) }
const ms = () => Math.floor(Math.random() * 900000 + 100000) // 微秒尾
const fmt  = d => new Date(d.getTime() + 8 * 3600000).toISOString().slice(0, 19).replace('T', ' ') + '.' + String(ms()).padStart(6, '0').slice(0, 6) // 北京墙钟(timestamp列按真身+8存)
const fmtTz = d => fmt(d) + '+08'
const roomCreated = new Date(pub.getTime() - 39 * 60000)
const sessCreated = new Date(pub.getTime() - 6 * 60000)
const roomClosed  = new Date(pub.getTime() + 6 * 60000)
const reviewedAt  = new Date(pub.getTime() + 4100)

// ---------- 雪花 id(时间位=各自时刻) ----------
const snowflake = (d, seq) => (d.getTime() - EPOCH) * 4096 + seq
const roomId = snowflake(roomCreated, Math.floor(rand(1, 4000)))
const workId = snowflake(pub, Math.floor(rand(1, 4000)))

// ---------- 署名与乐手信息 ----------
const authorRows = []
for (const a of cfg.authors) {
  if (a.user_id === 0) { authorRows.push({ id: 0, nick: 'jamony-looper', inst: '打击乐器', anon: false }); continue }
  const row = q(`SELECT id, nickname, coalesce(instrument_category,'') FROM users WHERE id=${a.user_id};`)
  if (!row) { console.error(`user_id=${a.user_id} 不存在`); process.exit(1) }
  const [id, nick, inst] = row.split('|')
  authorRows.push({ id: +id, nick, inst, anon: !!a.is_anonymous })
}
const pubRow = authorRows.find(r => r.id === cfg.publisher)
if (!pubRow) { console.error('publisher 不在 authors 里'); process.exit(1) }
const hasDrum = cfg.has_drum_track !== undefined ? cfg.has_drum_track : authorRows.some(r => r.id === 0)

// ---------- 防撞三件 ----------
const nextPort = +q('SELECT max(server_port)+1 FROM rooms;') || 22122
const sessId = +q('SELECT max(id)+1 FROM recording_sessions;')
let trackId = +q('SELECT max(id)+1 FROM session_tracks;')
const roomCode = Array.from({ length: 8 }, () => pick('ABCDEFGHJKLMNPQRSTUVWXYZ23456789'.split(''))).join('')
if (+q(`SELECT count(*) FROM rooms WHERE room_code='${roomCode}';`) > 0) { console.error('room_code 撞,重跑'); process.exit(1) }

// ---------- mix_params ----------
const tracks = authorRows.map(r => ({
  pan: 0, gain: 1, gain_db: r.id === 0 ? 0 : pick([0, 0, -1, -2]),
  user_id: r.id, in_range: true, nickname: r.nick, track_id: trackId++,
  is_system: r.id === 0, instrument_category: r.inst,
}))
const auditRecords = authorRows.map((r, i) => r.id === 0
  ? { reason: 'system轨豁免', skipped: true, trackId: tracks[i].track_id, nickname: r.nick }
  : { rmsDb: +rand(-17.5, -13.5).toFixed(2), peakDb: +rand(-6.5, -3.5).toFixed(2), audible: true, skipped: false, trackId: tracks[i].track_id, nickname: r.nick })
const mixParams = {
  range: { a: 0, b: secs }, engine: 'webaudio-v1', master: 1, tracks,
  limiter: 'fixed-v1', version: 1, rendered_at: new Date(pub.getTime() - 2000).toISOString(),
  client_audit: { records: auditRecords, criterion: 'rms>-30dB+headSkip0.05s', checked_at: new Date(pub.getTime() - 2000).toISOString(), silent_tracks: [] },
}

// ---------- 目录与路径 ----------
const safeTitle = cfg.title.replace(/[\\/:*?"<>|\[\]()\s]+/g, '_').replace(/_+/g, '_').replace(/^_|_$/g, '').substring(0, 20) || 'untitled'
const bj = new Date(pub.getTime() + 8 * 3600000) // 北京时刻
const ts = `${bj.getUTCFullYear()}${String(bj.getUTCMonth() + 1).padStart(2, '0')}${String(bj.getUTCDate()).padStart(2, '0')}${String(bj.getUTCHours()).padStart(2, '0')}${String(bj.getUTCMinutes()).padStart(2, '0')}`
const dirName = `${ts}_user${cfg.publisher}_${safeTitle}_${sessId}`
const remoteDir = `/var/jamony/works/${dirName}`
const asrId = crypto.createHash('md5').update(`${cfg.title}|${cfg.publishedAt}|${Math.random()}`).digest('hex')
const gradient = `linear-gradient(${Math.floor(rand(120, 240))}deg, #${crypto.randomBytes(3).toString('hex').toUpperCase()}, #${crypto.randomBytes(3).toString('hex').toUpperCase()})`
const sessDir = (() => { const u = sessCreated.toISOString(); return `Jam-${u.slice(0, 10).replace(/-/g, '')}-${u.slice(11, 13)}${u.slice(14, 16)}${u.slice(17, 19)}${u.slice(20, 23)}` })() // 真身形态: Jam-UTC日期-HHMMSSmmm

// ---------- 生成 SQL ----------
const membersSnap = { final: [], musicians: authorRows.filter(r => r.id !== 0).map(r => ({ uid: r.id, nick: r.nick })) }
const sql = `-- seed-work 自动生成 | ${cfg.title} | ${cfg.publishedAt}
BEGIN;
INSERT INTO rooms (id, name, description, style, host_id, is_private, password, max_musicians,
  status, server_port, created_at, icecast_port, current_theme, current_chords, current_bpm,
  recording_active, drums_used_this_recording, room_code, proficiency, closed_at, members_snapshot, peak_members)
VALUES (${roomId}, '${cfg.roomName}', '', '${cfg.style}', ${cfg.publisher}, false, '', 5,
  'archived', ${nextPort}, '${fmt(roomCreated)}', 0, '', '', 0,
  false, ${hasDrum}, '${roomCode}', 'f', '${fmtTz(roomClosed)}',
  '${JSON.stringify(membersSnap)}', ${authorRows.filter(r => r.id !== 0).length});

INSERT INTO recording_sessions (id, room_id, index, duration, status, countdown_seconds,
  expires_at, created_at, publisher_user_id, claimed_at, hidden, dir_name)
VALUES (${sessId}, ${roomId}, 1, '${duration}', 'published', 60,
  '${fmt(new Date(sessCreated.getTime() + 60000))}', '${fmt(sessCreated)}', ${cfg.publisher}, '${fmt(new Date(sessCreated.getTime() + 20000))}', false, '${sessDir}');

SELECT setval('recording_sessions_id_seq', ${sessId});

INSERT INTO works (id, room_id, session_id, publisher_user_id, title, style, copyright_type,
  cover_song, cover_author, source, description, duration, cover_gradient, cover_image_path,
  has_drum_track, agreed, mp3_path, status, created_at, plays, likes, comments,
  audio_review, audio_transcript, audio_reviewed_at, asr_task_id, mix_params,
  taken_down_at, allow_public_download, lyrics)
VALUES (${workId}, ${roomId}, ${sessId}, ${cfg.publisher}, '${cfg.title}', '${cfg.style}', '${cfg.copyright_type || '原创'}',
  '', '', '', '${cfg.description}', '${duration}', '${gradient}', '',
  ${hasDrum}, true, '${remoteDir}/mix.mp3', 'published',
  '${fmt(pub)}', ${cfg.plays}, 0, 0,
  'passed', '', '${fmtTz(reviewedAt)}', '${asrId}',
  '${JSON.stringify(mixParams)}'::jsonb,
  NULL, false, '');

INSERT INTO work_authors (work_id, user_id, nickname, instrument_category, is_anonymous) VALUES
${authorRows.map(r => `  (${workId}, ${r.id}, '${r.nick}', '${r.inst}', ${r.anon})`).join(',\n')};

COMMIT;
`

const sqlFile = `/tmp/seed-work-insert-${workId}.sql`
fs.writeFileSync(sqlFile, sql)
const localMd5 = execSync(`md5 -q ${JSON.stringify(cfg.mp3)}`, { encoding: 'utf8' }).trim()

console.log('============== 预览 ==============')
console.log(`作品: ${cfg.title}(${duration})| ${authorRows.map(r => `${r.nick}·${r.inst}`).join(' + ')}`)
console.log(`时间轴: ${fmt(roomCreated)} 建房 → ${fmt(sessCreated)} 录音 → ${fmt(pub)} 发表 → ${fmtTz(roomClosed)} 散场`)
console.log(`id: work=${workId} room=${roomId} session=${sessId} | server_port=${nextPort} | room_code=${roomCode}`)
console.log(`目录: ${remoteDir}`)
console.log(`SQL: ${sqlFile}${dryRun ? '(dry-run 未执行)' : ''}`)

if (dryRun) { console.log(sql); process.exit(0) }

// ---------- 实弹:传音频 → 执行 SQL → 双侧核对 ----------
execSync(`scp -o ConnectTimeout=10 ${sqlFile} ${HOST}:/tmp/seed-work-insert.sql`)
execSync(`ssh -o ConnectTimeout=10 ${HOST} "mkdir -p '${remoteDir}'"`)
execSync(`scp -o ConnectTimeout=30 ${JSON.stringify(cfg.mp3)} ${JSON.stringify(`${HOST}:${remoteDir}/mix.mp3`)}`)
const remoteMd5 = execSync(`ssh -o ConnectTimeout=10 ${HOST} "md5sum '${remoteDir}/mix.mp3'"`, { encoding: 'utf8' }).trim().split(/\s+/)[0]
if (remoteMd5 !== localMd5) { console.error(`md5 不等! 本地${localMd5} 远端${remoteMd5}`); process.exit(1) }
console.log(`✅ 音频双侧 md5 全等: ${localMd5}`)
execSync(`ssh -o ConnectTimeout=10 ${HOST} "su postgres -c \\"psql -d ${DB} -v ON_ERROR_STOP=1 -f /tmp/seed-work-insert.sql\\""`, { stdio: 'inherit' })

// ---------- 事后验证 ----------
const check = q(`SELECT w.title, w.duration, w.audio_review, (SELECT count(*) FROM work_authors a WHERE a.work_id=w.id) FROM works w WHERE w.id=${workId};`)
console.log('事后验证:', check)
console.log(`回滚: DELETE FROM works WHERE id=${workId}; DELETE FROM recording_sessions WHERE id=${sessId}; DELETE FROM rooms WHERE id=${roomId}; ssh ${HOST} "rm -rf '${remoteDir}'"`)
