"use client"

import { useCallback, useEffect, useRef, useState } from "react"
import QRCode from "qrcode"

// 1208 付费: 付费页弹窗(四场景共用: 建房/进房选乐手/房内切乐手被拦 + 公告牌月额度用尽)
// 制式=dialog.tsx 同款品牌卡(rounded-[10px]+#0D0D0D+品牌渐变按钮); 文案=欢哥逐项定稿(1208 批复+场3草稿待批)
// 双形态(场2 变身位落地):
//   promo=true(闸关/公测期)  → 告知页: 权益列表+「限时免费」横幅+知道了 —— 公测期唯一形态, 零购买入口
//   promo=false + prices 有值 → 收银台: 月/年选择+通道双按钮(微信扫码/支付宝)→下单→二维码态→轮询→成功
// 渠道自适应: /api/billing/plans 下发 channels(本地 mock / 生产 微信+支付宝), 按可用渠道渲染按钮
// 遮罩点外关闭须「按下+松开都在遮罩」(10-23 定稿, dialog 同款防拖出误关)
let downOnOverlay = false

const BENEFITS = [
  "创建合奏房间 / 以合奏者身份进房",
  "jam魔盒：鼓机 / 乐谱共享 / Program / 灵感进程",
  "效果器机架：7款常用吉他效果",
  "房间内分轨录音",
  "发表录音作品",
  "不限量发布公告牌",
]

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
  const [plans, setPlans] = useState<PlansResp | null>(null)
  const [period, setPeriod] = useState<string>("")
  const [step, setStep] = useState<"intro" | "pay" | "done">("intro")
  // 1209: payType 退役(双通道统一二维码形态)
  const [qrDataUrl, setQrDataUrl] = useState("")
  const [payMsg, setPayMsg] = useState("")
  const [error, setError] = useState("")
  const [busy, setBusy] = useState(false)
  const pollRef = useRef<ReturnType<typeof setInterval> | null>(null)

  const stopPoll = useCallback(() => { if (pollRef.current) { clearInterval(pollRef.current); pollRef.current = null } }, [])

  useEffect(() => {
    if (!open) return
    const h = (e: KeyboardEvent) => { if (e.key === "Escape" && step !== "pay") onClose() } // 支付中不允 Esc 逃逸
    window.addEventListener("keydown", h)
    return () => window.removeEventListener("keydown", h)
  }, [open, onClose, step])

  // 打开时拉档位配置(一次)
  useEffect(() => {
    if (!open || plans) return
    fetch("/api/billing/plans", { credentials: "include" })
      .then((r) => r.json())
      .then((d: PlansResp) => {
        setPlans(d)
        const prices = d.plans?.vip?.prices || {}
        setPeriod(Object.keys(prices)[0] || "")
      })
      .catch(() => setPlans({ ok: false, promo: true, promoBanner: "限时免费", plans: {} }))
  }, [open, plans])

  useEffect(() => { if (!open) { stopPoll(); setStep("intro"); setError(""); setBusy(false) } }, [open, stopPoll])
  useEffect(() => stopPoll, [stopPoll])

  const startOrder = async (channel: string) => {
    if (busy || !period) return
    setBusy(true)
    setError("")
    try {
      const res = await fetch("/api/billing/orders", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ plan: "vip", period, channel }),
      })
      const d = await res.json()
      if (!d.ok) { setError(d.msg || "下单失败"); setBusy(false); return }
      setStep("pay")
      // 1209 终稿(欢哥拍板): 微信=弹窗二维码(Native code_url); 支付宝=开系统浏览器收银台(url, 壳3.2.19 setWindowOpenHandler接管window.open)
      if (d.payType === "url") {
        window.open(d.payContent, "_blank")
        setPayMsg("已打开支付宝收银台，请在其中完成支付")
      } else {
        setQrDataUrl(await QRCode.toDataURL(d.payContent, { width: 200, margin: 1, color: { dark: "#000000", light: "#FFFFFF" } }))
        setPayMsg("请使用微信扫一扫完成支付")
      }
      // 轮询订单态(3s×100≈5min)
      stopPoll()
      pollRef.current = setInterval(async () => {
        try {
          const r = await fetch(`/api/billing/orders/${d.orderId}`, { credentials: "include" })
          const q = await r.json()
          if (q.ok && q.order?.status === "paid") {
            stopPoll()
            setStep("done")
            onPaid?.()
          }
        } catch { /* 轮询瞬断忽略, 下轮再试 */ }
      }, 3000)
      setTimeout(() => { if (pollRef.current) { stopPoll(); setStep("intro"); setError("支付确认超时，如已付款请稍后刷新查看") ; setBusy(false)} }, 5 * 60 * 1000)
    } catch {
      setError("网络错误")
    }
    setBusy(false)
  }

  if (!open) return null

  const vipPrices = plans?.plans?.vip?.prices || {}
  const purchasable = !plans?.promo && Object.keys(vipPrices).length > 0
  const channels = plans?.channels || []

  return (
    <div
      className="fixed inset-0 z-[400] flex items-center justify-center bg-black/60"
      onMouseDown={(e) => { downOnOverlay = e.target === e.currentTarget }}
      onClick={(e) => { if (e.target === e.currentTarget && downOnOverlay && step !== "pay") onClose() }}
    >
      <div
        className="w-[360px] max-w-[90vw] rounded-[10px] border p-5"
        style={{ background: "#0D0D0D", borderColor: "#1A1A1A" }}
        onClick={(e) => e.stopPropagation()}
      >
        {step === "intro" && (
          <>
            <p className="text-[15px] font-semibold text-white">升级付费用户，解锁更多jamony体验。</p>
            {reason && <p className="mt-2 text-sm leading-relaxed" style={{ color: "#9A9A9A" }}>{reason}</p>}
            <ul className="mt-3 space-y-1.5">
              {BENEFITS.map((b) => (
                <li key={b} className="flex items-start gap-2 text-sm leading-relaxed" style={{ color: "#C8C8C8" }}>
                  <span className="mt-[7px] h-1 w-1 shrink-0 rounded-full" style={{ background: "#00AAFF" }} />
                  <span>{b}</span>
                </li>
              ))}
            </ul>
            {purchasable ? (
              <div className="mt-4 border-t pt-3" style={{ borderColor: "#1A1A1A" }}>
                {/* 月/年选择 */}
                {Object.keys(vipPrices).length > 1 && (
                  <div className="mb-2 flex gap-2">
                    {Object.entries(vipPrices).map(([k, v]) => (
                      <button key={k} onClick={() => setPeriod(k)} disabled={busy}
                        className={`flex-1 rounded-[10px] border px-2 py-1.5 text-sm transition-colors ${period === k ? "text-white" : ""}`}
                        style={period === k ? { borderColor: "#00AAFF", background: "rgba(0,170,255,0.08)" } : { borderColor: "#2A2A2A", color: "#B0B0B0" }}>
                        {PERIOD_LABEL[k] || k} ¥{(v / 100).toFixed(v % 100 === 0 ? 0 : 2)}
                      </button>
                    ))}
                  </div>
                )}
                {/* 1209 场4: 不退文案(欢哥定稿原文)——支付按钮正上方显著位; 点支付=确认动作(合规豁免要件) */}
                <p className="mb-2 text-center text-sm" style={{ color: "#9A9A9A" }}>付费服务为虚拟服务，不支持退款。请确认后再支付。</p>
                <div className="flex gap-2">
                  {channels.map((c) => (
                    <button key={c} onClick={() => startOrder(c)} disabled={busy}
                      className="flex-1 rounded-[10px] px-3 py-2 text-sm font-medium text-white transition-all active:scale-[0.97] disabled:opacity-50"
                      style={{ background: "linear-gradient(135deg, #00AAFF, #9933FF)" }}>
                      {CHANNEL_LABEL[c] || c}
                    </button>
                  ))}
                </div>
                {error && <p className="mt-2 text-xs" style={{ color: "#FF5C5C" }}>{error}</p>}
              </div>
            ) : (
              /* 公测期限时免费横幅(落闸填价后此块自动让位收银台) */
              <div className="mt-4 flex justify-center">
                <span className="rounded-md px-3 py-1 text-xs" style={{ color: "#FFB300", backgroundColor: "rgba(255,179,0,0.10)" }}>
                  {plans?.promoBanner || "限时免费"}
                </span>
              </div>
            )}
            <div className="mt-4 flex justify-end">
              <button onClick={onClose} className="rounded-[10px] px-4 py-1.5 text-sm font-medium text-white transition-all active:scale-[0.97]"
                style={{ background: "linear-gradient(135deg, #00AAFF, #9933FF)" }}>
                知道了
              </button>
            </div>
          </>
        )}

        {step === "pay" && (
          <div className="flex flex-col items-center py-2">
            {qrDataUrl && (
              <img src={qrDataUrl} alt="支付二维码" className="h-[200px] w-[200px] rounded-[10px] bg-white p-1" />
            )}
            <p className="mt-3 text-sm text-white">{payMsg}</p>
            <p className="mt-1 text-xs" style={{ color: "#9A9A9A" }}>正在确认支付结果…</p>
            {error && <p className="mt-2 text-xs" style={{ color: "#FF5C5C" }}>{error}</p>}
            <button onClick={() => { stopPoll(); setStep("intro"); setError("") }} className="mt-4 text-xs underline underline-offset-4" style={{ color: "#9A9A9A" }}>
              返回
            </button>
          </div>
        )}

        {step === "done" && (
          <div className="flex flex-col items-center py-4">
            <p className="text-[15px] font-semibold text-white">开通成功</p>
            <p className="mt-2 text-sm" style={{ color: "#C8C8C8" }}>会员权益已生效，祝玩得开心。</p>
            <button onClick={onClose} className="mt-4 rounded-[10px] px-4 py-1.5 text-sm font-medium text-white transition-all active:scale-[0.97]"
              style={{ background: "linear-gradient(135deg, #00AAFF, #9933FF)" }}>
              开始使用
            </button>
          </div>
        )}
      </div>
    </div>
  )
}
