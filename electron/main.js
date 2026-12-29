const { app, BrowserWindow, ipcMain, session, dialog, net, Menu, shell, Tray, nativeImage } = require('electron')
const path = require('path')
const fs = require('fs')
const os = require('os')
const { spawn, execFile } = require('child_process') // 1112 P1: execSync 退役(从未用过且会卡UI),换 execFile 异步
const nodeNet = require('net') // jamony 1121 P1 Win: Node 原生 net(electron 的 net 名已被占;Win 分支 TCP 探活用)
const { Readable } = require('stream') // 1209 更新下载改流式(Readable.fromWeb 喂进度条)

// jamony 10-07: jamsoul 音质档自动迁移（NORMAL→HIGH）
// 旧版默认 NORMAL(1) 对密集素材出 Opus 编码伪影（欢哥单变量实验定罪）；INI 里写死的旧值会压过
// 新二进制的默认值 → 调起 jamsoul 前若读到 1（旧默认、用户从未主动改过的特征值）就改写为 2。
// 只在 spawn 前执行（此刻 jamsoul 必不在跑），天然避开 QSettings 退出回写的竞态；改完=2 后永不再碰。
function migrateJamsoulAudioQuality() {
  try {
    const iniPath = process.platform === 'win32'
      ? path.join(process.env.APPDATA || '', 'jamsoul', 'jamsoul.ini')
      : path.join(os.homedir(), '.config', 'jamsoul', 'jamsoul.ini')
    if (!fs.existsSync(iniPath)) return
    const raw = fs.readFileSync(iniPath, 'utf8')
    if (raw.includes('<audioquality>1</audioquality>')) {
      fs.writeFileSync(iniPath, raw.replace('<audioquality>1</audioquality>', '<audioquality>2</audioquality>'))
      console.log('[jamony] jamsoul 音质档已迁移 NORMAL→HIGH:', iniPath)
    }
  } catch (e) { console.log('[jamony] 音质迁移跳过:', e.message) }
}

// jamony 1112 P1/P1.1(VPN韧性): spawn 前识别物理网卡,让 jamsoul 绑定它(--bind-if)——
// 音频包永远从物理门出、源地址恒定,VPN 开关不再引发服务器侧"分轨闪换"(P0 已根除死症,此为残病根修)。
// 哲学=拿不准永远不绑:漏绑=回到 P0 行为(顶多闪换),错绑=大病死。一切识别/预检失败→null。
// 全异步(execFile),绝不阻塞主进程;每次 spawn 现识别不缓存(网络态会变,且低频低成本)。
// P1.1(1112夜·欢哥实测开VPN进房触发): 全局默认路由被隧道劫持成 utun 时第一候选失效——
// 兜底扫 en* 物理网卡问 scoped 路由(隧道劫持的是全局表,劫持不了每网卡自己的网关),候选必过预检才绑。

// (helper) 探针:curl 绑定该接口打 http://<serverIp>/api/ping(EIP:80 直连+Host 头,实测 15ms;
// 探针 IP 用 P0 下发的真实 IP,零硬编码)。200=物理路径真能到服务器;失败/超时=不通,不绑保命
function probeInterface(ifName, serverIp) {
  return new Promise((resolve) => {
    execFile('/usr/bin/curl', ['--interface', ifName, '--connect-timeout', '2', '-s', '-o', '/dev/null',
      '-w', '%{http_code}', '-H', 'Host: app.jamonyapp.com', `http://${serverIp}/api/ping`],
      { timeout: 4000 }, (err, out) => resolve(!err && !!out && out.trim() === '200'))
  })
}

// (helper) 该接口是否自有网关(macOS scoped 默认路由;⭐语法已实弹验证: en0=exit0有gateway / en99=bad interface name)
function hasScopedDefault(ifName) {
  return new Promise((resolve) => {
    execFile('/sbin/route', ['-n', 'get', '-ifscope', ifName, 'default'], { timeout: 3000 },
      (err, stdout) => resolve(!err && /interface:/.test(stdout || '')))
  })
}

// ===== 1222 网线优先(欢哥产品定稿):物理介质质量是客观的(铜线确定性 vs 无线空口抖动),官网/FAQ 既已
// 「强烈建议使用网线」,代码就该把音频放网线上——A 场景(系统 WiFi 优先+网线在)盲从系统设置=亲手绑上抖动空口。
// 识别永不写死 en 编号:按硬件端口类型认(Mac)/ifType 枚举认(Win);候选序=有线在前 WiFi 殿后;
// 逐候选 scoped 网关筛+真探活,首通即绑,全败=不绑保命(P0 行为)。探活即闸门,天然覆盖全部边界场景
// (WiFi-only=有线空集顺位绑WiFi / 网线断路=探活失败顺位落WiFi / 网线只插一头=无IP不进候选)——零特判零熵增。

// (helper·1222) macOS 网卡分类表:一次解析 networksetup 服务清单(清单含未连接的服务,与在否无关)
// → { wifiSet: Set<en*>, orderedEn: [en*按服务序] }。Wi-Fi/AirPort=OS 固定服务名=无线类;
// 其余 en*(Ethernet/AX88179A USB 网卡/雷雳网卡…)=有线类。解析失败=null→回退枚举序(不比现状差)
async function macNicClasses() {
  const out = await new Promise((resolve) => {
    execFile('/usr/sbin/networksetup', ['-listnetworkserviceorder'], { timeout: 3000 }, (err, stdout) => resolve(err ? null : stdout))
  })
  if (!out) return null
  const wifiSet = new Set()
  const orderedEn = []
  const re = /\(Hardware Port:\s*([^,)]+),\s*Device:\s*(en\d+)\)/g
  let m
  while ((m = re.exec(out)) !== null) {
    if (/^(Wi-Fi|AirPort)$/i.test(m[1].trim())) wifiSet.add(m[2])
    orderedEn.push(m[2])
  }
  return orderedEn.length ? { wifiSet, orderedEn } : null
}

// (helper·1222) 候选序(网线优先):[有线类(服务序)…, WiFi 类(服务序)…, 服务清单外的 en*…殿后]
// 只收有 IPv4 的 en*(网线只插电脑头一端=无 DHCP 无 IP=根本不进候选)
function orderedNicCandidates(ifaces, classes) {
  const hasIp = (n) => (ifaces[n] || []).some(a => a && (a.family === 'IPv4' || a.family === 4) && !a.internal)
  const enIfs = Object.keys(ifaces).filter(n => /^en\d+$/.test(n) && hasIp(n))
  if (!classes) return { cands: enIfs, wifiSet: new Set(), wiredStrict: [] }
  const inEn = (n) => enIfs.includes(n)
  const wired = classes.orderedEn.filter(n => !classes.wifiSet.has(n) && inEn(n))
  const wifi = classes.orderedEn.filter(n => classes.wifiSet.has(n) && inEn(n))
  const known = new Set([...wired, ...wifi])
  const rest = enIfs.filter(n => !known.has(n))
  return { cands: [...wired, ...wifi, ...rest], wifiSet: classes.wifiSet, wiredStrict: wired }
}

// ===== jamony 1121 P1 Win 分支(与 Mac 同哲学:拿不准永远不绑;漏绑=P0 行为,错绑=大病死) =====
// Win 虚拟适配器名册(Hyper-V/WSL/Clash/TAP/ZeroTier/Tailscale/WireGuard/VMware/蓝牙/虚拟/本地连接*;
// 中文系统本地化名一并入册;「本地连接*」带星的是虚拟,不带星的物理老名不在册)
const WIN_VIRTUAL_IF = /^(vEthernet|Clash|TUN|TAP|ZeroTier|Tailscale|WireGuard|OpenVPN|Hyper-V|WSL|Loopback|VMware|Virtual|虚拟|蓝牙|本地连接\*)/i

// (helper·Win) UDP connect 探源:纯本地路由查询(UDP 的 connect 不发任何包),读 OS 当下为 serverIp 选定的源地址。
// TUN 在场=源落虚拟卡;TUN 不在场=源即物理卡(零探测快路的依据)。
function udpSourceIP(serverIp) {
  return new Promise((resolve) => {
    const dgram = require('dgram')
    const s = dgram.createSocket('udp4')
    const done = (v) => { try { s.close() } catch (e) {} resolve(v) }
    s.once('error', () => done(null))
    try { s.connect(53, serverIp, () => done((s.address() && s.address().address) || null)) } catch (e) { done(null) }
  })
}

// (helper·Win) TCP 探活:从指定源 IP 向 EIP:80 握手(Mac 版 curl --interface 探针的 Win 等价物;
// 握手成功=该物理路径真能到达服务器)。nginx 在 80 听(EIP+Host 头即 P0 探针同靶)。
function tcpProbeVia(localIp, serverIp) {
  return new Promise((resolve) => {
    const c = nodeNet.connect({ host: serverIp, port: 80, localAddress: localIp, timeout: 2500 })
    const fin = (v) => { c.destroy(); resolve(v) }
    c.once('connect', () => fin(true))
    c.once('error', () => fin(false))
    c.once('timeout', () => fin(false))
  })
}

// (helper·1222 Win) 分类+metric 表:一次 PowerShell——InterfaceType=IANA 稳定枚举(6=以太网/71=802.11),
// 与适配器名/厂商/系统语言无关(绕开「以太网/WLAN」本地化名陷阱);MediaType "802.11" 交叉验证。
// 1222夜家Win实弹补两刀:①MSFT_NetAdapter 无 ifType 属性,IANA 值在 InterfaceType(错读恒 null→有线全 unknown);
// ②中文系统管道输出 GBK,必须先设 OutputEncoding=UTF8,否则「以太网」名乱码与 networkInterfaces 匹配不上。
// 失败=null→全 unknown→回退枚举序(不比现状差)
async function winNicClasses() {
  const ps = "[Console]::OutputEncoding=[System.Text.Encoding]::UTF8; Get-NetAdapter | ForEach-Object { $ip = Get-NetIPInterface -InterfaceIndex $_.ifIndex -AddressFamily IPv4 -ErrorAction SilentlyContinue; [PSCustomObject]@{ n = $_.Name; t = $_.InterfaceType; mt = $_.MediaType; m = $ip.InterfaceMetric } } | ConvertTo-Json -Compress"
  const exe = path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe')
  const out = await new Promise((resolve) => {
    execFile(exe, ['-NoProfile', '-NonInteractive', '-Command', ps], { timeout: 6000 }, (err, stdout) => resolve(err || !stdout ? null : stdout.trim()))
  })
  if (!out) return null
  try {
    let j = JSON.parse(out)
    if (!Array.isArray(j)) j = [j]
    return j.filter(e => e && e.n)
  } catch (_) { return null }
}

