"use client"

import { useEffect, useRef, useState } from "react"
import { useRouter } from "next/navigation"
import { MoreHorizontal, Pause, Play, Heart, MessageCircle, Share2 } from "lucide-react"
import { VinylRecord } from "@/components/jamony/vinyl-record"
import { usePlayer } from "@/components/jamony/player-context"
import { LikeButton } from "@/components/jamony/like-button"
import { CommentCount } from "@/components/jamony/comment-count"
import { formatCount, type Track } from "@/lib/jamony-data"
import { ShareMenu } from "@/components/share/share-menu"
import { useAuth } from "@/lib/auth-context"

function WaveBars() {
  return (
    <div className="flex h-14 w-14 items-center justify-center gap-1">
      {[0, 1, 2, 3].map((i) => (
        <span
          key={i}
          className="w-[3px] rounded-full"
          style={{
            background: "#FFFFFF",
            animation: `jamony-wave 0.9s ease-in-out ${i * 0.15}s infinite`,
          }}
        />
      ))}
    </div>
  )
}

export function TrackCard({
  track,
  size = "default",
  extraMenuItems,
  badges,
}: {
  track: Track
  size?: "default" | "compact"
  extraMenuItems?: { label: string; onClick: () => void; danger?: boolean }[]
  badges?: { text: string; color?: string }[]
}) {
  const { current, isPlaying, playTrack, togglePlay, addToPlaylist } = usePlayer()
  const { loggedIn, setShowLoginModal } = useAuth()
  const router = useRouter()
  
  const compact = size === "compact"
  const titleClass = compact ? "text-[13px]" : "text-[15px]"
  const statClass = compact ? "text-[11px]" : "text-[12px]"
  const padClass = compact ? "p-2" : "p-3"
  const centerBtnClass = compact ? "h-11 w-11" : "h-14 w-14"
  const [menuOpen, setMenuOpen] = useState(false)
  const [shareOpen, setShareOpen] = useState(false) // 1110q 作品库卡分享入口(欢哥): 统计行评论后,同详情页逻辑
  const [feedbackOpen, setFeedbackOpen] = useState(false)
  const [feedbackText, setFeedbackText] = useState("")
  const [feedbackSent, setFeedbackSent] = useState(false)
  const menuRef = useRef<HTMLDivElement>(null)
  // 1216 下拉菜单防遮挡: absolute 挂卡片内,DOM 顺序靠后的卡片(含 hover:-translate-y 变
  // transform 层叠上下文)必然盖住菜单——正解=菜单 fixed 定位脱离卡片,坐标 JS 量按钮 rect
  // (1126 HoverTip 判例同款,overflow/z-index 都救不了 DOM 顺序)
  const [menuPos, setMenuPos] = useState<{ top: number; left: number } | null>(null)
  const openMenu = (btnEl: HTMLElement) => {
    const r = btnEl.getBoundingClientRect()
    setMenuOpen((o) => !o)
    setFeedbackOpen(false)
    // 菜单宽 w-44(176px)/feedback w-64(256px),右对齐按钮;下探菜单往下开,贴底翻上
    const mw = 180
    const top = Math.min(r.bottom + 6, window.innerHeight - 220)
    setMenuPos({ top, left: Math.max(8, r.right - mw) })
  }

  const isCurrent = current?.id === track.id
  const isActivePlaying = isCurrent && isPlaying

  useEffect(() => {
    if (!menuOpen && !feedbackOpen) return
    // 1216 四批真凶根治: 每张卡都是独立TrackCard实例,各自挂外点监听——A卡菜单开着时点B卡,
    // A卡的监听也触发:B的按钮不在A的menuRef路径里=不豁免,A把自己(全局id)的菜单关了;
    // 同时B又开自己的菜单=「关了又开/位置错乱/移出卡片才见」。
    // 正解=豁免判定只看本次点击的落点是不是「任意…按钮或任一菜单本体」:
    //   ①菜单本体: 全局id查DOM,在路径内=豁免  ②任意…按钮: class标记判定,不看本卡ref。
    function onPointerDown(e: PointerEvent) {
      const path = e.composedPath() as EventTarget[]
      const menuEl = document.getElementById("track-card-menu-popup")
      if (menuEl && path.includes(menuEl)) return
      const hitMenuBtn = path.some((n) => n instanceof HTMLElement && (n as HTMLElement).closest?.('[data-track-menu-btn]'))
      if (hitMenuBtn) return
      setTimeout(() => {
        setMenuOpen(false)
        setFeedbackOpen(false)
        setMenuPos(null)
      }, 0)
    }
    document.addEventListener("pointerdown", onPointerDown)
    return () => document.removeEventListener("pointerdown", onPointerDown)
  }, [menuOpen, feedbackOpen])

  // 卡片任意位置与中央按钮共用一套逻辑：当前曲 → 暂停/续播，非当前曲 → 播放
  function toggleThis() {
    if (isCurrent) {
      togglePlay()
    } else {
      playTrack(track)
    }
  }

  function handleCardClick() {
    toggleThis()
  }

  function handleCenterButton(e: React.MouseEvent) {
    e.stopPropagation()
    toggleThis()
  }

  function handleMenuItem(action: string) {
    console.log("[v0] 菜单操作:", action, "-", track.title)
    if (action === "detail") {
      if (!loggedIn) { setShowLoginModal(true); return }
      router.push(`/library/${track.id}`)
      return
    }
    if (action === "feedback") {
      setFeedbackOpen(true)
      return
    }
    if (action === "playlist") {
      addToPlaylist(track)
    }
    setMenuOpen(false)
    setMenuPos(null)
  }

  function sendFeedback() {
    // 1024 举报系统: v0假按钮转正——反馈给作者是从未实现的占位, 按欢哥定稿改为举报作品(写work_reports)
    // 1106 v2: 产物类成本闸 20~100 字(欢哥拍板)
    if (feedbackText.trim().length < 20) return
    fetch(`/api/works/${track.id}/report`, {
      method: "POST",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ reason: feedbackText.trim() })
    }).catch(() => {})
    setFeedbackSent(true)
    setTimeout(() => {
      setFeedbackSent(false)
      setFeedbackOpen(false)
      setMenuOpen(false)
      setMenuPos(null)
      setFeedbackText("")
    }, 1500)
  }

  const hasCover = Boolean(track.coverImage)

  return (
    <div
      className="group relative aspect-square rounded-[10px] transition-all duration-200 hover:-translate-y-[2px]"
      style={{
        background: hasCover ? "#111" : track.gradient,
        boxShadow: "0 10px 28px rgba(0,0,0,0.5)",
      }}
      onClick={handleCardClick}
      role="button"
      tabIndex={0}
      aria-label={`播放 ${track.title}`}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault()
          handleCardClick()
        }
      }}
    >
      {badges && badges.length > 0 && (
        <div className="absolute left-2 top-2 z-20 flex flex-col gap-1">
          {badges.map((b, i) => (
            <span key={i} className="rounded px-1.5 py-0.5 text-[10px] font-medium backdrop-blur" style={{ color: b.color || "#D0D0D0", background: "rgba(0,0,0,0.5)" }}>
              {b.text}
            </span>
          ))}
        </div>
      )}
      <div className="absolute inset-0 overflow-hidden rounded-[10px]">
        {hasCover ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={track.coverImage || "/placeholder.svg"}
            alt={track.title}
            className="absolute inset-0 h-full w-full object-cover"
          />
        ) : (
          <VinylRecord />
        )}

        {/* 底部暗色遮罩 */}
        <span
          className="absolute inset-0"
          style={{
            background:
              "linear-gradient(to bottom, transparent 40%, rgba(0,0,0,0.7))",
          }}
          aria-hidden
        />
      </div>

      {/* 中央播放/暂停按钮 或 波形 */}
      <div className="absolute left-1/2 top-[42%] z-10 -translate-x-1/2 -translate-y-1/2">
        {isActivePlaying ? (
          <>
            <div className="group-hover:hidden">
              <WaveBars />
            </div>
            <button
              type="button"
              onClick={handleCenterButton}
              aria-label="暂停"
              className={`hidden ${centerBtnClass} items-center justify-center rounded-full bg-white shadow-xl group-hover:flex`}
            >
              <Pause className="h-6 w-6 fill-black text-black" />
            </button>
          </>
        ) : (
          <button
            type="button"
            onClick={handleCenterButton}
            aria-label="播放"
            className={`flex ${centerBtnClass} scale-90 items-center justify-center rounded-full opacity-0 shadow-xl transition-all duration-500 ease-out group-hover:scale-100 group-hover:opacity-100`}
            style={{ background: "rgba(0,0,0,0.55)" }}
          >
            <Play className="ml-0.5 h-6 w-6 fill-white text-white" />
          </button>
        )}
      </div>

      {/* 右上角更多按钮 */}
      <div ref={menuRef} className="absolute right-2 top-2 z-20">
        <button
          type="button"
          aria-label="更多"
          data-track-menu-btn
          onClick={(e) => {
            e.stopPropagation()
            openMenu(e.currentTarget)
          }}
          className={`flex h-7 w-7 cursor-pointer items-center justify-center rounded-full bg-black/40 text-white backdrop-blur transition-opacity duration-200 hover:bg-black/60 ${
            menuOpen ? "opacity-100" : "opacity-0 group-hover:opacity-100"
          }`}
        >
          <MoreHorizontal className="h-4 w-4" />
        </button>

        {menuOpen && menuPos && (
          <div
            id="track-card-menu-popup"
            className={`fixed z-[2000] overflow-hidden rounded-[10px] border border-[#1A1A1A] bg-[#0D0D0D] py-1 shadow-2xl ${
              feedbackOpen ? "w-64" : "w-44"
            }`}
            style={{ top: menuPos.top, left: menuPos.left }}
            onClick={(e) => e.stopPropagation()}
          >
            {!feedbackOpen ? (
              <>
                <button
                  type="button"
                  onClick={() => handleMenuItem("detail")}
                  className="block w-full px-3 py-2 text-left text-[13px] text-white transition-colors hover:bg-white/5"
                >
                  查看详情
                </button>
                <button
                  type="button"
                  onClick={() => handleMenuItem("playlist")}
                  className="block w-full px-3 py-2 text-left text-[13px] text-white transition-colors hover:bg-white/5"
                >
                  加入播放列表
                </button>
                <button
                  type="button"
                  onClick={() => handleMenuItem("feedback")}
                  className="block w-full px-3 py-2 text-left text-[13px] text-white transition-colors hover:bg-white/5"
                >
                  举报
                </button>
                {extraMenuItems?.map((item, i) => (
                  <button
                    key={i}
                    type="button"
                    onClick={() => { item.onClick(); setMenuOpen(false); setMenuPos(null) }}
                    className="block w-full px-3 py-2 text-left text-[13px] transition-colors hover:bg-white/5"
                    style={item.danger ? { color: "#FF5C5C" } : { color: "#FFFFFF" }}
                  >
                    {item.label}
                  </button>
                ))}
              </>
            ) : feedbackSent ? (
              <div className="px-4 py-6 text-center text-[13px]" style={{ color: "#BBEE00" }}>
                ✓ 举报已提交，感谢反馈
              </div>
            ) : (
              <div className="flex flex-col gap-3 p-3">
                <p className="text-[12px] text-[#9A9A9A]">举报该作品</p>
                <textarea
                  autoFocus
                  value={feedbackText}
                  onChange={(e) => setFeedbackText(e.target.value)}
                  placeholder="请具体说明违规情况（至少 20 字）"
                  rows={3}
                  maxLength={100}
                  className="w-full resize-none rounded-lg border border-[#1A1A1A] bg-black px-3 py-2 text-[13px] text-white outline-none placeholder:text-[#666] transition-colors focus:border-[#00AAFF]"
                />
                <p className="text-right text-[10px] tabular-nums" style={{ color: feedbackText.trim().length >= 90 ? "#FF5C5C" : "#8A8A8A" }}>已输入 {feedbackText.trim().length} 字 · 20~100</p>
                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => { setMenuOpen(false); setFeedbackOpen(false); setMenuPos(null) }}
                    className="rounded-md px-3 py-1.5 text-[12px] text-[#9A9A9A] transition-colors hover:text-white"
                  >
                    取消
                  </button>
                  <button
                    type="button"
                    disabled={feedbackText.trim().length < 20}
                    onClick={sendFeedback}
                    className="rounded-md px-4 py-1.5 text-[12px] font-medium text-white transition-opacity disabled:opacity-30"
                    style={{ background: "linear-gradient(135deg, #00AAFF, #9933FF)" }}
                  >
                    发送
                  </button>
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      {/* 文案 */}
      <div className={`absolute inset-x-0 bottom-0 z-10 flex flex-col gap-1 ${padClass}`}>
        <h3 className={`truncate ${titleClass} font-bold text-white`}>
          {track.title}
        </h3>
        <span className="text-[12px]" style={{ color: "#D0D0D0" }}>
          {track.author}
        </span>
        <div className={`flex items-center gap-2 ${statClass} text-white`}>
          <span className="flex items-center gap-0.5">
            <Play className="h-3 w-3 fill-white" />
            {formatCount(track.plays)}
          </span>
          <LikeButton workId={track.id} isLiked={track.isLiked ?? false} likes={track.likes} iconClass="h-3 w-3" stopClick />
          <CommentCount workId={track.id} count={track.comments} iconClass="h-3 w-3" stopClick onClick={() => handleMenuItem("detail")} />
          {/* 1110q 分享入口(欢哥): 统计行末位,纯图标;容器点击=播放故 stopPropagation */}
          <span className="relative flex items-center" onClick={(e) => e.stopPropagation()}>
            <button
              type="button"
              aria-label="分享"
              onClick={(e) => { e.stopPropagation(); setShareOpen(v => !v) }}
              className="flex items-center transition-opacity hover:opacity-80"
            >
              <Share2 className="h-3 w-3" />
            </button>
            <ShareMenu open={shareOpen} onClose={() => setShareOpen(false)} workId={track.id} title={track.title} />
          </span>
        </div>
      </div>
    </div>
  )
}
