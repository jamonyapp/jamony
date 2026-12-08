"use client"

import { Disc3, Home, MessageSquare, Music, Plus, Radio, ScrollText, X } from "lucide-react"
import { usePathname, useRouter } from "next/navigation"
import { useEffect, useRef, useState } from "react"
import { useRealtime } from "@/hooks/useRealtime"
import { CreateRoomModal } from "@/components/create-room-modal"
import { PublishNoticeModal } from "@/components/jamony/publish-notice-modal"
import { PaywallModal } from "@/components/jamony/paywall-modal"
import { useBillingGate } from "@/hooks/use-billing-gate"
import type { Notice } from "@/lib/jamony-data"
import { useAuth } from "@/lib/auth-context"

const navItems = [
  { icon: Home, label: "首页", href: "/" },
  { icon: Music, label: "房间大厅", href: "/lobby" },
  { icon: ScrollText, label: "公告牌", href: "/board" },
  { icon: Disc3, label: "作品库", href: "/library" },
]

export function LeftSidebar() {
  const router = useRouter()
  const pathname = usePathname()
  const [feedbackOpen, setFeedbackOpen] = useState(false)
  const [createRoomOpen, setCreateRoomOpen] = useState(false)
  const [publishOpen, setPublishOpen] = useState(false)
  const { loggedIn, setShowLoginModal } = useAuth()
  // 1209 卡口前移(欢哥令): 意图起点拦——建房(身份类)/公告(额度类), 不让用户白劳动后403
  const { shouldGate } = useBillingGate()
  const [paywallOpen, setPaywallOpen] = useState(false)
  const [paywallReason, setPaywallReason] = useState("")
  const gateOrOpenRoom = () => requireAuth(() => {
    if (shouldGate) { setPaywallReason(""); setPaywallOpen(true); return }
    setCreateRoomOpen(true)
  })
  const gateOrOpenNotice = () => requireAuth(async () => {
    // 额度类: 免费用户每月1条能发, 只拦"已用尽"(预查口径与服务端一致); 会员/有额度=正常写
    if (shouldGate) {
      try {
        const r = await fetch("/api/billing/notice-quota")
        const d = await r.json()
        if (d.ok && d.exhausted) { setPaywallReason("本月免费公告额度(1条)已用完。"); setPaywallOpen(true); return }
      } catch { /* 预查失败不拦, 服务端兜底 */ }
    }
    setPublishOpen(true)
  })
  // 官方动态 — 后台配置中心可改（site_config）；初始=旧文案兜底，失败保旧文案。
  // 1030 实时化：后台发布 → admin 中继 api 广播 board-changed → 这里秒级刷新；
  // 仍不轮询（10-22 拍板不变），事件化后「下次进入后更新」升级为「当场更新」
  const [officialUpdate, setOfficialUpdate] = useState({ content: "我们可能不够好，但我们一直在努力。", signature: "——jamony" })
  const fetchOfficial = () => {
    fetch("/api/official-update")
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (d?.ok && d.content) setOfficialUpdate({ content: d.content, signature: d.signature || "——jamony" })
      })
      .catch(() => {}) // 失败保旧文案
  }
  useRealtime("board-changed", fetchOfficial)

  const requireAuth = (fn: () => void) => {
    if (!loggedIn) { setShowLoginModal(true); return }
    fn()
  }

  return (
    <aside
      className="fixed bottom-0 left-0 top-0 z-40 flex w-60 flex-col border-r px-3 pt-4 pb-20"
      style={{ background: "transparent", borderColor: "#1A1A1A" }}
    >
      {/* Logo — 09-28 放大并居中（logo 28→36px，字 18→22px），点击回首页（与"首页"菜单双保险） */}
      <button
        className="flex h-11 items-center justify-center gap-2"
        onClick={() => router.push("/")}
        aria-label="回首页"
      >
        <img src="/jamony_logo.png" alt="jamony" className="h-9 w-auto" />
        <span className="shrink-0 text-[22px] font-bold tracking-tight text-white">
          jamony
        </span>
      </button>

      <div className="my-2 h-px" style={{ background: "#1A1A1A" }} />

      {/* CTA buttons */}
      <div className="flex flex-col gap-2">
        <button
          className="flex items-center justify-center gap-2 rounded-[10px] py-2.5 text-[14px] font-bold text-white transition-transform active:scale-[0.97]"
          style={{ background: "linear-gradient(90deg, #9933FF, #FF33AA)" }}
          onClick={gateOrOpenRoom}
        >
          <Plus className="h-4 w-4" />
          创建房间
        </button>
        <button
          className="flex items-center justify-center gap-2 rounded-[10px] py-2.5 text-[14px] font-bold text-white transition-transform active:scale-[0.97]"
          style={{ background: "linear-gradient(90deg, #00AAFF, #9933FF)" }}
          onClick={gateOrOpenNotice}
        >
          <Plus className="h-4 w-4" />
          发布公告
        </button>
      </div>

      <div className="my-4 h-px" style={{ background: "#1A1A1A" }} />

      {/* Nav */}
      <nav className="flex flex-col gap-0.5">
        {navItems.map((item) => {
          // 前缀匹配: /library/123 也高亮"作品库"(首页须精确, 否则所有路径都命中)
          const active = item.href === "/" ? pathname === "/" : pathname.startsWith(item.href)
          return (
            <button
              key={item.label}
              className="relative flex h-11 items-center gap-3 rounded-md px-3 text-[14px] transition-colors hover:bg-white/5"
              style={{ color: active ? "#FFFFFF" : "#AAAAAA", fontWeight: active ? 700 : 400 }}
              onClick={() => {
                if (item.href) router.push(item.href)
                else console.log("[v0] nav", item.label, "(coming soon)")
              }}
            >
              {active && (
                <span
                  className="absolute left-0 top-1/2 h-5 w-[3px] -translate-y-1/2 rounded-full"
                  style={{ background: "#00AAFF" }}
                />
              )}
              <item.icon className="h-[18px] w-[18px]" />
              {item.label}
            </button>
          )
        })}
      </nav>

      <div className="my-4 h-px" style={{ background: "#1A1A1A" }} />

      {/* 官方动态+意见反馈 — 10-07 欢哥定稿：原 mt-auto 沉底改为紧跟横线下方（间距=my-4 与作品库侧对称） */}
      <div className="flex flex-col gap-2">
        {/* official update card */}
        <div
          className="rounded-[10px] border p-3"
          style={{
            borderColor: "#1A1A1A",
            background: "rgba(0,170,255,0.05)",
          }}
        >
          <div className="flex items-center gap-1.5">
            <Radio className="h-3.5 w-3.5 shrink-0" style={{ color: "#00AAFF" }} />
            <span className="text-[12px] font-bold" style={{ color: "#00AAFF" }}>
              官方动态
            </span>
          </div>
          <p className="mt-2 text-[11px] leading-relaxed whitespace-pre-wrap" style={{ color: "#C8C8C8" }}>
            {officialUpdate.content}
          </p>
          <p className="mt-2 text-right text-[11px]" style={{ color: "#8A8A8A" }}>
            {officialUpdate.signature}
          </p>
        </div>
        <button
          className="flex items-center gap-3 rounded-md px-3 py-2 text-[14px] transition-colors hover:bg-white/5"
          style={{ color: "#AAAAAA" }}
          onClick={() => setFeedbackOpen(true)}
        >
          <MessageSquare className="h-[18px] w-[18px]" />
          意见反馈
        </button>
      </div>

      {feedbackOpen && <FeedbackModal onClose={() => setFeedbackOpen(false)} />}
      <CreateRoomModal open={createRoomOpen} onClose={() => setCreateRoomOpen(false)} />
      <PublishNoticeModal open={publishOpen} onClose={() => setPublishOpen(false)} onPublished={() => { setPublishOpen(false); router.push("/board") }} />
      <PaywallModal open={paywallOpen} onClose={() => setPaywallOpen(false)} reason={paywallReason || undefined} />
    </aside>
  )
}