async function identifyBindIfWin(serverIp) {
  const ifaces = os.networkInterfaces()
  const ipOf = (name) => (((ifaces[name] || []).find(a => (a.family === 'IPv4' || a.family === 4) && !a.internal) || {}).address)
  const classes = await winNicClasses()

  // 分类:71/802.11=无线,6=以太网,其余=unknown(保守,按旧序)
  const classOf = (name) => {
    const e = (classes || []).find(c => c.n === name)
    if (!e) return 'unknown'
    if (e.t === 71 || /802\.11/i.test(String(e.mt || ''))) return 'wifi'
    return e.t === 6 ? 'wired' : 'unknown'
  }
  const metricOf = (name) => {
    const e = (classes || []).find(c => c.n === name)
    return e && Number.isFinite(e.m) ? e.m : 1e9
  }

  // 候选池(非虚拟+有 IPv4),1222 网线优先序:有线(metric 升序=系统偏好)→WiFi(metric 升序)→unknown(枚举序)
  const pool = Object.keys(ifaces).filter(n => !WIN_VIRTUAL_IF.test(n) && ipOf(n))
  const wiredC = pool.filter(n => classOf(n) === 'wired').sort((a, b) => metricOf(a) - metricOf(b))
  const wifiC = pool.filter(n => classOf(n) === 'wifi').sort((a, b) => metricOf(a) - metricOf(b))
  const restC = pool.filter(n => classOf(n) === 'unknown')
  const cand = [...wiredC, ...wifiC, ...restC]

  // ① UDP connect 探源:纯本地路由查询(UDP 的 connect 不发任何包),读 OS 当下为 serverIp 选定的源地址。
  // TUN 在场=源落虚拟卡;TUN 不在场=源即物理卡(零探测快路的依据)。
  const srcIp = await udpSourceIP(serverIp)
  if (!srcIp) { console.log('[jamony] bind-if(win): 探源失败,不绑(P0 行为)'); return null }

  // ② 源 IP 反查接口名
  let srcIf = null
  for (const [name, addrs] of Object.entries(ifaces)) {
    if ((addrs || []).some(a => (a.family === 'IPv4' || a.family === 4) && !a.internal && a.address === srcIp)) { srcIf = name; break }
  }

  // ③ 快路:无劫持——源本来就落在物理卡上,直接绑(零探测,与 Mac 快路同型)。
  //    1222 例外闸:OS 选路=WiFi 但存在有线候选(A 场景:系统 WiFi 优先+网线在)→不盲从,进探活链选有线
  if (srcIf && !WIN_VIRTUAL_IF.test(srcIf)) {
    if (classOf(srcIf) !== 'wifi' || wiredC.length === 0) {
      console.log(`[jamony] bind-if(win): ${srcIf}(UDP探源=${srcIp},直接绑)`)
      return srcIf
    }
    console.log(`[jamony] bind-if(win): OS 选路=${srcIf}(WiFi)但存在有线候选,网线优先改道探活`)
  }

  // ④ 探活链:TUN 劫持中(源=虚拟卡)∥A 场景改道——按网线优先序逐个 TCP 探活,首通即绑
  console.log(`[jamony] bind-if(win): 候选序(网线优先)=[${cand.join(', ')}]`)
  for (const n of cand) {
    if (await tcpProbeVia(ipOf(n), serverIp)) {
      console.log(`[jamony] bind-if(win): ${n}(探活通过,绑)`)
      return n
    }
  }
  console.log('[jamony] bind-if(win): 无物理候选可通,不绑(P0 行为)')
  return null
}

async function identifyBindIf(serverIp) {
  if (process.platform === 'win32') return identifyBindIfWin(serverIp) // 1121 P1 Win 批(IP_UNICAST_IF+GetAdaptersAddresses)
  if (process.platform !== 'darwin') return null // Linux 等:暂不绑,随需再议
  const VIRTUAL_RE = /^(utun|lo\d|awdl|llw|bridge|anpi|ipsec|gif|stf|tap|tun|vlan)/
  const ifaces = os.networkInterfaces()
  const { cands, wifiSet, wiredStrict } = orderedNicCandidates(ifaces, await macNicClasses())

  // 默认路由接口(供快路判定)
  const routeOut = await new Promise((resolve) => {
    execFile('/sbin/route', ['-n', 'get', 'default'], { timeout: 3000 }, (err, stdout) => resolve(err ? '' : stdout))
  })
  const m = routeOut.match(/interface:\s*(\S+)/)
  const defaultIf = m ? m[1] : ''
  const defVirtual = !defaultIf || VIRTUAL_RE.test(defaultIf)
  const vpnPresent = Object.keys(ifaces).some(n => /^utun/.test(n))

  // 快路(零探测,1112 同型):默认路由=物理,且(有线/未分类 ∥ WiFi 但无有线候选=C 场景 WiFi-only)
  if (!defVirtual && !vpnPresent && cands.includes(defaultIf) &&
      (!wifiSet.has(defaultIf) || wiredStrict.length === 0)) {
    console.log(`[jamony] bind-if: ${defaultIf}(默认路由,无 VPN,直接绑)`)
    return defaultIf
  }

  // 探活链(1222 网线优先序):先 scoped 网关筛(毫秒级,无网关=到不了外网不浪费探活),再真探活,首通即绑。
  // 覆盖:VPN 开(默认路由被隧道接管)∥A 场景(系统 WiFi 优先但网线在)∥网线断路(探活失败自动顺位落 WiFi)
  console.log(`[jamony] bind-if: 默认路由=${defaultIf || '无'}${defVirtual ? '(被隧道接管)' : ''},候选序(网线优先)=[${cands.join(', ')}]`)
  for (const n of cands) {
    if (!await hasScopedDefault(n)) continue
    if (await probeInterface(n, serverIp)) {
      console.log(`[jamony] bind-if: ${n}(探活通过,绑)`)
      return n
    }
    console.log(`[jamony] bind-if: ${n} 探活失败,试下一候选`)
  }
  console.log('[jamony] bind-if: 无候选可通,不绑(P0 行为)')
  return null
}

// 云端页面地址
// 1102 域名时代：直接 https（一步到位，不吃未来 80 收口的 301）；老包 IP 直连由 nginx default_server 80 兜底
const WEB_URL = process.env.JAMONY_WEB_URL || 'https://app.jamonyapp.com'

// 1229 体检②: HTML 转义——弹窗里所有网络来文(版本号/changelog/HTTP状态)插入前必过,
// 把文本变纯文本,杜绝被当代码执行(data: URL 弹窗的注入面根治)
function escapeHtml(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]))
}

// 1229 体检②: openExternal 唯一正字标——协议+域双白名单(https+自家域+微博),
// ipc 通道与 setWindowOpenHandler 两处共用(原先 ipc 有闸/窗口拦截裸奔=不一致洞)
function openExternalWhitelisted(url) {
  try {
    const u = new URL(url)
    const ok = u.protocol === 'https:' &&
      (u.hostname === 'jamonyapp.com' || u.hostname.endsWith('.jamonyapp.com') ||
       u.hostname === 'weibo.com' || u.hostname.endsWith('.weibo.com'))
    if (ok) { shell.openExternal(u.toString()); return true }
    console.log('[jamony] open-external 拒绝非白名单:', url)
  } catch { console.log('[jamony] open-external URL 解析失败:', url) }
  return false
}

// 1102: E2E 隔离用——指定独立 userData 目录，避免源码跑壳与已装客户端抢同一 profile
// （Chromium LevelDB 单写者；不设此项则默认 ~/Library/Application Support/jamony）
if (process.env.JAMONY_USER_DATA) app.setPath('userData', process.env.JAMONY_USER_DATA)

// jamony 1129 防双开（Win）→ 1201 凌晨欢哥令扩全平台：第二个实例拿不到锁就自己退出；已开实例收到 second-instance=调回并聚焦
// （Win=托盘里也能找回；mac=装两份/open -n 强开的洞——macOS 系统层只挡同 bundle 双击，两份共用 userData 会同账号双客户端+双 jamsoul，锁按 userData 目录正好关死）
// JAMONY_USER_DATA 隔离实例互不影响（开发双账号测试逃生门，设计内）
const isPrimaryInstance = app.requestSingleInstanceLock()
if (!isPrimaryInstance) app.quit()

// jamony 1129 窗口关闭方式（仅 Win 托盘；行为与文案为欢哥定稿）：
// closeBehavior='quit'（点叉退出=现状）| 'tray'（点叉只收窗口，进程/合奏不动）| 'unset'（还没选过→首次点叉弹窗让用户选）
// 存本机 userData 下的 JSON，不跟账号走
const CLOSE_BEHAVIOR_FILE = path.join(app.getPath('userData'), 'close-behavior.json')
let closeBehavior = 'unset'
let tray = null
let closeDialogOpen = false  // 选择/确认弹窗正开着（防重入：连点叉不叠窗）
let appQuitting = false      // 托盘退出已发起（close 处理器据此放行，不收进托盘）
function readCloseBehavior() {
  try {
    const v = JSON.parse(fs.readFileSync(CLOSE_BEHAVIOR_FILE, 'utf8')).closeAction
    if (v === 'quit' || v === 'tray') closeBehavior = v
  } catch (_) {}
}
function writeCloseBehavior(action) {
  closeBehavior = action
  try { fs.writeFileSync(CLOSE_BEHAVIOR_FILE, JSON.stringify({ closeAction: action })) }
  catch (e) { console.log('[jamony] 关闭方式写入失败:', e.message) }
}

// jamony 1205 缓存池上限(欢哥定稿:网易云同款主权设置——默认1GB,用户可选512MB~10GB共11档;改后重启生效)
// disk-cache-size=启动期参数,设了就顶替 Chromium 自动配额;缩容时 Chromium 按 LRU 自动裁到新上限
const CACHE_CAP_FILE = path.join(app.getPath('userData'), 'cache-cap.json')
const CACHE_CAP_DEFAULT_MB = 1024
const CACHE_CAP_OPTIONS_MB = [512, 1024, 2048, 3072, 4096, 5120, 6144, 7168, 8192, 9216, 10240]
let cacheCapMB = CACHE_CAP_DEFAULT_MB
function readCacheCap() {
  try {
    const v = JSON.parse(fs.readFileSync(CACHE_CAP_FILE, 'utf8')).capMB
    if (Number.isFinite(v) && CACHE_CAP_OPTIONS_MB.includes(v)) cacheCapMB = v
  } catch (_) {}
}
readCacheCap()
// 必须在 app ready 前挂(缓存池开工时读)——本块处于模块顶层,先于 whenReady 执行
app.commandLine.appendSwitch('disk-cache-size', String(cacheCapMB * 1024 * 1024))

// jamony 10-02: Mac 帮助菜单外链（欢哥后续做官网/FAQ页后改这里即可）
// 1124: FAQ 落户独立帮助中心 support.jamonyapp.com(原指 app 域 /faq;老壳由 nginx 301 兜底)
const HELP_SITE_URL = 'https://jamonyapp.com'
const HELP_FAQ_URL = 'https://support.jamonyapp.com'

// jamsoul 可执行文件路径
// 开发模式：../dist/jamsoul-bin/jamsoul (Mac) / jamsoul.exe (Win)
// 打包后：{resourcesPath}/jamsoul.app/Contents/MacOS/jamsoul (Mac) / jamsoul-bin/jamsoul.exe (Win)
const isPackaged = app.isPackaged
const JAMSOUL_BIN = process.env.JAMSOUL_BIN || (
  isPackaged
    ? (process.platform === 'darwin'
        ? path.join(process.resourcesPath, 'jamsoul.app', 'Contents', 'MacOS', 'jamsoul')
        : path.join(process.resourcesPath, 'jamsoul-bin', 'jamsoul.exe'))
    : path.join(__dirname, '..', 'dist', 'jamsoul-bin', process.platform === 'win32' ? 'jamsoul.exe' : 'jamsoul')
)

let mainWindow = null
let jamsoulProcess = null
let pendingSelfhealGiveup = false  // 1118: 自愈放弃移交标记——本次 exit 广播带 reason='selfheal-giveup',
let pendingJoinRespawnKill = false // 1123: join-room 僵尸换防杀标记——旧进程 exit 不广播给 web
// (此刻 phase 已被 rearm 置 idle,放行广播会让 playing 页误切听众;新进程 3s 存活确认后
//  jamsoul-launched ok:true 正常接管,web 全程只看到一次成功调起)。与 pendingSelfhealGiveup 同构:
//  exit handler 消费即自清,迟到 exit(2.5s SIGKILL 路径)也能被兜住
                                    // web 据此走「退出房间」终局（弹窗+分流），不误入切听众假主张路径
// jamony 09-30: 启动存活确认的撤销句柄（killJamsoul 主动杀时用）
let pendingLaunchSettle = null
let currentRoom = null  // jamony: 当前所在房间 { roomCode, userId }，供退出时主进程可靠发 leave
let isLastMusician = false  // jamony: 当前用户是否房间唯一合奏者（叉 jamony/dock 退出弹窗文案用）

