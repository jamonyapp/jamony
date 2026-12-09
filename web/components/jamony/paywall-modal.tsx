"use client"

import { useCallback, useEffect, useRef, useState } from "react"
import QRCode from "qrcode"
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

const CHANNEL_LABEL: Record<string, string> = { wechat_pay: "微信支付", alipay: "支付宝", mock: "模拟支付(测试)" }


export function PaywallModal({ open, onClose, reason, onPaid }: {
  open: boolean
  onClose: () => void
  reason?: string
  onPaid?: () => void
}) {
  const { user } = useAuth()
  const [plans, setPlans] = useState<PlansResp | null>(null)
  const [tab, setTab] = useState<"free" | "vip" | "svip">("vip")
  const [period, setPeriod] = useState<string>("")
  const [qrDataUrl, setQrDataUrl] = useState("")
  const [payMsg, setPayMsg] = useState("")
  const [paid, setPaid] = useState(false)
  const [error, setError] = useState("")
  const [busy, setBusy] = useState(false)
  const [scanned, setScanned] = useState(false) // 1210 场6: 已扫码支付中(USERPAYING)→码上蒙版
  const [lastChannel, setLastChannel] = useState("") // 换档自动重下单时沿用用户已选通道
  const [displayChannel, setDisplayChannel] = useState("wechat_pay") // 渠道行视觉高亮(本地 mock 代打时按点击的 logo 亮)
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

  useEffect(() => { if (!open) { stopPoll(); setQrDataUrl(""); setPayMsg(""); setPaid(false); setError(""); setBusy(false) } }, [open, stopPoll])

  // 1210 场6(欢哥令): 打开即出码——配置加载完(VIP+有价)自动下单渲染二维码, 码随换档/换通道实时刷新(网易云同款)
  useEffect(() => {
    if (!open || !plans || plans.promo) return
    if (tab !== "vip" || !period) return
    if (qrDataUrl || payMsg || paid || busy || pollRef.current) return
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
      setLastChannel(channel)
      setDisplayChannel(channel)
      if (d.payType === "url") {
        window.open(d.payContent, "_blank")
        setPayMsg("已打开支付宝收银台，请在其中完成支付")
      } else {
        setQrDataUrl(await QRCode.toDataURL(d.payContent, { width: 180, margin: 1, color: { dark: "#000000", light: "#FFFFFF" } }))
        setPayMsg("请使用微信扫一扫完成支付")
      }
      stopPoll()
      pollRef.current = setInterval(async () => {
        try {
          const r = await fetch(`/api/billing/orders/${d.orderId}`, { credentials: "include" })
          const q = await r.json()
          if (q.ok && q.order?.status === "paid") {
            stopPoll()
            setPaid(true)
            onPaid?.()
          }
          if (q.ok && q.scanned) setScanned(true)
        } catch { /* 轮询瞬断忽略, 下轮再试 */ }
      }, 3000)
      setTimeout(() => { if (pollRef.current) { stopPoll(); setQrDataUrl(""); setPayMsg(""); setError("支付确认超时，如已付款请稍后刷新查看") } }, 5 * 60 * 1000)
    } catch {
      setError("网络错误")
    }
    setBusy(false)
  }

  const resetPay = () => { stopPoll(); setQrDataUrl(""); setPayMsg(""); setPaid(false); setError(""); setScanned(false) }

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
      className="fixed inset-0 z-[400] flex items-center justify-center bg-black/60"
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
                        if ((qrDataUrl || payMsg) && lastChannel && !busy) startOrder(lastChannel, k) // 1210 场6: 换档静默重下单, 码实时切换(竞品手感)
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
                      ¥{currentPrice != null ? (currentPrice / 100).toFixed(currentPrice % 100 === 0 ? 0 : 2) : "—"}
                    </p>
                    {/* 1209 场4定稿+欢哥令: 高亮白、支付按钮上方显著位; 点支付=确认动作(合规豁免要件) */}
                    <p className="mt-2 text-center text-xs text-white">付费服务为虚拟服务，不支持退款。请确认后再支付。</p>
                  </div>
                  {/* 码/提示/通道(1210 欢哥令: 上移贴近不退文案) */}
                  <div className="mt-2 flex flex-col items-center">
                    {qrDataUrl ? (
                      <div className="relative">
                        <img src={qrDataUrl} alt="支付二维码" className="h-[140px] w-[140px] rounded-[10px] bg-white p-1" />
                        {scanned && (
                          <button onClick={resetPay} className="absolute inset-0 flex flex-col items-center justify-center rounded-[10px] bg-black/70 text-center">
                            <span className="px-3 text-xs leading-relaxed text-white">支付中，如遇问题，<br />请点击二维码刷新后重试</span>
                          </button>
                        )}
                      </div>
                    ) : payMsg ? (
                      <p className="px-2 text-center text-sm leading-relaxed text-white">{payMsg}</p>
                    ) : (
                      <div className="w-full space-y-2">
                        {channels.map((c) => (
                          <button key={c} onClick={() => startOrder(c)} disabled={busy}
                            className="w-full rounded-[10px] px-3 py-2 text-sm font-medium text-white transition-all active:scale-[0.97] disabled:opacity-50"
                            style={{ background: "linear-gradient(135deg, #00AAFF, #9933FF)" }}>
                            {CHANNEL_LABEL[c] || c}
                          </button>
                        ))}
                      </div>
                    )}
                    {qrDataUrl && (
                      <div className="mt-2 flex items-center justify-center gap-1 text-[12px]" style={{ color: "#A6A6A6" }}>
                        {(["wechat_pay", "alipay"] as const).map((c) => {
                          const cur = displayChannel === c
                          return (
                            <button key={c} disabled={busy}
                              onClick={() => { if (!cur) startOrder(c) }}
                              className="flex items-center rounded-md p-1 transition-all active:scale-[0.97] disabled:opacity-60"
                              style={cur ? { background: "rgba(255,255,255,0.08)" } : undefined}>
                              {c === "wechat_pay" ? (
                                /* 「微信支付」官方图形(欢哥1210提供官方素材, 绿气泡+对勾镂空透底) */
                                <img src="/images/wxpay-mark.png" alt="微信支付" className="h-[16px] w-auto" draggable={false} />
                              ) : (
                                /* 支付宝官方方形标(欢哥1210提供官方素材, 蓝底白「支」透明四角) */
                                <img src="/images/alipay-mark.png" alt="支付宝" className="h-[16px] w-[16px] rounded-[4px]" draggable={false} />
                              )}
                            </button>
                          )
                        })}
                        <span className="ml-1">扫码支付</span>
                      </div>
                    )}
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
    </div>
  )
}