function FeedbackModal({ onClose }: { onClose: () => void }) {
  const [value, setValue] = useState("")
  const [sent, setSent] = useState(false)
  const [sending, setSending] = useState(false)
  const [error, setError] = useState("")
  // 10-23 欢哥报障：弹窗内按下→拖到遮罩上松开，click 派发到公共祖先(遮罩)误判关闭。
  // 修法=只有「按下+松开都在遮罩本身」才算点外关闭（click 的 target=公共祖先，不可单独信任）
  const downOnOverlay = useRef(false)

  useEffect(() => {
    document.body.style.overflow = "hidden"
    return () => {
      document.body.style.overflow = ""
    }
  }, [])

  // 10-23 反馈收集：真提交（原 v0 只 console.log）；带客户端版本号（壳 preload 注入，公测散版本排查用）
  function handleSend() {
    if (sent || sending) return
    const content = value.trim()
    if (content.length < 5) { setError("写点具体内容吧（至少 5 个字）"); return }
    setSending(true)
    setError("")
    const ja = (window as unknown as { jamonyAPI?: { version?: string } }).jamonyAPI
    fetch("/api/feedback", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ content, client_version: ja?.version ?? "" }),
    })
      .then((r) => r.json())
      .then((d) => {
        if (d.ok) {
          setValue("")
          setSent(true)
          setTimeout(onClose, 1500)
        } else {
          setError(d.msg || "提交失败，稍后再试")
        }
      })
      .catch(() => setError("网络异常，稍后再试"))
      .finally(() => setSending(false))
  }

  return (
    <div
      className="fixed inset-0 z-[60] flex items-center justify-center p-6"
      style={{ background: "rgba(0,0,0,0.6)" }}
      onMouseDown={(e) => { downOnOverlay.current = e.target === e.currentTarget }}
      onClick={(e) => { if (e.target === e.currentTarget && downOnOverlay.current) onClose() }}
    >
      <div
        className="jamony-modal-enter relative w-full max-w-md rounded-2xl border p-6"
        style={{ background: "#0D0D0D", borderColor: "#1A1A1A" }}
        onClick={(e) => e.stopPropagation()}
      >
        <button
          aria-label="关闭"
          className="absolute right-4 top-4 flex h-8 w-8 items-center justify-center rounded-lg text-white transition-colors hover:bg-white/10"
          onClick={onClose}
        >
          <X className="h-5 w-5" />
        </button>

        <h3 className="text-lg font-bold text-white">意见反馈</h3>

        <textarea
          value={value}
          maxLength={500}
          onChange={(e) => setValue(e.target.value)}
          placeholder="请告诉我们你的想法或问题…"
          rows={5}
          className="mt-4 w-full resize-none rounded-xl border bg-transparent p-3 text-[14px] text-white outline-none transition-colors placeholder:text-[#666] focus:border-[#9933FF]"
          style={{ borderColor: "#1A1A1A" }}
        />
        {/* 1106欢哥令: 剩余可输入字数提醒(上限500) */}
        <p className="mt-1.5 text-right text-[11px] tabular-nums" style={{ color: value.length >= 480 ? "#FF5C5C" : "#8A8A8A" }}>
          还可输入 {500 - value.length} 字
        </p>

        {sent && (
          <p className="mt-3 text-[13px] font-medium" style={{ color: "#3FCF6E" }}>
            ✓ 感谢你的反馈！
          </p>
        )}
        {error && !sent && (
          <p className="mt-3 text-[13px] font-medium" style={{ color: "#FF6B6B" }}>
            {error}
          </p>
        )}

        <button
          className="mt-4 w-full rounded-[10px] py-2.5 text-[14px] font-bold text-white transition-transform active:scale-[0.98] disabled:opacity-80"
          style={{ background: "linear-gradient(90deg, #9933FF, #FF33AA)" }}
          onClick={handleSend}
          disabled={sent || sending}
        >
          {sent ? "已发送" : sending ? "发送中…" : "发送"}
        </button>
      </div>
    </div>
  )
}