/* ============ 1112 P2/P2.1/1113 单测批: jamsoul 断线壳自愈（VPN 韧性全案） ============
 * 状态机纯逻辑核心已抽至 respawn-state.js（相位机/三道闸/世代号/饥荒兜底/退避——见该文件头注释,
 * 16 场景矩阵有 vitest 用例 respawn-state.test.js）。此处只保留副作用实现（杀/拉起/查房/网卡识别/
 * banner/遥测）并注入 core。行为与抽离前逐行等价——重构目的: 逻辑与壳副作用分家+可测。
 */
const { createRespawnCore } = require('./respawn-state')

/* ============ 1031 壳自动更新（欢哥裁定架构：版本探测→弹窗→签名URL下载；安装包走 OSS 不碰 EIP 合奏管道）============
 * 流程：启动+每4h → GET /api/version/latest（几百字节）→ 版本比对 → 房间礼仪闸 → 品牌弹窗
 *   → 立即更新(1224 终稿)：Mac=自替换脚本装完自动重启;Win=弹安装器用户点「安装」手动装(可见性即信任,
 *     静默链 1223 试验后 1224 回退——静默等待期用户以为程序死了);「下载」阶段双端同构,文案按阶段如实称名
 *   → 稍后：本次运行静默+下次启动再问（永不加码，不跳过版本——工具诚实用户自主哲学）
 */
let updateDeferred = false      // 用户点了稍后 → 本次运行内不再弹（承诺①）
let updateWindow = null          // 更新弹窗引用（防重复开）
let infoWindow = null            // 「已是最新/检查失败」小信息窗引用（1102）
let updateTimer = null           // 4h 定时器

async function checkForUpdate(silent = false, force = false) {
  if (updateWindow || infoWindow) return  // 已在弹窗中
  if (!force && updateDeferred) return  // 用户已说稍后（手动触发时 force 绕过）
  try {
    const currentVersion = app.getVersion()
    const res = await net.fetch(`${WEB_URL}/api/version/latest`)
    if (!res.ok) {
      // 1102: 手动检查必须有回执（欢哥实测定罪：点了没反应=静默 return）；自动探测保持静默
      if (force) showUpdateInfoDialog('检查更新失败', `服务器无响应（HTTP ${res.status}），请稍后再试。`)
      return
    }
    const data = await res.json()
    if (!data.ok || !data.update || !data.version) {
      // 1102: update:false=无发布版本/版本对齐——手动点击弹「已是最新版本」，自动探测静默
      if (force) {
        if (data.ok) showUpdateInfoDialog('jamony', `当前已是最新版本。（v${currentVersion}）`)
        else showUpdateInfoDialog('检查更新失败', '版本服务异常，请稍后再试。')
      }
      return
    }
    // 版本比对（semver 简比：逐段数字）
    const cur = currentVersion.split('.').map(Number)
    const neu = data.version.split('.').map(Number)
    let hasNew = false
    for (let i = 0; i < Math.max(cur.length, neu.length); i++) {
      const a = cur[i] || 0, b = neu[i] || 0
      if (b > a) { hasNew = true; break }
      if (b < a) break
    }
    if (!hasNew) {
      if (force) showUpdateInfoDialog('jamony', `当前已是最新版本。（v${currentVersion}）`)
      return
    }
    // 房间礼仪闸：自动探测（非 force）在房间内=不打扰；用户主动点击（force）=绕过闸直接弹
    // （1031 欢哥实测定罪：手动点检查更新被礼仪闸吞=「点了没反应」——礼仪管自动，不管手动）
    if (!force && (jamsoulProcess || currentRoom)) {
      console.log('[jamony] 更新检测到新版本但用户在房间内，礼仪闸压下（自动探测）')
      return
    }
    showUpdateDialog(data)
  } catch (e) {
    if (!silent) console.log('[jamony] 版本检测失败（静默）:', e.message)
  }
}

