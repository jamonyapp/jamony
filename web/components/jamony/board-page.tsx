"use client"

import { useEffect, useMemo, useRef, useState, type ReactNode } from "react"
import { useRealtime } from "@/hooks/useRealtime"
import { useSearchParams } from "next/navigation"
import { Plus, Search } from "lucide-react"
import { FilterSelect } from "@/components/jamony/filter-select"
import {
  type Notice,
  type NoticeType,
  NOTICE_TYPES,
  NOTICE_TYPE_LABEL,
  NOTICE_TYPE_COLOR,
} from "@/lib/jamony-data"
import { mapNotice } from "@/lib/notice-mappers"
import { PublishNoticeModal } from "@/components/jamony/publish-notice-modal"
import { PaywallModal } from "@/components/jamony/paywall-modal"
import { useBillingGate } from "@/hooks/use-billing-gate"
import { useAuth } from "@/lib/auth-context"
import { Avatar } from "@/components/jamony/avatar"
import { useJamonyDialog } from "@/components/jamony/dialog"
import { NoticeDetailModal } from "@/components/jamony/notice-detail-modal"

const PAGE_SIZE = 20
const LOAD_MORE_SIZE = 12

type SortOption = "latest" | "hot"

export function BoardPage() {
  const { loggedIn, setShowLoginModal } = useAuth()
  const dialog = useJamonyDialog()
  const requireAuth = (fn: () => void) => { if (!loggedIn) { setShowLoginModal(true); return } fn() }
  const [allNotices, setAllNotices] = useState<Notice[]>([])

  const fetchNotices = () => {
    fetch("/api/notices?limit=100")
      .then((r) => r.json())
      .then((data) => { if (data.ok) setAllNotices((data.notices || []).map(mapNotice)) })
      .catch(() => {})
  }

  // 1030 实时化：board-changed（公告发布/删除/后台下架/官方动态）秒级重拉；
  // 30s 兜底轮询兼管公告到期（expire_at 读时过滤无广播事件）
  useRealtime("board-changed", fetchNotices, { pollMs: 30000 })
  const [activeTab, setActiveTab] = useState<NoticeType | "all">("all")
  const [search, setSearch] = useState("")
  const [sort, setSort] = useState<SortOption>("latest")
  const [cityFilter, setCityFilter] = useState<string>("all")
  const [styleFilter, setStyleFilter] = useState<string>("all")
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE)
  const [publishOpen, setPublishOpen] = useState(false)
  // 1209 卡口前移(欢哥令): 公告入口点击时判额度(免得写完全文被拦)
  const { shouldGate } = useBillingGate()
  const [paywallOpen, setPaywallOpen] = useState(false)
  const gateOrOpenNotice = () => requireAuth(async () => {
    if (shouldGate) {
      try {
        const r = await fetch("/api/billing/notice-quota")
        const d = await r.json()
        if (d.ok && d.exhausted) { setPaywallOpen(true); return }
      } catch { /* 预查失败不拦, 服务端兜底 */ }
    }
    setPublishOpen(true)
  })
  const [detail, setDetail] = useState<Notice | null>(null)
  const [editingNotice, setEditingNotice] = useState<Notice | null>(null)

  // 从通知抽屉点进来带 ?notice=ID → 自动打开该公告详情（ref 标记每个 id 只开一次，避免关闭后被 effect 重开）
  const searchParams = useSearchParams()
  const openedNoticeRef = useRef<string | null>(null)
  useEffect(() => {
    const nid = searchParams?.get("notice")
    if (nid && nid !== openedNoticeRef.current && allNotices.length && !detail) {
      const n = allNotices.find((x) => String(x.id) === String(nid))
      if (n) { setDetail(n); openedNoticeRef.current = nid }
    }
  }, [searchParams, allNotices, detail])

  const cities = useMemo(
    () => Array.from(new Set(allNotices.map((n) => n.city))),
    [allNotices],
  )
  const styles = useMemo(
    () => Array.from(new Set(allNotices.map((n) => n.style))),
    [allNotices],
  )

  const filtered = useMemo(() => {
    let list = allNotices
    if (activeTab !== "all") list = list.filter((n) => n.type === activeTab)
    if (cityFilter !== "all") list = list.filter((n) => n.city === cityFilter)
    if (styleFilter !== "all") list = list.filter((n) => n.style === styleFilter)
    const q = search.trim().toLowerCase()
    if (q) {
      list = list.filter(
        (n) => n.title.toLowerCase().includes(q) || n.author.toLowerCase().includes(q),
      )
    }
    if (sort === "hot") {
      list = [...list].sort((a, b) => (b.comments || 0) - (a.comments || 0) || (b.likes || 0) - (a.likes || 0))
    }
    return list
  }, [allNotices, activeTab, cityFilter, styleFilter, sort, search])

  const visible = filtered.slice(0, visibleCount)
  const hasMore = visibleCount < filtered.length

  const handlePublished = (notice: Notice) => {
    setAllNotices((prev) => {
      const idx = prev.findIndex((n) => n.id === notice.id)
      if (idx >= 0) {
        const next = [...prev]
        next[idx] = notice
        return next
      }
      return [notice, ...prev]
    })
    setActiveTab("all")
  }

  const handleEdit = (notice: Notice) => {
    setDetail(null)
    setEditingNotice(notice)
    setPublishOpen(true)
  }

  const handleDelete = async (notice: Notice) => {
    if (!(await dialog.confirm(`确认删除公告「${notice.title}」？`, { danger: true, confirmText: "删除" }))) return
    try {
      const res = await fetch(`/api/notices/${notice.id}`, { method: "DELETE", credentials: "include" })
      const data = await res.json()
      if (!data.ok) { await dialog.alert(data.msg || "删除失败"); return }
      setAllNotices((prev) => prev.filter((n) => n.id !== notice.id))
      setDetail(null)
    } catch {
      await dialog.alert("网络错误")
    }
  }

  const resetPaging = () => setVisibleCount(PAGE_SIZE)

  return (
    <div className="min-h-screen bg-black pb-28 text-white">
      <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6">
        {/* 头部 —— 09-28 套用房间大厅紧凑布局：左=标题+Tab行(副标题位,gap-2),
            右=搜索框+发布公告簇底对齐(items-end), 外层gap-4；Tab样式=作品库同款 */}
        <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div className="flex flex-col gap-2">
            <h1 className="text-2xl font-bold tracking-tight md:text-3xl">公告牌</h1>
            <nav className="-mb-1.5 flex flex-wrap gap-6">
              <TabButton
                label="全部公告"
                active={activeTab === "all"}
                onClick={() => {
                  setActiveTab("all")
                  resetPaging()
                }}
              />
              {NOTICE_TYPES.map((t) => (
                <TabButton
                  key={t}
                  label={NOTICE_TYPE_LABEL[t]}
                  active={activeTab === t}
                  onClick={() => {
                    setActiveTab(t)
                    resetPaging()
                  }}
                />
              ))}
            </nav>
          </div>

          <div className="flex shrink-0 flex-col gap-2 sm:flex-row sm:items-center">
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#8A8A8A]" />
              <input
                type="text"
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value)
                  resetPaging()
                }}
                placeholder="搜公告标题、作者..."
                className="w-48 rounded-full border py-1.5 pl-9 pr-3 text-sm text-white placeholder:text-[#8A8A8A] outline-none transition-colors focus:border-[#9933FF] md:w-56"
                style={{ backgroundColor: "#141414", borderColor: "#2A2A2A" }}
              />
            </div>
            <button
              onClick={gateOrOpenNotice}
              className="flex items-center gap-2 rounded-full px-4 py-2 text-sm font-semibold text-white transition-opacity hover:opacity-90"
              style={{ background: "linear-gradient(90deg, #9933FF, #FF33AA)" }}
            >
              <Plus className="h-4 w-4" />
              发布公告
            </button>
          </div>
        </div>

        {/* 筛选栏 —— 头部下方内容，间距对齐大厅 mt-8 */}
        <div className="mb-8 mt-8 flex flex-wrap items-center gap-4">
          <FilterSelect
            label="排序"
            value={sort}
            onChange={(v) => {
              setSort(v as SortOption)
              resetPaging()
            }}
            allValue={null}
            options={[
              { value: "latest", label: "最新发布" },
              { value: "hot", label: "最热" },
            ]}
          />
          <FilterSelect
            label="地区"
            value={cityFilter}
            onChange={(v) => {
              setCityFilter(v)
              resetPaging()
            }}
            allValue="all"
            options={[{ value: "all", label: "地区" }, ...cities.map((c) => ({ value: c, label: c }))]}
          />
          <FilterSelect
            label="风格"
            value={styleFilter}
            onChange={(v) => {
              setStyleFilter(v)
              resetPaging()
            }}
            allValue="all"
            options={[{ value: "all", label: "风格" }, ...styles.map((s) => ({ value: s, label: s }))]}
          />
        </div>

        {/* 瀑布流 */}
        {visible.length === 0 ? (
          <p className="py-20 text-center text-[#8A8A8A]">暂无符合条件的公告</p>
        ) : (
          <div className="columns-2 gap-5 md:columns-3 lg:columns-4">
            {visible.map((n) => (
              <NoticeCard key={n.id} notice={n} onClick={() => setDetail(n)} />
            ))}
          </div>
        )}

        {/* 加载更多 */}
        {hasMore && (
          <div className="mt-10 flex justify-center">
            <button
              onClick={() => setVisibleCount((c) => c + LOAD_MORE_SIZE)}
              className="rounded-full border px-6 py-2.5 text-sm text-white transition-colors hover:bg-[#141414]"
              style={{ borderColor: "#2A2A2A" }}
            >
              加载更多
            </button>
          </div>
        )}
      </div>

      <PublishNoticeModal
        open={publishOpen}
        onClose={() => { setPublishOpen(false); setEditingNotice(null) }}
        onPublished={handlePublished}
        initialNotice={editingNotice}
      />
      <PaywallModal open={paywallOpen} onClose={() => setPaywallOpen(false)} reason="本月免费公告额度(1条)已用完。" />

      <NoticeDetailModal notice={detail} onClose={() => setDetail(null)} onEdit={handleEdit} onDelete={handleDelete} />
    </div>
  )
}

