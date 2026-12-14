"use client"

import { useCallback, useEffect, useRef, useState } from "react"
import QRCode from "qrcode"

// 1210 付费协议(与 login-modal 同款轻渲染): markdown 剥井号/加粗星号 + 文档头抽取(标题/版本行居中)
const plainText = (md: string) => md.replace(/^#{1,6}\s*/gm, "").replace(/\*\*/g, "")
function splitDocTitle(md: string): { title: string; meta: string; body: string } {
  const lines = md.split("\n")
  for (let i = 0; i < lines.length; i++) {
    const t = lines[i].trim()
    if (!t) continue
    if (/^#{1,6}\s+/.test(t)) {
      let meta = ""
      let rest = lines.slice(i + 1)
      for (let j = 0; j < rest.length; j++) {
        const n = rest[j].trim()
        if (!n) continue
        if (/^版本[:：]/.test(plainText(n))) {
          meta = plainText(n)
          rest = rest.slice(j + 1)
        }
        break
      }
      return { title: plainText(t), meta, body: plainText(rest.join("\n").replace(/^\n+/, "")) }
    }
    return { title: "", meta: "", body: plainText(md) }
  }
  return { title: "", meta: "", body: plainText(md) }
}
import { useAuth } from "@/lib/auth-context"
import { PlanBadge } from "@/components/jamony/plan-badge"

// 1208 付费: 付费页弹窗(八触发点共用: 建房/进房选乐手/房内切乐手/公告额度 + 场6 个人主页/下拉菜单徽章主动入口)
// 1209 场6 视觉终稿 v2(欢哥两轮批): 双栏长方形(左=档位Tab+价格+权益, 右=常驻支付区, 码随选择刷新——网易云/B站/百度同款骨架)
//   ×jamony宪法: 黑底#0D0D0D/品牌玫红#FF33AA选中系(金=身份徽章专属, 选中框不用金)/权益对勾绿#7BE495
//   三档Tab: 免费用户(对照)/VIP会员/SVIP会员(期货敬请期待); 闸关(promo)=单栏告知页(已验收毕形态)
// 遮罩点外关闭须「按下+松开都在遮罩」; 轮询中禁 Esc/✕(支付不允逃逸)
let downOnOverlay = false

const VIP_BENEFITS = [
  "创建合奏房间 / 以合奏者身份进房",
  "jam魔盒：鼓机 / 乐谱共享 / Program / 灵感进程",
  "效果器机架：7款常用吉他效果",
  "房间内分轨录音",
  "发表录音作品",
  "不限量发布公告牌",
]

const FREE_BENEFITS = [ // 1209 欢哥定稿文案
  "每月可发布 1 条公告牌",
  "浏览 / 评论公告牌",
  "浏览 / 试听 / 评论 / 下载（需作品发表者开放下载权限）全部作品",
  "以听众身份进入房间",
  "关注 / 私信 等基础功能",
]

const SVIP_BENEFITS = [
  "含 VIP 会员全部权益",
  "AI 乐手陪练(2027 上线)",
]

const TAB_LABEL: Record<string, string> = { free: "免费用户", vip: "VIP 会员", svip: "SVIP 会员" }
// 1209 欢哥令: 三档主题色——免费白/VIP黄绿(对勾同源#7BE495)/SVIP品牌玫红
const TAB_THEME: Record<string, { color: string; bg: string }> = {
  free: { color: "#FFFFFF", bg: "rgba(255,255,255,0.08)" },
  vip: { color: "#BBEE00", bg: "rgba(187,238,0,0.08)" }, // 1209 欢哥令: 听众左栏「切为合奏者」同源绿
  svip: { color: "#FF33AA", bg: "rgba(255,51,170,0.07)" },
}
const PERIOD_LABEL: Record<string, string> = { monthly: "月度", yearly: "年度" }

type PlansResp = {
  ok: boolean
  promo: boolean
  promoBanner: string
  plans: Record<string, { name: string; prices: Record<string, number> }>
  channels?: string[]
}

const CHANNEL_LABEL: Record<string, string> = { wechat_pay: "微信支付", alipay: "支付宝", mock: "模拟支付(测试)" } // 1210: 渠道双按钮已删, 留档备用


export function PaywallModal({ open, onClose, reason, onPaid }: {
  open: boolean
  onClose: () => void
  reason?: string
  onPaid?: () => void
}) {
  const { user, refreshUser } = useAuth()
  const [plans, setPlans] = useState<PlansResp | null>(null)
  const [tab, setTab] = useState<"free" | "vip" | "svip">("vip")
  const [period, setPeriod] = useState<string>("")
  const [qrDataUrl, setQrDataUrl] = useState("")
  const [paid, setPaid] = useState(false)
  const [error, setError] = useState("")
  const [busy, setBusy] = useState(false)
  const [scanned, setScanned] = useState(false) // 1210 场6: 已扫码支付中(USERPAYING)→码上蒙版
  const [expired, setExpired] = useState(false) // 1210 欢哥令: 5min轮询超时→码上蒙版「已过期点击刷新」(竞品同款, 点码即换码免切档)
  const [docOpen, setDocOpen] = useState(false) // 1210 付费协议弹窗(非必选纯提醒, 欢哥定稿)
  const [docText, setDocText] = useState("")
  const [lastChannel, setLastChannel] = useState("") // 换档自动重下单时沿用用户已选通道(聚合码时代=默认通道)
  const pollRef = useRef<ReturnType<typeof setInterval> | null>(null)

  const stopPoll = useCallback(() => { if (pollRef.current) { clearInterval(pollRef.current); pollRef.current = null } }, [])

  useEffect(() => {
    if (!open) return
    const h = (e: KeyboardEvent) => { if (e.key === "Escape") onClose() }
    window.addEventListener("keydown", h)
    return () => window.removeEventListener("keydown", h)
  }, [open, onClose, paid])

  // 打开时拉档位配置(一次); 默认 tab=当前有价最高档(现=VIP), 价格默认选年卡(长周期引导)
  useEffect(() => {
    if (!open || plans) return
    fetch("/api/billing/plans", { credentials: "include" })
      .then((r) => r.json())
      .then((d: PlansResp) => {
        setPlans(d)
        const prices = d.plans?.vip?.prices || {}
        setPeriod(prices.yearly ? "yearly" : Object.keys(prices)[0] || "")
      })
      .catch(() => setPlans({ ok: false, promo: true, promoBanner: "限时免费", plans: {} }))
  }, [open, plans])

  useEffect(() => { if (!open) { stopPoll(); setQrDataUrl(""); setPaid(false); setError(""); setBusy(false); setScanned(false); setExpired(false) } }, [open, stopPoll])

  // 1210 场6(欢哥令): 打开即出码——配置加载完(VIP+有价)自动下单渲染二维码, 码随换档/换通道实时刷新(网易云同款)
  useEffect(() => {
    if (!open || !plans || plans.promo) return
    if (tab !== "vip" || !period) return
    if (qrDataUrl || paid || busy || pollRef.current) return
    const ch = channels.includes("wechat_pay") ? "wechat_pay" : channels[0]
    if (ch) startOrder(ch)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, plans, tab, period])
  useEffect(() => stopPoll, [stopPoll])

  const startOrder = async (channel: string, overridePeriod?: string) => {
    const p = overridePeriod || period
    if (busy || !p || tab !== "vip") return
    setBusy(true)
    setError("")
    try {
      const res = await fetch("/api/billing/orders", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ plan: tab, period: p, channel }),
      })
      const d = await res.json()
      if (!d.ok) { setError(d.msg || "下单失败"); setBusy(false); return }
      setQrDataUrl("")
      setScanned(false)
      setExpired(false)
      setLastChannel(channel)
      // 1210 场6·聚合码(欢哥定稿): 双通道合一——码内容=短链页 /pay/:orderId, 微信/支付宝各扫各的
      // (微信内OAuth→JSAPI直拉 / 支付宝内302唤起, 通道由扫码方定), 不再分渠道出码、不再跳系统浏览器
      setQrDataUrl(await QRCode.toDataURL(d.payPage || d.payContent, { width: 180, margin: 1, color: { dark: "#000000", light: "#FFFFFF" } }))
      stopPoll()
      pollRef.current = setInterval(async () => {
        try {
          const r = await fetch(`/api/billing/orders/${d.orderId}`, { credentials: "include" })
          const q = await r.json()
          if (q.ok && q.order?.status === "paid") {
            stopPoll()
            setPaid(true)
            onPaid?.()
            refreshUser() // 1210: 全局身份自动翻面(徽章/plan即时, 免整窗刷新)
          }
          if (q.ok && q.scanned) setScanned(true)
        } catch { /* 轮询瞬断忽略, 下轮再试 */ }
      }, 3000)
      // 1210 欢哥令: 超时不撤码——码上盖「已过期点击刷新」蒙版(竞品同款); 点击重新下单=复用窗口内同单/过期关旧下新, 免切档绕圈
      setTimeout(() => { if (pollRef.current) { stopPoll(); setExpired(true) } }, 5 * 60 * 1000)
    } catch {
      setError("网络错误")
    }
    setBusy(false)
  }

  // 1210 修复: 点击「支付中」蒙版=重置+立即重新下单(旧版仅清状态靠渠道按钮重启, 按钮已删=死胡同——欢哥实弹抓获: 旧码没了新码不出)
  const resetPay = () => {
    stopPoll(); setQrDataUrl(""); setPaid(false); setError(""); setScanned(false); setExpired(false)
    startOrder(lastChannel || (channels.includes("wechat_pay") ? "wechat_pay" : channels[0]))
  }

  // 1210 付费协议(欢哥定稿: 非必选纯提醒, 网易/百度网盘同款): 拉当前版全文弹窗展示(缓存一次)
  const openDoc = async () => {
    try {
      if (!docText) {
        const r = await fetch("/api/agreements", { credentials: "include" })
        const d = await r.json()
        if (d.ok && d.membershipAgreement) setDocText(d.membershipAgreement.content)
      }
      setDocOpen(true)
    } catch { /* 网络失败静默, 点开再试 */ }
  }

  if (!open) return null

  const vipPrices = plans?.plans?.vip?.prices || {}
  const purchasable = !plans?.promo && Object.keys(vipPrices).length > 0
  const channels = plans?.channels || []
  const monthly = vipPrices.monthly
  const yearly = vipPrices.yearly
  const yearOriginal = monthly && yearly ? monthly * 12 : null
  const yearPerMonth = yearly ? Math.round(yearly / 12) : null
  const currentPrice = vipPrices[period]
  const paying = !!pollRef.current
  const benefits = tab === "free" ? FREE_BENEFITS : tab === "svip" ? SVIP_BENEFITS : VIP_BENEFITS

  return (
    <div
      className="fixed inset-0 z-[1200] flex items-center justify-center bg-black/60"
      onMouseDown={(e) => { downOnOverlay = e.target === e.currentTarget }}
      onClick={(e) => { if (e.target === e.currentTarget && downOnOverlay) onClose() }}
    >
      <div
        className={`relative rounded-[10px] border p-5 ${purchasable ? "w-[640px]" : "w-[400px]"} max-w-[92vw]`}
        style={{ background: "#0D0D0D", borderColor: "#1A1A1A" }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* 右上关闭(1210 欢哥令: 常显——常驻码形态下轮询常在, 旧「支付中隐藏」会永久吞掉✕; pending 单 15min 生命周期兜底) */}
        <button onClick={onClose} aria-label="关闭"
          className="absolute right-3 top-3 z-10 rounded-md px-1.5 py-0.5 text-sm transition-colors hover:brightness-150"
          style={{ color: "#A6A6A6" }}>✕</button>

        {/* 头部条: 头像 + 昵称 + 身份徽章 + 期限(三态文案) */}
        <div className="flex items-center gap-3 border-b pb-3" style={{ borderColor: "#1A1A1A" }}>
          {user ? (
            <>
              {user.avatarUrl ? (
                <img src={user.avatarUrl} alt="" className="h-10 w-10 rounded-full object-cover" />
              ) : (
                <div className="flex h-10 w-10 items-center justify-center rounded-full text-sm"
                  style={{ background: "#1E1E1E", color: "#A6A6A6" }}>
                  {(user.nickname || "?").slice(0, 1)}
                </div>
              )}
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-1.5">
                  <span className="truncate text-sm font-medium text-white">{user.nickname}</span>
                  <PlanBadge plan={user.plan} promo={user.promo} />
                </div>
                <p className="mt-0.5 truncate text-[11px]" style={{ color: "#A0A0A0" }}>
                  {user.plan === "vip" || user.plan === "svip"
                    ? `有效期至 ${user.planExpiresAt || "—"}，购买后顺延`
                    : user?.promo
                      ? "限时免费期间，可使用 jamony 所有功能。"
                      : "当前为免费用户，升级后解锁对应会员权益。"}
                </p>
              </div>
            </>
          ) : (
            <span className="text-sm" style={{ color: "#A6A6A6" }}>未登录</span>
          )}
        </div>

        {reason && <p className="mt-3 text-sm leading-relaxed" style={{ color: "#B4B4B4" }}>{reason}</p>}

        {purchasable ? (
          /* ===== 收银台: 双栏(左=档位Tab+价格+权益 / 右=常驻支付区) ===== */
          <div className="mt-4 flex gap-5">
            <div className="min-w-0 flex-1">
              {/* 三档 Tab */}
              <div className="flex gap-2">
                {(["free", "vip", "svip"] as const).map((t) => (
                  <button key={t} onClick={() => { setTab(t); resetPay() }} disabled={busy}
                    className={`flex-1 rounded-[10px] border px-2 py-1.5 text-sm font-semibold transition-all active:scale-[0.98] disabled:opacity-60 ${tab === t ? "font-bold" : "hover:border-[#3A3A3A]"}`}
                    style={tab === t
                      ? { borderColor: TAB_THEME[t].color, background: TAB_THEME[t].bg, color: TAB_THEME[t].color }
                      : { borderColor: "#2A2A2A", color: "#909090" }}>
                    {TAB_LABEL[t]}
                  </button>
                ))}
              </div>

              {/* 价格选择(仅 VIP 有价; 免费/SVIP 无价格区) */}
              {tab === "vip" && Object.keys(vipPrices).length > 1 && (
                <div className="mt-3 flex gap-2.5">
                  {Object.entries(vipPrices).map(([k, v]) => {
                    const selected = period === k
                    return (
                      <button key={k} disabled={busy} onClick={() => {
                        if (k === period) return
                        setPeriod(k)
                        if ((qrDataUrl) && lastChannel && !busy) startOrder(lastChannel, k) // 1210 场6: 换档静默重下单, 码实时切换(竞品手感)
                        else resetPay()
                      }}
                        className={`relative flex-1 rounded-[10px] border px-3 pb-2.5 pt-3 text-left transition-all active:scale-[0.98] ${selected ? "" : "hover:border-[#3A3A3A]"}`}
                        style={selected
                          ? { borderColor: TAB_THEME[tab].color, background: `linear-gradient(180deg, ${TAB_THEME[tab].bg}, rgba(255,255,255,0.01))` }
                          : { borderColor: "#2A2A2A" }}>
                        {k === "yearly" && yearPerMonth != null && (
                          <span className="absolute -top-2 left-2.5 rounded-md px-1.5 py-0.5 text-[10px] font-bold"
                            style={{ background: TAB_THEME[tab].color, color: "#0D0D0D" }}>约¥{(yearPerMonth / 100).toFixed(0)}/月</span>
                        )}
                        <p className="text-xs" style={{ color: selected ? TAB_THEME[tab].color : "#A6A6A6" }}>{PERIOD_LABEL[k] || k}</p>
                        <p className="mt-1 text-lg font-bold" style={{ color: selected ? TAB_THEME[tab].color : "#EAEAEA" }}>
                          ¥{(v / 100).toFixed(v % 100 === 0 ? 0 : 2)}
                        </p>
                        {k === "yearly" && yearOriginal != null && (
                          <p className="mt-0.5 text-xs line-through" style={{ color: "#666" }}>¥{(yearOriginal / 100).toFixed(0)}</p>
                        )}
                      </button>
                    )
                  })}
                </div>
              )}

              {/* 权益列表 */}
              <ul className="mt-4 space-y-1.5">
                {benefits.map((b) => (
                  <li key={b} className="flex items-start gap-2 text-sm leading-relaxed" style={{ color: "#DEDEDE" }}>
                    <span className="mt-[3px] shrink-0 text-[11px] font-bold" style={{ color: "#7BE495" }}>✓</span>
                    <span>{b}</span>
                  </li>
                ))}
              </ul>
            </div>

            {/* 右栏: 常驻支付区(码/提示随左侧选择刷新) */}
            <div className="flex w-[216px] shrink-0 flex-col border-l pl-5" style={{ borderColor: "#1A1A1A" }}>
              {paid ? (
                /* 支付成功 */
                <div className="flex flex-1 flex-col items-center justify-center py-4">
                  <span className="text-2xl font-bold" style={{ color: "#7BE495" }}>✓</span>
                  <p className="mt-2 text-[15px] font-semibold text-white">开通成功</p>
                  <p className="mt-1 text-center text-xs" style={{ color: "#A6A6A6" }}>会员权益已生效</p>
                  <button onClick={onClose} className="mt-4 w-full rounded-[10px] px-4 py-1.5 text-sm font-medium text-white transition-all active:scale-[0.97]"
                    style={{ background: "linear-gradient(135deg, #00AAFF, #9933FF)" }}>
                    开始使用
                  </button>
                </div>
              ) : tab === "free" ? (
                <div className="flex flex-1 flex-col items-center justify-center py-4">
                  <p className="text-sm" style={{ color: "#A6A6A6" }}>注册即享</p>
                  <p className="mt-1 text-sm" style={{ color: "#A6A6A6" }}>无需付费</p>
                </div>
              ) : tab === "svip" ? (
                <div className="flex flex-1 flex-col items-center justify-center py-4">
                  <p className="text-sm" style={{ color: "#A6A6A6" }}>敬请期待</p>
                </div>
              ) : (
                <>
                  {/* 所选方案+价格 */}
                  <div className="pt-1 text-center">
                    <p className="text-xs" style={{ color: "#A6A6A6" }}>{PERIOD_LABEL[period] || ""} VIP</p>
                    <p className="mt-0.5 text-2xl font-bold" style={{ color: TAB_THEME[tab].color }}>
                      ¥ {currentPrice != null ? (currentPrice / 100).toFixed(currentPrice % 100 === 0 ? 0 : 2) : "—"}
                    </p>
                    {/* 1209 场4定稿+欢哥令: 高亮白、支付按钮上方显著位; 点支付=确认动作(合规豁免要件) */}
                    <p className="mt-2 text-center text-xs text-white">付费服务为虚拟服务，不支持退款。请确认后再支付。</p>
                  </div>
                  {/* 码/提示/通道(1210 欢哥令: 上移贴近不退文案) */}
                  <div className="mt-2 flex flex-col items-center">
                    {qrDataUrl ? (
                      <div className="relative">
                        <img src={qrDataUrl} alt="支付二维码" className="h-[140px] w-[140px] rounded-[10px] bg-white p-1" />
                        {scanned && !expired && (
                          <button onClick={resetPay} className="absolute -inset-[3px] flex flex-col items-center justify-center rounded-[13px] bg-black/85 text-center">
                            <span className="block px-3 text-base text-white">支付中</span>
                            <span className="mt-1 block px-3 text-xs leading-relaxed text-white">如遇问题请点击<br />二维码刷新重试</span>
                          </button>
                        )}
                        {expired && (
                          <button onClick={() => startOrder(lastChannel || (channels.includes("wechat_pay") ? "wechat_pay" : channels[0]))} className="absolute -inset-[3px] flex flex-col items-center justify-center rounded-[13px] bg-black/85 text-center">
                            <span className="px-3 text-xs leading-relaxed text-white">二维码已过期<br />点击刷新</span>
                          </button>
                        )}
                      </div>
                    ) : (
                      // 1210 场6·欢哥令: 删渠道双按钮(场3"双按钮先通"历史形态, 聚合码时代打开即自动下单=只剩闪现占位无功能);
                      // 码区固定 140×140 骨架格, 码到即填同格零跳动(不加载-渲染-占位三段变)
                      <div className="h-[140px] w-[140px] rounded-[10px] bg-white/5" />
                    )}
                    {/* 1210 欢哥令: logo行**常驻**(码未出也渲染)——骨架格140×140等高+此行常在=窗口按终态定尺寸零跳动;
                        双通道标识纯展示(通道由扫码方定); 官方素材欢哥1210提供(微信=绿气泡+透对勾定版20px/支付宝=蓝底白「支」16px); ?v破壳缓存(favicon判例) */}
                    <div className="mt-2 flex items-center justify-center gap-1.5 text-[12px]" style={{ color: "#A6A6A6" }}>
                      <img src="/images/wxpay-mark.png?v=2" alt="微信支付" className="h-[20px] w-[20px]" draggable={false} />
                      <img src="/images/alipay-mark.png" alt="支付宝" className="h-[16px] w-[16px] rounded-[4px]" draggable={false} />
                      <span className="ml-1">扫码支付</span>
                    </div>
                    {/* 1210 付费协议(欢哥定稿): 非必选纯提醒, 协议名玫红可点弹全文(右栏窄, 显示名不带jamony防折行——库内正名不变) */}
                    <button onClick={openDoc} className="mt-1 text-[11px]" style={{ color: "#A6A6A6" }}>
                      开通前请阅读<span style={{ color: "#FF33AA" }}>《付费会员服务协议》</span>
                    </button>
                    {error && <p className="mt-2 text-center text-xs" style={{ color: "#FF5C5C" }}>{error}</p>}
                    {error && (
                      <button onClick={() => startOrder(lastChannel || (channels.includes("wechat_pay") ? "wechat_pay" : channels[0]))} className="mt-1 text-xs underline underline-offset-4" style={{ color: "#A6A6A6" }}>
                        重新尝试
                      </button>
                    )}
                  </div>
                </>
              )}
            </div>
          </div>
        ) : (
          /* ===== 告知页(闸关=已验收毕形态): 权益+限免注脚 ===== */
          <>
            <ul className="mt-3 space-y-1.5">
              {VIP_BENEFITS.map((b) => (
                <li key={b} className="flex items-start gap-2 text-sm leading-relaxed" style={{ color: "#DEDEDE" }}>
                  <span className="mt-[3px] shrink-0 text-[11px] font-bold" style={{ color: "#7BE495" }}>✓</span>
                  <span>{b}</span>
                </li>
              ))}
            </ul>
            <p className="mt-4 text-center text-xs" style={{ color: "#A6A6A6" }}>* 限免结束后，以上权益将失效。</p>
            <div className="mt-4 flex justify-end">
              <button onClick={onClose} className="rounded-[10px] px-4 py-1.5 text-sm font-medium text-white transition-all active:scale-[0.97]"
                style={{ background: "linear-gradient(135deg, #00AAFF, #9933FF)" }}>
                知道了
              </button>
            </div>
          </>
        )}
      </div>
      {/* 1210 付费协议全文弹窗(admin 查看弹窗同款排版: 标题+版本行居中/正文 pre-wrap 滚动) */}
      {docOpen && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/80 p-6" onClick={() => setDocOpen(false)}>
          <div className="flex max-h-[80vh] w-full max-w-[560px] flex-col overflow-hidden rounded-2xl border border-[#2A2A2A] bg-[#0D0D0D]" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between border-b border-[#1F1F1F] px-5 py-3">
              <span className="text-sm font-medium text-white">{splitDocTitle(docText).title || "jamony 付费会员服务协议"}</span>
              <button onClick={() => setDocOpen(false)} className="text-lg text-[#9A9A9A] transition-colors hover:text-white">×</button>
            </div>
            <div className="overflow-y-auto px-5 py-4">
              {/* 1210 欢哥令: 正文区最上方完整标题(居中加大加粗, agreement-doc-page 同款排版) */}
              <h2 className="mb-2 text-center text-xl font-bold text-white">《jamony 付费会员服务协议》</h2>
              {splitDocTitle(docText).meta && <p className="mb-3 text-center text-xs text-[#A6A6A6]">{splitDocTitle(docText).meta}</p>}
              <p className="whitespace-pre-wrap text-[13px] leading-relaxed text-[#E0E0E0]">{splitDocTitle(docText).body}</p>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
