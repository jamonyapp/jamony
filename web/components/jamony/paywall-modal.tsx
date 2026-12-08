"use client"

import { useEffect } from "react"

// 1208 付费·场2: 付费页弹窗(四场景共用: 建房被拦/进房选乐手被拦/房内切乐手被拦/公告牌月额度用尽)
// 制式=dialog.tsx 同款品牌卡(rounded-[10px]+#0D0D0D+品牌渐变按钮); 文案六件套欢哥 1208 逐项定稿:
// 标题①/权益②(六行逐字)/横幅③「限时免费」(PlanBadge 金调同款)/按钮④「知道了」
// 公测期形态=告知页(prices 空); 落闸填价后同组件变身(横幅→价格+开通按钮), 届时变身文案另报欢哥
// reason=场景提示行(公告牌⑤场景传「本月免费公告额度…」, A 门三场景不传——API msg 即标题原文不重复显示)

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

export function PaywallModal({ open, onClose, reason }: { open: boolean; onClose: () => void; reason?: string }) {
  useEffect(() => {
    if (!open) return
    const h = (e: KeyboardEvent) => { if (e.key === "Escape") onClose() }
    window.addEventListener("keydown", h)
    return () => window.removeEventListener("keydown", h)
  }, [open, onClose])

  if (!open) return null
  return (
    <div
      className="fixed inset-0 z-[400] flex items-center justify-center bg-black/60"
      onMouseDown={(e) => { downOnOverlay = e.target === e.currentTarget }}
      onClick={(e) => { if (e.target === e.currentTarget && downOnOverlay) onClose() }}
    >
      <div
        className="w-[360px] max-w-[90vw] rounded-[10px] border p-5"
        style={{ background: "#0D0D0D", borderColor: "#1A1A1A" }}
        onClick={(e) => e.stopPropagation()}
      >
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
        {/* ③ 限时免费横幅: PlanBadge 金调同款; 落闸填价后此块变身价格+开通按钮 */}
        <div className="mt-4 flex justify-center">
          <span className="rounded-md px-3 py-1 text-xs" style={{ color: "#FFB300", backgroundColor: "rgba(255,179,0,0.10)" }}>
            限时免费
          </span>
        </div>
        <div className="mt-4 flex justify-end">
          <button
            onClick={onClose}
            className="rounded-[10px] px-4 py-1.5 text-sm font-medium text-white transition-all active:scale-[0.97]"
            style={{ background: "linear-gradient(135deg, #00AAFF, #9933FF)" }}
          >
            知道了
          </button>
        </div>
      </div>
    </div>
  )
}