function TabButton({ label, active, onClick }: { label: string; active: boolean; onClick: () => void }) {
  return (
    <button
      onClick={onClick}
      className={`relative pb-1.5 text-sm font-medium transition-colors ${
        active ? "text-white" : "text-[#9A9A9A] hover:text-white"
      }`}
    >
      {label}
      {active && (
        <span className="absolute inset-x-0 -bottom-px h-0.5 rounded-full bg-[#00AAFF]" />
      )}
    </button>
  )
}

function NoticeCard({ notice, onClick }: { notice: Notice; onClick: () => void }) {
  // 1110 欢哥: 同首页公告牌双改——标题气泡限真截断才渲染（scrollWidth 实测+ResizeObserver
  // 跟随，同构 hover-fullname 1016）；正文悬浮气泡删除（三行预览+「... 更多」+详情弹窗已足，
  // absolute+opacity-0 气泡盒参与文档滚动区计算，超长公告撑出幽灵空白）
  const titleRef = useRef<HTMLParagraphElement>(null)
  const [titleClamped, setTitleClamped] = useState(false)
  useEffect(() => {
    const el = titleRef.current
    if (!el) return
    const measure = () => setTitleClamped(el.scrollWidth > el.clientWidth + 1)
    measure()
    const ro = new ResizeObserver(measure)
    ro.observe(el)
    return () => ro.disconnect()
  }, [notice.title])

  return (
    <button
      onClick={onClick}
      className="jamony-card group mb-5 block w-full rounded-[10px] text-left transition-transform duration-200 hover:-translate-y-[3px]"
      style={{ cursor: "default" }} /* 1205 光标三则: 卡片=箭头(悬停动效表达可点);内联压全局 button:not(:disabled) 手指 */
    >
      <div
        className="relative w-full"
        style={{
          aspectRatio: notice.bgIndex % 3 === 0 ? "3 / 4" : notice.bgIndex % 2 === 0 ? "1 / 1" : "4 / 5",
        }}
      >
        {/* 背景裁切层（1103 欢哥：容器 overflow-hidden 移此处——文字层悬停气泡才能外溢卡片底） */}
        <span
          className="absolute inset-0 overflow-hidden rounded-[10px] bg-cover bg-center"
          style={{
            backgroundImage: `url('${notice.imageUrl || `/images/jamony-board-bg-${String(notice.bgIndex).padStart(2, "0")}.webp`}')`,
          }}
          aria-hidden
        />
        {/* 蒙版：整图半透明 + 底部渐变深保证文字可读 */}
        <span className="absolute inset-0 rounded-[10px] bg-black/30" />
        <span className="absolute inset-0 rounded-[10px]" style={{ background: "linear-gradient(to top, rgba(0,0,0,0.92) 0%, rgba(0,0,0,0.4) 50%, rgba(0,0,0,0.15) 100%)" }} />

        {/* 文字叠底部 */}
        <div className="absolute bottom-0 left-0 right-0 p-3">
          {/* 1204 欢哥: 发布时间从本行移到作者行——原来跟在「线下/线上约起」徽章右侧,
              易被误读成约起约定时间;时间跟作者同列才自然表达"发布于" */}
          <div className="mb-1.5 flex items-center text-[11px]">
            <span className="flex items-center gap-1 font-medium" style={{ color: NOTICE_TYPE_COLOR[notice.type] }}>
              <span className="h-2 w-2 rounded-full" style={{ backgroundColor: NOTICE_TYPE_COLOR[notice.type] }} />
              {NOTICE_TYPE_LABEL[notice.type]}
            </span>
          </div>
          {/* 1103 欢哥：标题单行截断+悬停气泡全文（named group 隔离整卡 hover，与房间卡片同款纯黑）；
              1110 欢哥：气泡只在真截断时渲染（见 NoticeCard 头部注释） */}
          <div className="group/tt relative">
            <p ref={titleRef} className="truncate text-sm font-bold leading-snug text-white">{notice.title}</p>
            {titleClamped && (
              <div className="pointer-events-none absolute inset-x-0 top-full z-50 mt-1 rounded-[8px] border px-3 py-2 text-xs leading-relaxed text-white/90 opacity-0 shadow-xl transition-opacity duration-75 group-hover/tt:opacity-100"
                style={{ borderColor: "#333", background: "#000" }}>
                {notice.title}
              </div>
            )}
          </div>
          <div className="mt-1">
            <p className="line-clamp-3 text-xs leading-relaxed" style={{ color: "#D0D0D0" }}>{notice.body}</p>
            <span className="text-[11px]" style={{ color: "#9A9A9A" }}>... 更多</span>
          </div>
          <p className="mt-2 flex items-center justify-between gap-1 text-xs" style={{ color: "#B0B0B0" }}>
            <span className="flex min-w-0 items-center gap-1">
              <Avatar nickname={notice.author} avatarUrl={notice.authorAvatar} size={14} />
              <span className="truncate">{notice.author}</span>
            </span>
            <span className="shrink-0 text-[11px]" style={{ color: "#9A9A9A" }}>{notice.time}</span>
          </p>
        </div>
      </div>
    </button>
  )
}