function showUpdateDialog(data) {
  if (updateWindow) return
  const plat = process.platform === 'darwin' ? 'mac' : 'win'
  const dl = data.downloads && data.downloads[plat]
  if (!dl || !dl.url) {
    console.log('[jamony] 版本端点无本平台下载地址')
    return
  }
  // 1229 体检②根治: nodeIntegration 关死+contextBridge 桥(dialog-preload.js)——
  // 1031「按钮点不动」的正解=配桥而非开 Node;channel 一字不差,主进程监听零改动
  updateWindow = new BrowserWindow({
    width: 400, height: 340, resizable: false, minimizable: false, maximizable: false,
    title: 'jamony 更新', backgroundColor: '#000000', show: false,
    parent: mainWindow, modal: true,
    webPreferences: {
      preload: path.join(__dirname, 'dialog-preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  })
  // 更新日志（1031 欢哥定稿：用户视角不割裂 jamsoul/jamony——一律 jamony；编号列表制）
  // 1229 体检②: changelog=网络来文,逐项 escapeHtml(文本变纯文本)
  const items = []
  for (const c of (data.changelog || [])) items.push(...(c.items || []))
  const changelogHtml = items.length > 0
    ? `<div style="color:#888;font-size:11px;margin-bottom:6px">更新内容：</div>` + items.map((i, n) => `<div style="color:#C8C8C8;font-size:12px;line-height:1.7">${n + 1}. ${escapeHtml(i)}</div>`).join('')
    : '<span style="color:#666;font-size:12px">优化与修复</span>'
  // 1223 B1-R: 副标题只留版本号(尺寸=安装包概念残留,欢哥拍板删)
  updateWindow.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(`
    <html><head><meta charset="utf-8"><style>
      * { margin:0; padding:0; box-sizing:border-box; }
      body { background:#000; color:#fff; font-family:-apple-system,'Segoe UI','Noto Sans SC',sans-serif; padding:20px; user-select:none; display:flex; flex-direction:column; height:100vh; }
      h2 { font-size:15px; margin-bottom:4px; flex-shrink:0; }
      .ver { color:#9933FF; font-weight:700; }
      .sub { color:#888; font-size:11px; margin-bottom:14px; flex-shrink:0; }
      .changelog { flex:1; overflow-y:auto; background:#0d0d0d; border:1px solid #1a1a1a; border-radius:8px; padding:12px; min-height:0; }
      .btns { display:flex; gap:8px; margin-top:14px; flex-shrink:0; }
      .btn { flex:1; padding:9px 0; border:none; border-radius:8px; font-size:13px; font-weight:600; cursor:pointer; }
      .btn-update { background:linear-gradient(135deg,#00AAFF,#9933FF); color:#fff; }
      .btn-later { background:#1a1a1a; color:#888; border:1px solid #2a2a2a; }
      .dl-progress { display:none; margin-top:12px; flex-shrink:0; }
      .dl-bar { height:4px; background:#1a1a1a; border-radius:2px; overflow:hidden; }
      .dl-fill { height:100%; background:linear-gradient(90deg,#00AAFF,#9933FF); width:0%; transition:width .3s; }
      .dl-text { color:#888; font-size:11px; margin-top:5px; text-align:center; }
      .dl-hint { color:#666; font-size:10px; margin-top:4px; text-align:center; }
    </style></head><body>
      <h2>jamony <span class="ver">v${escapeHtml(data.version)}</span> 可用</h2>
      <div class="sub">当前版本 v${escapeHtml(app.getVersion())}</div>
      <div class="changelog">${changelogHtml}</div>
      <div class="btns">
        <button class="btn btn-later" onclick="window.jamonyDialog.updateLater()">稍后</button>
        <button class="btn btn-update" id="btnGo" onclick="window.jamonyDialog.updateGo()">立即更新</button>
      </div>
      <div class="dl-progress" id="dlProg">
        <div class="dl-bar"><div class="dl-fill" id="dlFill"></div></div>
        <div class="dl-text" id="dlText">正在准备更新…</div>
        <div class="dl-hint">${process.platform === 'win32' ? '下载完成后将自动打开 jamony 安装器' : '下载完成后将自动重启 jamony 完成更新'}</div>
      </div>
    </body></html>
  `)}`)
  updateWindow.once('closed', () => { updateWindow = null })
  // IPC：稍后 / 重启并更新（一次性注册·防重复；jamony-check-update 已移至 startUpdateChecker 顶层）
  if (ipcMain.listeners('update-later').length === 0) {
    ipcMain.on('update-later', () => { updateDeferred = true; if (updateWindow) updateWindow.close() })
    ipcMain.on('update-go', async () => {
      try {
        if (updateWindow) updateWindow.webContents.executeJavaScript("document.getElementById('btnGo').disabled=true;document.getElementById('dlProg').style.display='block'")
        const isMac = process.platform === 'darwin'
        const dlUrl = isMac ? data.downloads.mac.url : data.downloads.win.url
        const ext = isMac ? 'dmg' : 'exe'
        const dlPath = path.join(app.getPath('downloads'), `jamony-${data.version}.${ext}`)
        console.log('[jamony] 更新下载:', dlUrl.slice(0, 80), '→', dlPath)
        const resp = await net.fetch(dlUrl)
        if (!resp.ok) throw new Error(`HTTP ${resp.status}`)
        // 1209: 流式下载+进度喂条。原 arrayBuffer() 整块缓冲=进度条全程不动+166MB 占内存。
        // total 优先响应头 content-length，兜底接口下发的 dl.size；节流 ≥200ms 才刷 UI（防逐 chunk 上千次调用）
        const total = Number(resp.headers.get('content-length')) || dl.size || 0
        let received = 0
        let lastPaint = 0
        const mb = n => (n / 1024 / 1024).toFixed(1)
        const paint = (force = false) => {
          if (!updateWindow) return
          const now = Date.now()
          if (!force && now - lastPaint < 200) return
          lastPaint = now
          const pct = total > 0 ? Math.min(100, Math.floor(received / total * 100)) : 0
          const text = total > 0 ? `正在下载… ${pct}%（${mb(received)}MB / ${mb(total)}MB）` : `正在下载… ${mb(received)}MB`
          // 1229 体检②: 注入文本一律 JSON.stringify 造字面量(合法 JS 转义),杜绝字符串拼接越狱
          updateWindow.webContents.executeJavaScript(`document.getElementById('dlFill').style.width=${JSON.stringify(pct + '%')};document.getElementById('dlText').textContent=${JSON.stringify(text)}`).catch(() => {})
        }
        await new Promise((resolve, reject) => {
          const ws = fs.createWriteStream(dlPath)
          const rs = Readable.fromWeb(resp.body)
          rs.on('data', (chunk) => { received += chunk.length; paint() })
          rs.on('error', (err) => { ws.destroy(); reject(err) })
          ws.on('error', reject)
          ws.on('finish', () => resolve())
          rs.pipe(ws)
        })
        paint(true)  // 收尾满帧（防节流吞最后一格）
        // 下载完成态双端统一;随后按平台分流:Mac=自替换脚本 / Win=弹安装器手动装(1224 终稿)
        if (updateWindow) updateWindow.webContents.executeJavaScript(`document.getElementById('dlFill').style.width=${JSON.stringify('100%')};document.getElementById('dlText').textContent=${JSON.stringify('正在完成更新…')}`).catch(() => {})
        if (process.platform === 'win32') {
          await runWindowsUpdate(dlPath); return  // 1129 顺序保留: 先退干净再开安装器
        }
        await runMacUpdate(dlPath)
      } catch (e) {
        console.error('[jamony] 更新下载失败:', e.message)
        // 1223: 失败态=提示+重试(原按钮重新点亮改字;update-go 处理函数每次调用全新闭包,天然可重入)
        // 1229 体检②: e.message=网络错误文本(可含引号/尖括号),JSON.stringify 造字面量根治注入
        if (updateWindow) updateWindow.webContents.executeJavaScript(`document.getElementById('dlText').textContent=${JSON.stringify(`更新失败：${e.message}，请稍后重试`)};document.getElementById('btnGo').disabled=false;document.getElementById('btnGo').textContent=${JSON.stringify('重试')}`).catch(() => {})
      }
    })
  }
  // 1129：主窗收在托盘时先调回（更新窗是主窗的模态子窗，主窗藏着会看不见）
  updateWindow.once('ready-to-show', () => { revealMainWindow(); updateWindow.show() })
}

// 1102: 手动「检查更新」的回执小窗（无更新/失败）——与更新弹窗同一视觉语言（黑底/#9933FF/渐变按钮）
// 判例来源：版本对齐时 force 点击被静默 return =「点了没反应」，欢哥定稿文案「当前已是最新版本。」
function showUpdateInfoDialog(title, sub) {
  if (infoWindow) return
  infoWindow = new BrowserWindow({
    width: 340, height: 168, resizable: false, minimizable: false, maximizable: false,
    title: 'jamony', backgroundColor: '#000000', show: false,
    parent: mainWindow, modal: true,
    // 1229 体检②根治: 同更新窗,桥化+关 Node
    webPreferences: {
      preload: path.join(__dirname, 'dialog-preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  })
  infoWindow.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(`
    <html><head><meta charset="utf-8"><style>
      * { margin:0; padding:0; box-sizing:border-box; }
      body { background:#000; color:#fff; font-family:-apple-system,'Segoe UI','Noto Sans SC',sans-serif; padding:22px 20px 18px; user-select:none; display:flex; flex-direction:column; height:100vh; }
      h2 { font-size:15px; margin-bottom:5px; }
      .sub { color:#888; font-size:12px; line-height:1.6; }
      .btns { display:flex; margin-top:auto; }
      .btn { flex:1; padding:9px 0; border:none; border-radius:8px; font-size:13px; font-weight:600; cursor:pointer; background:linear-gradient(135deg,#00AAFF,#9933FF); color:#fff; }
    </style></head><body>
      <h2>${escapeHtml(title)}</h2>
      <div class="sub">${escapeHtml(sub)}</div>
      <div class="btns"><button class="btn" onclick="window.jamonyDialog.infoOk()">好</button></div>
    </body></html>
  `)}`)
  infoWindow.once('closed', () => { infoWindow = null })
  // IPC：好（一次性注册·防重复，同 update-later/update-go 模式）
  if (ipcMain.listeners('update-info-ok').length === 0) {
    ipcMain.on('update-info-ok', () => { if (infoWindow) infoWindow.close() })
  }
  infoWindow.once('ready-to-show', () => { revealMainWindow(); infoWindow.show() })  // 1129: 主窗藏着时先调回
}

// 启动 5s 后首次探测（等 web 页面加载完，不影响启动速度）；之后每 4h
// 房间礼仪闸隐含在 checkForUpdate 内部：在房间→静默跳过本轮（下轮 4h 再试）
function startUpdateChecker() {
  setTimeout(() => checkForUpdate(true), 5000)
  updateTimer = setInterval(() => checkForUpdate(true), 4 * 60 * 60 * 1000)
  // 1031 web 侧 IPC 入口（顶层注册；force=true 绕过稍后标记+房间礼仪闸——用户主动点击要的是弹窗，不是被吞）
  ipcMain.on('jamony-check-update', () => { updateDeferred = false; checkForUpdate(false, true) })
}

// ════════════════════════════════════════
// jamony 1129 窗口关闭方式：Win 托盘（欢哥定稿）
// ════════════════════════════════════════
// 调回：最小化先还原，再显示+聚焦（托盘左键 / 再点一次桌面图标 / 弹原生确认前，都用它）
function revealMainWindow() {
  if (!mainWindow || mainWindow.isDestroyed()) return
  if (mainWindow.isMinimized()) mainWindow.restore()
  mainWindow.show()
  mainWindow.focus()
}

// 托盘：仅 Win 且用户选了「最小化到系统托盘」时存在；选了就常驻（欢哥：「收起才出现」多一步，不要）
function createTray() {
  if (process.platform !== 'win32' || tray) return
  tray = new Tray(nativeImage.createFromPath(path.join(__dirname, 'tray-icon.png')))  // 同目录 tray-icon@2x.png 自动配对
  tray.setToolTip('jamony')
  tray.setContextMenu(Menu.buildFromTemplate([
    { label: '显示jamony', click: () => revealMainWindow() },
    {
      label: '退出jamony',
      click: () => {
        // 先把主窗调回（在房确认弹窗以 mainWindow 为父，藏着会看不见），再走现有退出流程（before-quit：在房弹确认）
        revealMainWindow()
        appQuitting = true
        app.quit()
      },
    },
  ]))
  tray.on('click', () => revealMainWindow())
  console.log('[jamony] 托盘图标已创建')
}

function destroyTray() {
  if (!tray) return
  try { tray.destroy() } catch (_) {}
  tray = null
  console.log('[jamony] 托盘图标已移除')
}

// 选托盘后点叉 = 只收窗口（含任务栏项），进程/jamsoul/网页全不动，不弹确认（欢哥裁定）
function hideToTray() {
  createTray()
  mainWindow.hide()
  console.log('[jamony] 窗口已收进托盘')
}

// 首次点叉：让用户选一次，记住（文案=欢哥终稿；托盘在上且是默认项=回车选托盘，Esc 也是托盘——欢哥 1130 定）
function askCloseBehavior() {
  return dialog.showMessageBox(mainWindow, {
    type: 'question', title: '关闭jamony',
    message: '点击关闭按钮时，你希望jamony怎么做？',
    detail: 'jamony会记住该选择，后续可在“个人设置”里修改。',
    buttons: ['最小化到系统托盘', '退出jamony'], defaultId: 0, cancelId: 0,
  }).then(({ response }) => {
    const action = response === 0 ? 'tray' : 'quit'
    writeCloseBehavior(action)
    console.log('[jamony] 用户选择关闭方式:', action)
    return action
  }).catch(() => null)
}

// 退出确认（叉窗 / 托盘退出 / 更新前共用同一份，文案不漂移）
// 1203 欢哥案: 弃原生 showMessageBox(mac=NSAlert 大圆角/Win=方正 MessageBox,双端不统一
// 且非 jamony 制式) → 自绘品牌弹窗(frameless 透明小窗 + quit-dialog.html 复刻 web
// dialog.tsx 制式)。对外仍是 Promise<{response}>: 0=退出 1=取消,三调用点零改动。
// 文案仍由主进程单一来源拼装,经 URL query 传给弹窗页。
function quitConfirmDialog() {
  // 1203 欢哥文案定稿: 不见 jamsoul 内部名词(用户视角=断开音频连接);带警示叹号双行排版
  const message = isLastMusician
    ? '你当前是唯一合奏者，\n退出将解散房间，确认吗？'
    : (jamsoulProcess ? '退出 jamony 将断开音频连接\n并离开房间，确认吗？' : '退出 jamony 将离开房间，\n确认吗？')
  // 兜底: 主窗已销毁(极端: 托盘退出晚于窗亡)时 modal 无父可挂,退回无父原生弹窗——功能优先
  if (!mainWindow || mainWindow.isDestroyed()) {
    return dialog.showMessageBox({ type: 'question', buttons: ['退出', '取消'], defaultId: 0, title: '退出 jamony', message })
  }
  return new Promise((resolve) => {
    let settled = false
    const done = (response) => { if (!settled) { settled = true; resolve({ response }) } }
    const win = new BrowserWindow({
      parent: mainWindow, modal: true,
      frame: false, transparent: true, resizable: false, maximizable: false, fullscreenable: false,
      width: 360, height: 190, useContentSize: true,  // 卡=dialog.tsx 360 制式;190=两行文案+按钮+余量(定尺寸,勿用JS收缩:实测会截按钮)
      show: false, hasShadow: true, skipTaskbar: true,
      webPreferences: { preload: path.join(__dirname, 'quit-dialog-preload.js') }
    })
    const onResp = (_e, choice) => { win.close(); done(choice === 0 ? 0 : 1) }
    ipcMain.once('quit-dialog-response', onResp)
    // 窗被外部关闭(如 mac Cmd+W) = 取消——退出流程安全侧收场,状态机由调用点复位
    win.once('closed', () => { ipcMain.removeListener('quit-dialog-response', onResp); done(1) })
    win.once('ready-to-show', () => win.show())
    win.loadFile(path.join(__dirname, 'quit-dialog.html'), { query: { m: message } })
  })
}

// 1129 Win 更新顺序（欢哥裁定;1224 终稿=手动安装链）：下载完 → 只在房间里才弹退出确认 → 离房+关 jamsoul → 弹安装器(用户点「安装」,全程可见) → 自己退出。
// 点取消 = 到此为止（安装包不启动；例行检查/手动检查照常再提醒）。安装器启动时 jamony 已退出，不会再弹「jamony 正在运行」
async function runWindowsUpdate(dlPath) {
  if (updateWindow) updateWindow.close()
  const isInRoom = mainWindow && !mainWindow.isDestroyed() && mainWindow.webContents.getURL().includes('/room')
  if (jamsoulProcess || isInRoom || currentRoom) {
    revealMainWindow()
    closeDialogOpen = true
    let response
    try { ({ response } = await quitConfirmDialog()) } finally { closeDialogOpen = false }  // 无论成败都清标记,防弹窗异常后点叉失效
    if (response !== 0) { console.log('[jamony] 更新：用户取消退出，安装包不启动'); return }
  }
  respawn.suppress()  // 确认退出绝不复活
  await sendLeaveRequest()
  killJamsoul(true)
  // 1224 回退(欢哥拍板:可见性即信任):静默安装的等待期用户以为程序死了——退回手动链。
  // shell.openPath 交 OS 外壳代劳,从来不在壳的 Job Object 里(1223 锚定案正反对照反证其抗死性);
  // 安装器记得老安装位,用户点一下「安装」全程可见。锚定发射/静默 /S/--force-run 全案封箱:
  // ⭐判例留档:壳内 spawn 当发射器必须算 Job kill-on-close 这笔账(1223 实弹定案)。
  const err = await shell.openPath(dlPath)
  if (err) {
    console.error('[jamony] 安装器打开失败:', err)
    await showManualInstallDialog(dlPath)  // ⑬ 兜底:壳不退,旧版无损,可手动装或下次再来
  } else {
    isQuitting = true
    app.quit()  // 安装器已由系统拉起,壳功成身退;装完由用户从安装器完成页/快捷方式重启
  }
}

// 1223 ⑬: 自动安装启动失败的兜底弹窗(双端共用)——旧版未退出照常在跑,可手动装或下次再来
async function showManualInstallDialog(dlPath) {
  const res = await dialog.showMessageBox(mainWindow, {
    type: 'info', buttons: ['打开所在文件夹', '知道了'], defaultId: 0, title: 'jamony',
    message: '新版已就绪，但自动完成更新失败，请手动安装。', detail: dlPath,
  }).catch(() => null) // 弹窗本身异常不再追加报错（如窗口已销毁）
  if (res && res.response === 0) shell.showItemInFolder(dlPath)
}

// 1223 B1-R Mac「重启即更新」: 顺序镜像 Win(房间闸→离房→杀 jamsoul)→分离自替换脚本→退出。
// 脚本铁则: 先备好新的、验完才动旧的——任何一步失败旧 .app 原封不动(改名保底+失败回移)。
async function runMacUpdate(dlPath) {
  if (updateWindow) updateWindow.close()
  const isInRoom = mainWindow && !mainWindow.isDestroyed() && mainWindow.webContents.getURL().includes('/room')
  if (jamsoulProcess || isInRoom || currentRoom) {
    revealMainWindow()
    closeDialogOpen = true
    let response
    try { ({ response } = await quitConfirmDialog()) } finally { closeDialogOpen = false }
    if (response !== 0) { console.log('[jamony] 更新：用户取消退出，安装不进行'); return }
  }
  respawn.suppress()  // 确认退出绝不复活
  await sendLeaveRequest()
  killJamsoul(true)
  if (!app.isPackaged) { console.log('[jamony] dev 态不走自替换'); return }
  const appBundle = path.dirname(path.dirname(path.dirname(process.execPath)))  // …/jamony.app/Contents/MacOS/jamony → .app
  const scriptPath = path.join(app.getPath('temp'), 'jamony-updater.sh')
  const script = [
    '#!/bin/bash',
    '# jamony 自动更新替换脚本(1223): 退出前由壳分离启动;任何一步失败旧版原地复活',
    'APP="$1"; DMG="$2"; PID="$3"',
    'for i in $(seq 1 100); do kill -0 "$PID" 2>/dev/null || break; sleep 0.2; done',  // 等 jamony 退出(≤20s)
    'sleep 0.5',
    'MNT=$(hdiutil attach "$DMG" -nobrowse -readonly | grep -o "/Volumes/.*$" | tail -1)',
    '[ -n "$MNT" ] || exit 1',
    'SRC="$MNT/jamony.app"',
    '[ -d "$SRC" ] || { hdiutil detach "$MNT" >/dev/null 2>&1; exit 1; }',
    'TMP=$(mktemp -d)',
    'ditto "$SRC" "$TMP/jamony.app" || { hdiutil detach "$MNT" >/dev/null 2>&1; exit 1; }',  // ditto 保签名/权限
    'hdiutil detach "$MNT" >/dev/null 2>&1',
    'OLD="$APP.old-$$"',
    'mv "$APP" "$OLD" || exit 1',  // 旧版先改名保底
    'if mv "$TMP/jamony.app" "$APP"; then rm -rf "$OLD"; else mv "$OLD" "$APP"; exit 1; fi',  // 就位成功才清旧;失败=原地复活
    'open "$APP"',  // 自动重启新版
  ].join('\n')
  try {
    fs.writeFileSync(scriptPath, script + '\n')
    fs.chmodSync(scriptPath, 0o755)
    spawn(scriptPath, [appBundle, dlPath, String(process.pid)], { detached: true, stdio: 'ignore' }).unref()
  } catch (e) {
    console.error('[jamony] Mac 替换脚本启动失败:', e.message)
    await showManualInstallDialog(dlPath)
    return
  }
  isQuitting = true
  app.quit()
}

function createWindow() {
  // #3 安全白名单：只允许白名单域加载，防注入恶意页面（file: 本地页 + 内测IP + 公测域名）
  // 1031: aliyuncs.com = OSS 下载桶（安装包/更新包走签名 URL 下载，欢哥裁定走 OSS 不碰 EIP 合奏管道）
  const ALLOWED_HOSTS = ['39.96.30.128', '123.57.33.130', 'jamonyapp.com', 'localhost', '127.0.0.1', 'aliyuncs.com']
  session.defaultSession.webRequest.onBeforeRequest((details, callback) => {
    try {
      const u = new URL(details.url)
      const allowed = u.protocol === 'file:' || u.protocol === 'chrome:' || u.protocol === 'devtools:' || u.protocol === 'data:'  // 1031: data: for update dialog (self-generated only, not user input)
        || ALLOWED_HOSTS.some(h => u.hostname === h || u.hostname.endsWith('.' + h))
      if (!allowed) console.log('[jamony] 拦截非白名单请求:', details.url)
      callback({ cancel: !allowed })
    } catch { callback({ cancel: false }) }
  })

  // 1207 下载工程: 作品下载——显式监听 will-download,不 setSavePath、不 preventDefault
  // → Electron 弹系统「保存」框;文件名取服务端 Content-Disposition(=作品发表名)。
  // 完成打一行日志便于诊断;壳此前无任何下载处理。
  session.defaultSession.on('will-download', (event, item) => {
    console.log(`[jamony][download] 开始: ${item.getFilename()} (${item.getTotalBytes() || '?'}B)`)
    item.once('done', (_e, state) => console.log(`[jamony][download] 结束: ${item.getFilename()} → ${state}`))
  })

  mainWindow = new BrowserWindow({
    width: 1200,
    height: 800,
    minWidth: 900,
    minHeight: 600,
    title: 'jamony',
    backgroundColor: '#000000',
    show: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      // jamony 10-23: 版本号喂给 preload（反馈收集随请求上报——公测散版本排查的第一道过滤，欢哥拍板提前做）
      additionalArguments: [`--jamony-version=${app.getVersion()}`],
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
      plugins: true,  // jamony 10-07: 开启 Chromium 内置 PDF 查看器（乐谱共享投 PDF，不开则 iframe 灰屏）
    },
  })

  // jamony 1209: 渲染进程 window.open 一律转系统浏览器（拒开 Electron 裸子窗）。
  // 缘由: 支付宝 page.pay 收银台链接 window.open 会开 Electron 裸窗=白屏（支付宝网关拒裸 WebView, 0.1 实弹抓获）;
  // 一切外链（支付收银台/将来网页跳转）的正字标=系统浏览器, 与帮助菜单 openExternal 同源。
  // 1229 体检②: 与 ipc 通道同闸——openExternalWhitelisted 协议+域双白名单(原先此处裸开)
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    openExternalWhitelisted(url)
    return { action: 'deny' }
  })

  // jamony 10-02: 干掉原生菜单栏（欢哥拍板：Win 整行移除）。
  // macOS: 系统菜单栏不可移（前台应用必有），瘦身+中文化：jamony+编辑+帮助
  // （编辑核心必须留——Mac 的 Cmd+C/V 等快捷键靠 Edit role 菜单存在，删了输入框没法复制粘贴；
  //   帮助菜单=官网/FAQ入口，欢哥后续做网页，外链用 openExternal 开浏览器不动壳内页面防进房状态被打断）
  if (process.platform === 'darwin') {
    Menu.setApplicationMenu(Menu.buildFromTemplate([
      { label: 'jamony', submenu: [
        { role: 'about', label: '关于 jamony' }, { type: 'separator' },
        { label: '检查更新…', click: () => { updateDeferred = false; checkForUpdate(false, true) } }, { type: 'separator' },
        { role: 'hide', label: '隐藏 jamony' },
        { role: 'hideOthers', label: '隐藏其他' }, { type: 'separator' },
        { role: 'quit', label: '退出 jamony' }
      ] },
      { label: '编辑', submenu: [
        { role: 'undo', label: '撤销' }, { role: 'redo', label: '重做' }, { type: 'separator' },
        { role: 'cut', label: '剪切' }, { role: 'copy', label: '复制' },
        { role: 'paste', label: '粘贴' }, { role: 'selectAll', label: '全选' }
      ] },
      { label: '帮助', submenu: [
        { label: 'jamony 官网', click: () => shell.openExternal(HELP_SITE_URL) },
        { label: '常见问题', click: () => shell.openExternal(HELP_FAQ_URL) }
      ] }
    ]))
  } else {
    Menu.setApplicationMenu(null)
  }

  // jamony 10-02: 菜单没了，devtools/刷新快捷键自注册（原靠默认菜单 role，删菜单必补）
  // F12 / Ctrl+Shift+I (Win) / Cmd+Opt+I (Mac) = devtools；Cmd+Opt+J/Ctrl+Shift+J 也开
  // F5 / Ctrl+R / Cmd+R = 普通刷新；Ctrl+Shift+R / Ctrl+F5 / Cmd+Shift+R = 强刷绕缓存
  // （Electron 缓存顽固症对症药；强刷保房已工程化，刷新不断房）
  // ⚠️ Mac 的 Opt+I 是死键(ˆ)，input.key 不是 'i' —— I/J 判断必须用物理键码 input.code（10-09 欢哥实测 Cmd+Opt+I 失效根因）
  mainWindow.webContents.on('before-input-event', (e, input) => {
    const k = (input.key || '').toLowerCase()
    if (input.type !== 'keyDown') return
    const isI = k === 'i' || input.code === 'KeyI'
    const isJ = k === 'j' || input.code === 'KeyJ'
    if (k === 'f12' ||
        (input.control && input.shift && isI) ||
        (input.meta && input.alt && (isI || isJ))) {
      mainWindow.webContents.toggleDevTools()
      e.preventDefault()
    } else if (k === 'f5' ||
               ((input.control || input.meta) && !input.shift && k === 'r')) {
      mainWindow.webContents.reload()
      e.preventDefault()
    } else if ((input.control && (input.shift || k === 'f5') && (k === 'r' || k === 'f5')) ||
               (input.meta && input.shift && k === 'r')) {
      mainWindow.webContents.reloadIgnoringCache()
      e.preventDefault()
    }
  })

  // jamony: jamsoul 跟随前置 (点击 jamony → jamsoul 跟随到最前, 不抢焦点; 不跟随移动——跨进程跟随移动卡顿)
  mainWindow.on('focus', () => sendToJamsoul({ cmd: 'raise' }))

  // jamony: 叉掉窗口时（在房间=合奏者或听众）弹确认，取消则不关窗口
  // 10-07：条件补 currentRoom——漫游态（非房间页 URL）关窗也要可靠发 leave
  // 1129 Win 关闭方式（欢哥定稿）：正在退出=一律放行；选了托盘=只收窗口、不弹确认；没选过=先弹选择窗
  // （选退出=回到下面这套现状流程，在房接着弹确认；选托盘=收窗口）；弹窗开着时再点叉不叠窗
  mainWindow.on('close', (e) => {
    if (isQuitting || appQuitting) return
    if (closeDialogOpen) { e.preventDefault(); return }
    // 1130 mac（欢哥定稿）：红叉=一律只关窗不退出——任何状态（含在房）静默收窗，合奏不断，不弹确认。
    // 退出三路（Cmd+Q/菜单「退出jamony」/Dock右键）全汇合在 before-quit，在房确认弹窗在那边。
    // hide() 非 minimize()：Dock 竖线右侧零缩略图（最小化专属），只剩左侧图标小圆点=待命态
    if (process.platform === 'darwin') {
      e.preventDefault()
      mainWindow.hide()
      return
    }
    if (process.platform === 'win32') {
      if (closeBehavior === 'tray') { e.preventDefault(); hideToTray(); return }
      if (closeBehavior === 'unset') {
        e.preventDefault()
        closeDialogOpen = true
        askCloseBehavior().then((action) => {
          closeDialogOpen = false
          if (action === 'tray') hideToTray()
          else if (action === 'quit') mainWindow.close()
        })
        return
      }
    }
    const isInRoom = mainWindow.webContents.getURL().includes('/room')
    if (jamsoulProcess || isInRoom || currentRoom) {
      e.preventDefault()
      closeDialogOpen = true
      quitConfirmDialog().then(async ({ response }) => {
        closeDialogOpen = false
        if (response === 0) {
          respawn.suppress()  // 1112 P2 闸①: 确认退出绝不复活
          await sendLeaveRequest()  // jamony: 主进程先可靠发 leave（有界3s），再杀 jamsoul + 关窗
          isQuitting = true
          killJamsoul(true)
          mainWindow.close()  // isQuitting true 不再拦截 → app.quit
        }
      }).catch(() => { closeDialogOpen = false })
    }
  })

  // 品牌开屏动画（4 秒）
  mainWindow.loadFile(path.join(__dirname, 'splash.html'))

  mainWindow.once('ready-to-show', () => {
    mainWindow.show()
  })

  // 5 秒后切换到云端页面（霓虹开屏动画需要更多时间展示）
  setTimeout(() => {
    mainWindow.loadURL(WEB_URL)
  }, 5000)

  // #1 断网检测：云端页面加载失败 → 显示断网页
  // 1109 强登录修正: ERR_ABORTED=导航被新导航中止(登出302链/SPA跳转常见), 不是断网——不过滤会误显「乐器没插线」
  mainWindow.webContents.on('did-fail-load', (e, errorCode, errorDesc, validatedURL) => {
    if (errorDesc === 'ERR_ABORTED') return
    if (validatedURL && validatedURL.startsWith(WEB_URL)) {
      console.log('[jamony] 云端加载失败，显示断网页:', errorDesc)
      mainWindow.loadFile(path.join(__dirname, 'offline.html'))
    }
  })
}

// jamony: 通过 stdin 给 jamsoul 发窗口跟随指令 (raise/move)
// 10-07: writable 检查有竞态(子进程刚死管道未感知),write 的 EPIPE 同步路径也要兜住
function sendToJamsoul(obj) {
  try {
    if (jamsoulProcess && jamsoulProcess.stdin && jamsoulProcess.stdin.writable) {
      jamsoulProcess.stdin.write(JSON.stringify(obj) + '\n')
    }
  } catch (e) { /* jamsoul 已死,跟随指令丢弃 */ }
}

// 调起 jamsoul 子进程
// jamony 09-30 反馈链重做：spawn 成功≠进程活着（Win 缺 DLL/杀软拦截的秒退场景）。
// 3 秒存活确认后才向网页发 ok:true；启动期 exit/error 发 ok:false + 原因，
// 并跳过 jamsoul-exited 广播（避免前端同时收到失败回执又走"切听众"分流打架）
function launchJamsoul(serverIp, port, nickname, bindIf, ticket) {
  // jamony: 排重——jamsoul 已启动则不重启（避免硬刷新重复启动多个 jamsoul）
  if (jamsoulProcess) {
    console.log('[jamony] jamsoul already running, skip launch')
    if (mainWindow) { mainWindow.webContents.send('jamsoul-launched', { ok: true, alreadyRunning: true }) }
    return jamsoulProcess
  }
  // 使用 jamulus 原生的 --connect 参数自动连接服务器；--clientname 传 jamony 昵称（调音台 fader tag 显示）
  const args = ['--connect', `${serverIp}:${port}`]
  if (nickname) args.push('--clientname', nickname)
  // 1112 P1: 绑物理网卡(壳决策见 identifyBindIf;C++ 一次 setsockopt 执行)。null=不绑=P0 行为
  if (bindIf) args.push('--bind-if', bindIf)
  // jamony 1119: 一次性入场票(网页先票后 spawn 传入;无票照发=服务端观察/强制档仲裁)
  if (ticket) args.push('--ticket', ticket)

  console.log(`[jamony] Launching jamsoul: ${JAMSOUL_BIN} ${args.join(' ')}`)

  try {
    // jamony: 传 jamony 窗口位置给 jamsoul（env），jamsoul 启动时自己设窗口贴附 jamony 右边框 + 等高
    const jamonyEnv = { ...process.env }
    if (mainWindow && !mainWindow.isDestroyed()) {
      const b = mainWindow.getBounds()
      jamonyEnv.JAMONY_BOUNDS = `${b.x + b.width},${b.y},${b.height}`
    }
    // jamony 1202: 非 ASCII 参数双走 env——GBK 等区域代码页机器上，argv 里的中文会被 jamsoul
    // 误读绞碎→票面变形→门口验票静默拒收→C 区零分轨（案：session-1202-friend-udp-case）。
    // env 块经 CreateProcessW 全程 UTF-16 无损；新 jamsoul 优先读 env，argv 照发=旧二进制
    // 行为不变（新旧壳/jamsoul 四象限混搭不崩）。
    if (nickname) jamonyEnv.JAMONY_CLIENTNAME = nickname
    if (bindIf) jamonyEnv.JAMONY_BIND_IF = bindIf
    if (ticket) jamonyEnv.JAMONY_TICKET = ticket
    migrateJamsoulAudioQuality()  // 10-07: 旧默认 NORMAL 档自动升 HIGH（详见函数注释）
    const child = spawn(JAMSOUL_BIN, args, {
      // jamony 10-10: stdout 也开 pipe——JAMONY_DELAY 延迟上报 IPC（GP 走带指针时延补偿）；
      // 其余 stdout 行照读照扔（防 pipe 积压阻塞 jamsoul）
      stdio: ['pipe', 'pipe', 'ignore'],
      env: jamonyEnv,
    })
    // jamony 10-07: jamsoul 被杀后 stdin 管道写失败以异步 error 事件回来(EPIPE),
    // 不挂监听=uncaught 'error' event→Electron 报错弹窗(欢哥朋友 Win 机实测);静默吞掉
    child.stdin.on('error', (e) => { console.log('[jamony] jamsoul stdin 忽略写失败:', e.code) })
    // jamony 10-10: JAMONY_DELAY IPC——jamsoul 每次 ping 结果(约1s)上报
    // gp(单向输出估计,web直接用)+overall(双向合奏语义)+ping(RTT)。
    // ⚠️向后兼容（1010晚"差变大"事故）：新旧二进制混搭窗口(朋友旧jamsoul/未重启的壳)两值/三值都要能收，
    // 缺的字段不填，web 侧按 gp > overall-ping/2 > 兜底 降级——任何混搭不崩
    child.stdout.on('data', (buf) => {
      for (const line of buf.toString().split('\n')) {
        const m = line.match(/^JAMONY_DELAY (\d+)(?: (\d+))?(?: (\d+))?/)
        if (m) {
          respawn.onHeartbeat()  // 活连接实证——零换防复活/换防成功收官/稳定锚点(逻辑在 respawn-state.js)
          if (mainWindow && !mainWindow.isDestroyed()) {
            const data = { ts: Date.now() }
            if (m[3] !== undefined) { data.gp = Number(m[1]); data.overall = Number(m[2]); data.ping = Number(m[3]) }
            else { data.overall = Number(m[1]); data.ping = m[2] !== undefined ? Number(m[2]) : 0 }
            mainWindow.webContents.send('jamsoul-delay', data)
          }
        }
        // 1112 P2: 断线事件（C++ 30s 无入包 emit Disconnected 上报，clientdlg.cpp）
        if (/^JAMONY_DISCONNECTED/.test(line)) respawn.onJamsoulDisconnected()
      }
    })

    // 启动存活确认（结果一次性，防 exit/timeout 双发）
    let launchSettled = false
    const sendLaunchResult = (data) => {
      if (launchSettled) return
      launchSettled = true
      console.log('[jamony] jamsoul-launched:', JSON.stringify(data))
      // 1112 P2/P2.1: 自愈期（任何非 idle 相位）回执不惊动 web（ok:false 的失败由看门狗退避接管，不弹窗）
      if (respawn.isHealing()) return
      if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.webContents.send('jamsoul-launched', data)
      }
    }
    pendingLaunchSettle = sendLaunchResult

    child.on('error', (err) => {
      console.error(`[jamony] Failed to launch jamsoul: ${err.message}`)
      sendLaunchResult({ ok: false, reason: 'spawn-error', message: err.message })
    })

    child.on('exit', (code, signal) => {
      console.log(`[jamony] jamsoul exited (code=${code}, signal=${signal})`)
      // 1112 P2: 迟到 exit 守卫——SIGKILL 超时路径下壳已 spawn 新进程，旧进程 exit 事件迟到
      // 若无条件清 jamsoulProcess 会误杀新进程引用（孤儿/双 spawn），迟到的直接忽略
      if (jamsoulProcess !== child) {
        pendingJoinRespawnKill = false  // 1123: 换防场景 exit 本就不广播——残留标记一并清,防误吞下次真退出
        console.log('[jamony] P2: 旧进程迟到 exit，忽略（当前已换防）')
        return
      }
      jamsoulProcess = null
      // 10-07：进程已正常退出，撤销 kill 兜底定时器（防残留定时器误杀切换后新进程）
      if (killTimer) { clearTimeout(killTimer); killTimer = null }
      if (!launchSettled) {
        // 启动期秒退（缺 DLL/被拦截的典型症状）：只报启动失败，不发 exited
        sendLaunchResult({ ok: false, reason: 'early-exit', code, signal })
        // 1112 P2/P2.1: respawn 的子进程秒退 = 本次尝试直接失败，不等 10s 看门狗
        respawn.notifySpawnEarlyExit()  // 秒退=本次尝试直接失败,不等看门狗(逻辑在 core)
        return
      }
      // 1112 P2/P2.1: 自愈期（任何非 idle 相位）exit 不广播 web——两处消费者（playing 页/漫游
      // RoomSessionProvider）收到即切听众/解散房间，必须瞒住；放弃（giveUp）时 phase 已回 idle，
      // 广播自然放行。netdown 期间用户手动退 jamsoul 的极端场景：exit 同样被压住，网回后自愈
      // 换防会把它拉回来（音乐回来优先于"手动退出不复活"教条——后者只约束网正常的场景）
      if (respawn.isHealing()) {
        console.log('[jamony] P2.1: 自愈期 exit 不广播 web（透明）')
        return
      }
      // 1123: join-room 僵尸换防杀的旧进程 exit——不广播(新进程马上起,launched 回执接管),
      // 广播了会让 playing 页误切听众。消费即自清(迟到 exit 也兜得住)
      if (pendingJoinRespawnKill) {
        pendingJoinRespawnKill = false
        console.log('[jamony] 1123: join-room 换防杀 exit——不广播 web（新进程即将起）')
        return
      }
      // jamony: jamsoul 退出通知网页（反向交互，让页面感知 jamsoul 关闭）
      if (!isQuitting && mainWindow && !mainWindow.isDestroyed()) {
        const reason = pendingSelfhealGiveup ? 'selfheal-giveup' : undefined
        pendingSelfhealGiveup = false
        mainWindow.webContents.send('jamsoul-exited', { code, signal, reason })
      }
    })

    // 3 秒仍存活 → 判定启动成功（jamsoulProcess 未被清且仍是本进程）
    setTimeout(() => {
      if (jamsoulProcess === child) sendLaunchResult({ ok: true })
    }, 3000)

    jamsoulProcess = child

    return child
  } catch (err) {
    console.error(`[jamony] Error launching jamsoul: ${err.message}`)
    return null
  }
}

// 清理 jamsoul 子进程
let killTimer = null  // SIGTERM 3 秒兜底定时器（10-07 修：只准杀自己那个进程，防误杀切换后新起的 jamsoul）
function killJamsoul(immediate = false) {
  // jamony 09-30: 用户主动杀时撤销启动期判定（避免 3 秒内断开被误报"启动失败"弹窗）
  if (pendingLaunchSettle) {
    pendingLaunchSettle({ ok: true, cancelled: true })
    pendingLaunchSettle = null
  }
  if (jamsoulProcess) {
    console.log('[jamony] Killing jamsoul child process')
    if (immediate) {
      // 立即强制杀（退出 jamony 时，不等优雅退出，否则 Electron 退出 setTimeout 不跑 → 孤儿）
      try { jamsoulProcess.kill('SIGKILL') } catch (_) {}
      jamsoulProcess = null
    } else {
      const dyingChild = jamsoulProcess
      dyingChild.kill('SIGTERM')
      // 给 jamsoul 3 秒时间优雅退出，超时强制杀死。
      // 10-07 修切换误杀 bug：兜底只对"自己那个进程"生效（比对引用）——
      // 旧 jamsoul 优雅退出后切换房间即刻 spawn 新 jamsoul，原写法只判 jamsoulProcess 非空，
      // 3 秒定时器到点把新进程 SIGKILL 了（症状=切房后 jamsoul"启动后立即退出"）
      if (killTimer) clearTimeout(killTimer)
      killTimer = setTimeout(() => {
        if (jamsoulProcess === dyingChild) {
          try { dyingChild.kill('SIGKILL') } catch (_) {}
          jamsoulProcess = null
        }
      }, 3000)
    }
  }
}

// ════════════════════════════════════════
// 1112 P2: jamsoul 断线壳自愈——副作用实现 + core 注入（逻辑见 respawn-state.js）
// ════════════════════════════════════════

// ---- banner 事件（P2.1 差距四）：中间态对用户可见，不再是纯透明 ----
// stage: 'netdown'=网络已断开等待恢复 | 'healing'=正在换防恢复；收官发 jamsoul-reconnected。
// 旧 web 不认识这些事件=无害降级；新 web 收不到（旧壳）也无害
function sendBanner(stage) {
  if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send('jamsoul-reconnecting', { stage })
}
function sendRecovered(respawns) {
  if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send('jamsoul-reconnected', { respawns })
}

// ---- 遥测队列（P2.1 小项三）：断线事件恰在断网时发生，不缓存则丢最关键数据 ----
// 入队即尽力 flush；失败留队，下次任意事件/online 事件再冲；cap 100 丢旧防膨胀
const telemetryQueue = []
let telemetryBusy = false
let telemetryRetryTimer = null  // 1113 P2.1.1: flush 失败定时重试——实测教训:网回瞬间的 flush 撞上
                               // "网未稳窗口"失败后,SPA 可能已死无心跳/无新事件,旧设计无钩子再触发=队列滞留丢数据
function telemetryEnqueue(type, payload) {
  if (telemetryQueue.length >= 100) telemetryQueue.shift()
  telemetryQueue.push({ type, payload: payload || {}, ts: Date.now() })
  telemetryFlush()
}
function scheduleTelemetryRetry() {
  if (telemetryRetryTimer || telemetryQueue.length === 0) return
  telemetryRetryTimer = setTimeout(() => {
    telemetryRetryTimer = null
    telemetryFlush()
  }, 30000)
}
function telemetryFlush() {
  if (telemetryRetryTimer) { clearTimeout(telemetryRetryTimer); telemetryRetryTimer = null }
  if (telemetryBusy || telemetryQueue.length === 0 || !respawn.isNetOnline()) return
  if (!mainWindow || mainWindow.isDestroyed()) return
  telemetryBusy = true
  const batch = telemetryQueue.splice(0, 20)
  const fail = () => { telemetryQueue.unshift(...batch); telemetryBusy = false; scheduleTelemetryRetry() }
  const finish = () => { telemetryBusy = false; if (telemetryQueue.length > 0) setImmediate(telemetryFlush) }
  session.defaultSession.cookies.get({ url: WEB_URL })
    .then((cks) => {
      const token = (cks || []).find((c) => c.name === 'jamony_token')
      const req = net.request({ url: `${WEB_URL}/api/telemetry/events`, method: 'POST', session: session.defaultSession })
      req.setHeader('Content-Type', 'application/json')
      if (token) req.setHeader('Cookie', `jamony_token=${token.value}`)
      req.on('response', (resp) => {
        resp.on('data', () => {})  // 必须消费 body 否则连接挂起
        resp.on('end', () => {
          if (resp.statusCode >= 200 && resp.statusCode < 300) finish()
          else fail()
        })
      })
      req.on('error', fail)
      req.end(JSON.stringify({ events: batch, v: app.getVersion(), platform: process.platform }))
    })
    .catch(fail)
}

// ---- 状态机 core 实例化（纯逻辑在 respawn-state.js；此处注入副作用实现） ----
const respawn = createRespawnCore({
  log: (...a) => console.log(...a),
  // 1116 修复: 武装=「有房在身」而非「进程活着」。P2.1.2 清壳会把 jamsoulProcess 置 null,
  // 旧判据让 >35s 断网的网回换防在 attemptRespawn 门口静默折返(卡死根因,矩阵⑤ 40s 轮定罪)。
  // 进程活性由 hasProcess()/心跳自然表达,不属武装语义;currentRoom 保留——网页 session
  // 核验「已不在房」后清空 currentRoom,此时不复活才是正确行为(第5轮 L2 移除场景)。
  isArmed: () => !!(currentRoom && !isQuitting && mainWindow && !mainWindow.isDestroyed()),
  hasProcess: () => !!jamsoulProcess,
  sendBanner,
  sendRecovered,
  telemetry: telemetryEnqueue,
  checkRoomAlive,   // 声明提升: 定义在下方,运行时引用
  fetchTicket,      // 1119: 换防复活前领新票(同上,声明提升)
  killForRespawn,   // 同上
  identifyBindIf,
  launchJamsoul,
  onOnlineSideEffect: () => {
    telemetryFlush()  // 断网期间攒的遥测补报
    // 1113 P2.1.1: 网回自动回家——SPA 若在断网窗口被顶到 offline.html,这里把它带回云端
    //（页面层 offline.html 自带 3s 自动重试+online 监听,此处是壳侧双保险：页面 JS 万一死掉仍有出口）
    if (mainWindow && !mainWindow.isDestroyed() && mainWindow.webContents.getURL().includes('offline.html')) {
      console.log('[jamony] P2.1.1: 网络恢复且当前在断网页，自动回家')
      mainWindow.loadURL(WEB_URL)
    }
  },
  onGiveUp: () => {
    pendingSelfhealGiveup = true  // 1118: 标记本次 exit=自愈放弃移交（web 走退出终局，不切听众）
    if (jamsoulProcess) {
      killJamsoul()  // exit handler 此时 phase=idle → jamsoul-exited 正常广播（带 reason）
    } else if (!isQuitting && mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('jamsoul-exited', { code: null, signal: null, reason: 'selfheal-giveup' })
      pendingSelfhealGiveup = false
    }
  },
})

// 闸③: 重生前查房——问 my-active-room 对房码+角色（1117 欢哥验2: 席位已失=离房人,不复活不回房;
// 1118 欢哥缝合怪案: 角色不限→角色三态——听众席不换防,壳强拉 jamsoul=双路音频+身份撕裂）。
// 返回 'musician'=我仍是这房的乐手(room_code+role 都对上);'listener'=席位在但是听众席(静默收兵,不拉 jamsoul);
// false=明确没了（无在房/房码不符=被L2移除或已换房,401 登出/封号）;null=不可判定（网络错误/超时/5xx）——照试，失败自然进退避。
// 旧版只查「房还在不在」:断网超线被移除后房常还在(他人护房),壳照复活 jamsoul=音频在而成员不在的撕裂态。
// （net.request + 显式读 cookie 塞请求头，照 sendLeaveRequest 模式——无 initiator 上下文，
//   SameSite=Lax 会扣下 jamony_token）
function checkRoomAlive() {
  return new Promise((resolve) => {
    if (!currentRoom) return resolve(false)
    const roomCode = String(currentRoom.roomCode).toUpperCase()
    let done = false
    let timer = null
    const finish = (v) => { if (!done) { done = true; if (timer) clearTimeout(timer); resolve(v) } }
    timer = setTimeout(() => finish(null), 5000)
    session.defaultSession.cookies.get({ url: WEB_URL })
      .then((cks) => {
        const token = (cks || []).find((c) => c.name === 'jamony_token')
        const req = net.request({ url: `${WEB_URL}/api/my-active-room`, method: 'GET', session: session.defaultSession })
        if (token) req.setHeader('Cookie', `jamony_token=${token.value}`)
        req.on('response', (resp) => {
          let body = ''
          resp.on('data', (c) => { body += c })
          resp.on('end', () => {
            try {
              const d = JSON.parse(body)
              if (resp.statusCode === 200 && d && d.ok) {
                const rc = d.room && String(d.room.room_code).toUpperCase()
                // 无在房/房码不符=席位已失(false);房码对上再分角色(乐手=换防/听众=静默收兵)
                finish(rc === roomCode ? (d.room.role === 'musician' ? 'musician' : 'listener') : false)
              } else if ([401, 403, 404].includes(resp.statusCode)) {
                finish(false)
              } else { finish(null) }
            } catch { finish(null) }
          })
        })
        req.on('error', () => finish(null))
        req.end()
      })
      .catch(() => finish(null))
  })
}

// jamony 1119: 领票——GET /api/rooms/:code/ticket(复活必领新票,壳零缓存=票绝对一次性,1119 决议)。
// 照 checkRoomAlive 模式(cookies.get→显式 Cookie 头,SameSite=Lax 判例);房码取 currentRoom(与查房同源)。
// 返回票串或 null(404 票务未启用/403 非乐手/429 冷却/网络败)——null=照发无票,服务端观察/强制档仲裁。
function fetchTicket() {
  return new Promise((resolve) => {
    if (!currentRoom || !currentRoom.roomCode) return resolve(null)
    const roomCode = String(currentRoom.roomCode).toUpperCase()
    let done = false
    let timer = null
    const finish = (v) => { if (!done) { done = true; if (timer) clearTimeout(timer); resolve(v) } }
    timer = setTimeout(() => finish(null), 5000)
    session.defaultSession.cookies.get({ url: WEB_URL })
      .then((cks) => {
        const token = (cks || []).find((c) => c.name === 'jamony_token')
        const req = net.request({ url: `${WEB_URL}/api/rooms/${encodeURIComponent(roomCode)}/ticket`, method: 'GET', session: session.defaultSession })
        if (token) req.setHeader('Cookie', `jamony_token=${token.value}`)
        req.on('response', (resp) => {
          let body = ''
          resp.on('data', (c) => { body += c })
          resp.on('end', () => {
            try {
              const d = JSON.parse(body)
              finish(resp.statusCode === 200 && d && d.ok && d.ticket ? d.ticket : null)
            } catch { finish(null) }
          })
        })
        req.on('error', () => finish(null))
        req.end()
      })
      .catch(() => finish(null))
  })
}

// 自愈换防的杀: SIGTERM 优雅 → 等 exit（≤2.5s）→ SIGKILL 兜底。
// （不动 killJamsoul/killTimer——那条路是用户主动杀，这条是机器换防，互不干扰）
function killForRespawn() {
  const dying = jamsoulProcess
  if (!dying) return Promise.resolve()
  return new Promise((resolve) => {
    dying.kill('SIGTERM')
    const t = setTimeout(() => {
      try { dying.kill('SIGKILL') } catch (_) {}
      if (jamsoulProcess === dying) jamsoulProcess = null
      resolve()
    }, 2500)
    dying.once('exit', () => { clearTimeout(t); resolve() })
  })
}


// jamony: 退出前同步发 leave 给服务器（主进程发，不依赖 renderer beforeunload 的竞态）
// 用 net 模块 + 默认 session（自动携带 httpOnly cookie 鉴权）；有界 3s 超时，失败也不阻塞退出
function sendLeaveRequest() {
  return new Promise((resolve) => {
    if (!currentRoom) return resolve(false)
    const { roomCode, userId } = currentRoom
    console.log(`[jamony] Sending leave for room ${roomCode} (user ${userId})`)
    let done = false
    const finish = (ok) => { if (!done) { done = true; currentRoom = null; resolve(ok) } }
    const timer = setTimeout(() => { console.log('[jamony] leave request timeout (3s)'); finish(false) }, 3000)
    // 1012 修（叉窗确认后房间不散+重开变漫游态，nginx 实测 leave 401 定罪）：net.request 无 initiator 上下文，
    // Electron39/Chromium142 按 SameSite=Lax 扣下 jamony_token（老 Electron35 不执行=10-03 换代后悄悄断）。
    // 渲染进程同源 fetch 不受影响（心跳一路 200）。修=显式读 cookie 塞请求头，绕开 SameSite 语义一劳永逸。
    session.defaultSession.cookies.get({ url: WEB_URL })
      .then((cks) => {
        const token = (cks || []).find((c) => c.name === 'jamony_token')
        const req = net.request({ url: `${WEB_URL}/api/rooms/${roomCode}/leave`, method: 'POST', session: session.defaultSession })
        req.setHeader('Content-Type', 'application/json')
        if (token) req.setHeader('Cookie', `jamony_token=${token.value}`)
        req.on('response', (resp) => {
          clearTimeout(timer)
          console.log(`[jamony] leave request done status=${resp.statusCode}`)
          finish(resp.statusCode >= 200 && resp.statusCode < 300)
        })
        req.on('error', (e) => { clearTimeout(timer); console.log('[jamony] leave request error:', e.message); finish(false) })
        req.write(JSON.stringify({ userId }))
        req.end()
      })
      .catch((e) => { clearTimeout(timer); console.log('[jamony] cookie read fail:', e.message); finish(false) })
  })
}

// ══════════════════════════════════════
// IPC 处理 — 来自网页的 JOIN_ROOM 请求
// ══════════════════════════════════════
ipcMain.on('join-room', async (_event, payload) => {
  console.log(`[jamony] IPC join-room received:`, payload)

  if (!payload || !payload.serverIp || !payload.port) {
    console.error('[jamony] Invalid join-room payload:', payload)
    return
  }

  // 1123 断网窗口内硬刷新死锁修复: 进程在≠活着。断网→硬刷→快回网的组合下,
  // jamsoul 卡重连循环地狱(票已消费,无票=零回应=永不进门也永不报死),排重
  // (launchJamsoul alreadyRunning)会让手里带新票的 join-room 撞铁门,web 永远等不来分轨。
  // 判据=心跳不新鲜(FAMINE_MS 窗口内无 JAMONY_DELAY/从未跳过)→ 先杀再起,本张新票直接生效;
  // 心跳活跃(正常网下漫游回房/硬刷新,推流正欢)→ 不杀,照旧走排重无缝复用,原路径零改动
  // ⚠️必须在 rearm 之前:rearm 清 connectedAt(新周期语义),检查在 rearm 后=锚点必为零=必杀
  //   (1123晚欢哥实测暴露:每次回房/刷新playing都杀jamsoul——修复路径全绿但正常路径没测的教训)
  if (jamsoulProcess && !respawn.isHeartbeatFresh()) {
    console.log('[jamony] 1123: join-room 撞僵尸(心跳不新鲜)——先杀再起(带新票)')
    pendingJoinRespawnKill = true
    await killForRespawn()
  }

  // 1112 P2/P2.1: 缓存 spawn 参数 + 自愈重武装（新的一次主动调起 = 新周期；顺带作废上一轮残留流程）
  respawn.rearm({ serverIp: payload.serverIp, port: payload.port, nickname: payload.nickname })  // 缓存+重武装(作废上一轮残留;票不缓存——复活必领新票,1119 决议)

  // 1112 P1: spawn 前异步识别物理网卡(无 VPN≈几十 ms;有 VPN 多一次预检;绝不卡 UI)。
  // 结果走 jamsoul-launched 事件回传,handler 异步化不影响反馈链。
  const bindIf = await identifyBindIf(payload.serverIp)
  launchJamsoul(payload.serverIp, payload.port, payload.nickname, bindIf, payload.ticket)  // 1119: 首次调起带网页领的票
  // jamony 09-30: 不再无条件报成功——结果由 launchJamsoul 3 秒存活确认后发（真启动成功才 ok:true）
})

// 来自网页的 KILL_JAMSOUL 请求（断开合奏时）
ipcMain.on('kill-jamsoul', () => {
  console.log('[jamony] IPC kill-jamsoul received')
  respawn.suppress()  // 1112 P2 闸①: 主动杀绝不复活
  killJamsoul()
})

// 1118 黑洞终局弹窗点击(断网分支): 网页请求落「乐器没插线」兜底页(offline.html)
// ——页面自带 3s 自动重试+online 回家(P2.1.1),网回自动回云端,无需额外逻辑
ipcMain.on('show-fallback-page', () => {
  if (mainWindow && !mainWindow.isDestroyed()) {
    console.log('[jamony] IPC show-fallback-page: 落兜底页(offline.html)')
    mainWindow.loadFile(path.join(__dirname, 'offline.html'))
  }
})

// 1112 P2.1: renderer 网络事件（preload 监听 window online/offline 原生事件转发——
// Chromium 内核网络监听零延迟,拔线/断WiFi/VPN 开关的瞬间即知,优于任何轮询）
ipcMain.on('net-online', () => { respawn.onNetOnline() })
ipcMain.on('net-offline', () => { respawn.onNetOffline() })

// 1110 分享外链: 渲染进程请求跳系统浏览器(微博分享页等)——壳内 webRequest 白名单会拦外域,
// openExternal 不经渲染进程加载;主进程侧协议+域白名单再验一次,防 IPC 被污染打开任意页
ipcMain.on('open-external', (_event, url) => {
  // 1229 体检②: 抽共用 openExternalWhitelisted(与 setWindowOpenHandler 同闸)
  openExternalWhitelisted(url)
})

// jamony 08-27 调试: 手动弹 jamsoul 反馈保护弹窗（验收用, testfeedback 指令走 stdin）
ipcMain.on('test-feedback', () => {
  console.log('[jamony] IPC test-feedback received')
  sendToJamsoul({ cmd: 'testfeedback' })
})

// jamony: 网页进入/离开房间 → 主进程缓存当前房间（退出时据此发 leave）
ipcMain.on('enter-room', (_event, payload) => {
  currentRoom = (payload && payload.roomCode && payload.userId) ? { roomCode: payload.roomCode, userId: payload.userId } : null
  isLastMusician = false  // 进新房间重置（防上个房间残留）
  console.log('[jamony] entered room:', currentRoom)
})
ipcMain.on('leave-room', () => {
  respawn.suppress()  // 1112 P2 闸①: 离房绝不复活
  currentRoom = null
  isLastMusician = false
  console.log('[jamony] left room (main cache cleared)')
})
// jamony: 前端告知当前是否唯一合奏者 → 缓存（供叉 jamony/dock 退出弹窗选文案）
ipcMain.on('set-last-musician', (_event, payload) => {
  isLastMusician = !!(payload && payload.value)
  console.log('[jamony] isLastMusician:', isLastMusician)
})

// 1129 Win 关闭方式：设置页「关闭jamony窗口时最小化到系统托盘」开关的读写
// （仅 Windows 壳有这两个接口——preload 暴露 getCloseBehavior/setCloseBehavior；开=立即建托盘图标，关=立即移除）
// 1201 欢哥令: ASIO 前置闸——建房/合奏加入前壳侧查注册表(HKLM\SOFTWARE\ASIO 64位视图,
// 与 x64 jamsoul 枚举驱动的同一张表:查到零=jamsoul 必然弹英文框拒跑,同源同表零误伤)。
// 每次现查不缓存(用户可能刚装完 ASIO4ALL 还开着 jamony);非 win32 恒真;
// 浏览器/旧壳无此 IPC → 网页侧 undefined 放行(向后兼容)。
ipcMain.handle('check-asio', async () => {
  if (process.platform !== 'win32') return true
  return new Promise((resolve) => {
    execFile('reg', ['query', 'HKLM\\SOFTWARE\\ASIO'], (err, stdout) => {
      if (err) return resolve(false) // 键不存在 = 零驱动
      const has = /^HKEY_LOCAL_MACHINE\\SOFTWARE\\ASIO\\./m.test(stdout)
      console.log(`[jamony] check-asio: ${has ? '有' : '无'} ASIO 驱动`)
      resolve(has)
    })
  })
})
ipcMain.handle('get-close-behavior', () => process.platform === 'win32' && closeBehavior === 'tray')
ipcMain.handle('set-close-behavior', (_event, enabled) => {
  if (process.platform !== 'win32') return false
  const on = enabled === true
  writeCloseBehavior(on ? 'tray' : 'quit')
  if (on) createTray()
  else destroyTray()
  console.log('[jamony] 设置页切换关闭方式:', closeBehavior)
  return on
})

// ═══ 1205 缓存主权(设置页「jamony设置」节,Win+Mac 同款):占用查询/一键清理/上限读写 ═══
ipcMain.handle('get-cache-size', async () => {
  try { return await session.defaultSession.getCacheSize() } catch (e) { console.log('[jamony] 缓存占用查询失败:', e.message); return -1 }
})
ipcMain.handle('clear-cache', async () => {
  try { await session.defaultSession.clearCache(); console.log('[jamony] 设置页清理缓存完成'); return true } catch (e) { console.log('[jamony] 清理缓存失败:', e.message); return false }
})
ipcMain.handle('get-cache-cap', () => cacheCapMB)
ipcMain.handle('set-cache-cap', (_event, mb) => {
  if (!CACHE_CAP_OPTIONS_MB.includes(mb)) return cacheCapMB
  cacheCapMB = mb
  try { fs.writeFileSync(CACHE_CAP_FILE, JSON.stringify({ capMB: cacheCapMB })) } catch (e) { console.log('[jamony] 缓存上限写入失败:', e.message) }
  console.log('[jamony] 缓存上限 =', mb, 'MB(重启 jamony 后生效)')
  return cacheCapMB
})

// ══════════════════════════════════════
// 生命周期
// ══════════════════════════════════════
app.whenReady().then(() => {
  if (!isPrimaryInstance) return  // 1129 防双开：第二个实例只负责唤醒已开的那个（second-instance），自己退出
  readCloseBehavior()
  createWindow()
  startUpdateChecker()  // 1031 壳自动更新：启动 5s 后首查+每 4h 对账（欢哥裁定架构）
  if (closeBehavior === 'tray') createTray()  // 1129：选了托盘的用户，图标从启动起常驻
})

// 1129 防双开：再点一次图标 → 调回已开的窗口（收在托盘里也能调出）
app.on('second-instance', () => {
  console.log('[jamony] 已有实例在运行，调回窗口')
  revealMainWindow()
})

// 退出 jamony 时：在房间（合奏者或听众）弹窗确认 + SIGKILL；不在房间直接退
let isQuitting = false
app.on('before-quit', (e) => {
  // 1129：已有确认弹窗开着（叉窗确认/更新确认）时又来了退出请求（如托盘退出）→ 不叠窗，这次请求作罢
  if (closeDialogOpen) { e.preventDefault(); appQuitting = false; return }
  respawn.suppress()  // 1112 P2 闸①: 退出意图即作废自愈（取消弹窗取消后 P2 由下次断线重新武装）
  if (isQuitting) { killJamsoul(true); return }
  const isInRoom = mainWindow && !mainWindow.isDestroyed() && mainWindow.webContents.getURL().includes('/room')
  if (jamsoulProcess || isInRoom || currentRoom) {  // 1130 mac 欢哥案:听众漫游态(无jamsoul、URL非/room)只有currentRoom醒着——补第三元,与close/:625、更新/:482全文件对齐;直退不发leave=重启残留旁听态同根
    e.preventDefault()
    isQuitting = true
    revealMainWindow()  // 1130 mac：红叉收窗后 Cmd+Q 退出——确认弹窗以 mainWindow 为父，窗藏着弹窗看不见（Win 托盘退出同款处理，幂等）
    quitConfirmDialog().then(async ({ response }) => {
      if (response === 0) {
        await sendLeaveRequest()  // jamony: 主进程先可靠发 leave（有界3s），再退出
        killJamsoul(true)
        if (mainWindow && !mainWindow.isDestroyed()) mainWindow.close()
        else { destroyTray(); app.exit() }
      } else {
        isQuitting = false
        appQuitting = false  // 1129：托盘退出被取消 → 回到可继续收窗的状态
      }
    }).catch(() => { killJamsoul(true); destroyTray(); app.exit() })
  } else {
    isQuitting = true  // 1130 mac：放行 quit 后窗口 close 事件须据此跳过 darwin 收窗分支，否则窗关不掉 quit 永远走不完（Win 侧无感：此时窗已关）
    killJamsoul(true)
  }
})

// 1129：退出时移除托盘图标，防幽灵图标
app.on('will-quit', () => destroyTray())

// 关闭窗口 → 退出整个应用（连带杀掉 jamsoul）
app.on('window-all-closed', () => {
  app.quit()
})

app.on('activate', () => {
  if (BrowserWindow.getAllWindows().length === 0) {
    createWindow()
  } else {
    revealMainWindow()  // 1130 mac：红叉收窗（hide，窗口还在只是藏了）→ 点 Dock 图标唤回；无窗分支=彻底退出态兜底（理论不可达，backstop）
  }
})
