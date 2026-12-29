"use client"

import { useEffect, useMemo, useRef, useState } from "react"
import { useRealtime } from "@/hooks/useRealtime"
import { useRouter } from "next/navigation"
import { Search } from "lucide-react"
import { TrackCard } from "@/components/jamony/track-card"
import { FilterSelect } from "@/components/jamony/filter-select"
import { usePlayer } from "@/components/jamony/player-context"
import { useAuth } from "@/lib/auth-context"
import { TracksSkeleton } from "@/components/jamony/tracks-skeleton"
import { type Track } from "@/lib/jamony-data"

const GRADIENTS = [
  "linear-gradient(135deg, #00AAFF, #9933FF)",
  "linear-gradient(135deg, #9933FF, #FF33AA)",
  "linear-gradient(135deg, #FF33AA, #BBEE00)",
  "linear-gradient(135deg, #00AAFF, #BBEE00)",
  "linear-gradient(135deg, #00AAFF, #FF33AA)",
  "linear-gradient(135deg, #9933FF, #BBEE00)",
]

const PAGE_SIZE = 12
const ALL = "全部"

type Tab = "全部作品" | "排练作品" | "Jam 时刻"
const TABS: Tab[] = ["全部作品", "排练作品", "Jam 时刻"]
const NATURE_OPTIONS = ["Original", "Cover"]

function matchTrack(t: Track, q: string): boolean {
  if (!q) return true
  const query = q.toLowerCase()
  const haystack = [t.title, t.author, ...t.styles, ...t.instruments, ...t.members]
    .join(" ")
    .toLowerCase()
  return haystack.includes(query)
}

function resolveTabFromUrl(): Tab {
  if (typeof window === "undefined") return "全部作品"
  const params = new URLSearchParams(window.location.search)
  const t = params.get("tab")
  if (t === "rehearsal") return "排练作品"
  if (t === "jam") return "Jam 时刻"
  return "全部作品"
}

function CategoryListInner() {
  const router = useRouter()
  const { setQueue } = usePlayer()
  const { user } = useAuth()
  const [allTracks, setAllTracks] = useState<Track[]>([])
  const [loaded, setLoaded] = useState(false)
  // 1230 欢哥令: 真·无限滚动(滚动到底向服务器取下一页,旧形态=一次全量+本地渐进,api 默认 20 条
  // 封顶→「只有 20 个作品」假象);serverTotal=服务器总数,page=已加载页
  const [serverTotal, setServerTotal] = useState(0)
  const [page, setPage] = useState(1)
  const [loadingMore, setLoadingMore] = useState(false)
  const [tab, setTab] = useState<Tab>(resolveTabFromUrl)
  const [query, setQuery] = useState("")
  const [style, setStyle] = useState(ALL)
  const [nature, setNature] = useState(ALL)
  const [instrument, setInstrument] = useState(ALL)
  const [visible, setVisible] = useState(PAGE_SIZE)
  const sentinelRef = useRef<HTMLDivElement | null>(null)

  // 切 Tab 同步到 URL（刷新/后退可还原状态）
  // 09-28 改版：本页升为 /library 一级页，URL 同步到 /library
  function changeTab(next: Tab) {
    setTab(next)
    const param = next === "排练作品" ? "rehearsal" : next === "Jam 时刻" ? "jam" : ""
    const qs = param ? `?tab=${param}` : ""
    router.replace(`/library${qs}`, { scroll: false })
  }

  // 从 API 读取作品(1230: 分页化——replace=回第一页重拉(实时刷新/首载),append=追加下一页)
  const mapWorks = (works: any[], offset: number): Track[] =>
    works.map((w: any, i: number) => ({
      id: String(w.id),
      title: w.title,
      author: w.author,
      type: w.type,
      nature: w.nature,
      styles: w.styles || [],
      instruments: w.instruments || [],
      plays: w.plays,
      likes: w.likes,
      comments: w.comments,
      duration: w.duration,
      gradient: w.coverGradient || GRADIENTS[(offset + i) % GRADIENTS.length],
      date: w.date || "",
      members: w.members || [],
      coverImage: w.coverImage || "",
      mp3Url: w.mp3Url || "",
      isLiked: w.isLiked || false,
    }))

  const loadPage = (p: number, replace: boolean) => {
    if (!replace && loadingMore) return
    if (!replace) setLoadingMore(true)
    fetch(`/api/works?limit=20&page=${p}`)
      .then(r => r.json())
      .then(data => {
        if (!data.ok) return
        const mapped = mapWorks(data.works || [], replace ? 0 : allTracks.length)
        if (replace) {
          setAllTracks(mapped)
          setQueue(mapped)
          setPage(1)
        } else {
          // 按 id 去重(服务器排序变动/并发刷新兜底);queue=全部已加载(与原语义一致)
          const seen = new Set(allTracks.map(t => t.id))
          const fresh = mapped.filter(t => !seen.has(t.id))
          if (fresh.length === 0) { setServerTotal(allTracks.length); return }
          setAllTracks([...allTracks, ...fresh])
          setQueue([...allTracks, ...fresh])
          setPage(p)
        }
        setServerTotal(Number(data.total) || 0)
        setLoaded(true)
        setLoadingMore(false)
      })
      .catch(() => setLoadingMore(false))
  }

  const fetchWorks = () => loadPage(1, true)

  // 1030 实时化：works-changed（发表审毕/自动下架/后台下架恢复）秒级重拉；
  // 不加轮询——计数类变化维持原节奏（setQueue 是 player-context 稳定引用，从依赖中去掉）
  useRealtime("works-changed", fetchWorks, { deps: [user?.id] })

  const STYLE_OPTIONS = [...new Set(allTracks.flatMap((t) => t.styles))].sort()
  const INSTRUMENT_OPTIONS = [...new Set(allTracks.flatMap((t) => t.instruments))].sort()

  const filtered = useMemo(() => {
    return allTracks.filter((t) => {
      if (tab === "排练作品" && t.type !== "rehearsal") return false
      if (tab === "Jam 时刻" && t.type !== "jam") return false
      if (style !== ALL && !t.styles.includes(style)) return false
      if (nature !== ALL && t.nature !== (nature === "Original" ? "original" : "cover"))
        return false
      if (instrument !== ALL && !t.instruments.includes(instrument)) return false
      if (query && !matchTrack(t, query)) return false
      return true
    })
  }, [allTracks, tab, query, style, nature, instrument])

  // 筛选条件变化时重置页码
  useEffect(() => {
    setVisible(PAGE_SIZE)
  }, [tab, query, style, nature, instrument])

  const shown = filtered.slice(0, visible)
  // 1230: 数据源双层——本地渐进未完 OR 服务器还有下一页
  const hasMoreLocal = visible < filtered.length
  const hasMoreServer = allTracks.length < serverTotal
  const hasMore = hasMoreLocal || hasMoreServer

  // 无限滚动(1230: 本地渐进优先,本地铺完而服务器还有→取下一页追加)
  useEffect(() => {
    const el = sentinelRef.current
    if (!el || !hasMore) return
    const observer = new IntersectionObserver(
      (entries) => {
        if (!entries[0].isIntersecting) return
        if (hasMoreLocal) setVisible((v) => v + PAGE_SIZE)
        else loadPage(page + 1, false)
      },
      { rootMargin: "200px" },
    )
    observer.observe(el)
    return () => observer.disconnect()
  }, [hasMore, hasMoreLocal, page, shown.length])

  return (
    <div className="min-h-screen bg-black pb-28">
      <div className="mx-auto max-w-7xl px-4 pt-8 sm:px-6">
        {/* 头部 —— 09-28 套用房间大厅紧凑布局：左=标题+Tab行(副标题位,gap-2),
            右=搜索框簇底对齐(items-end), 外层gap-4 */}
        <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div className="flex flex-col gap-2">
            <h1 className="text-3xl font-bold tracking-tight">作品库</h1>
            <nav className="-mb-1.5 flex flex-wrap gap-6">
              {TABS.map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => changeTab(t)}
                  className={`relative pb-1.5 text-sm font-medium transition-colors ${
                    tab === t ? "text-white" : "text-[#9A9A9A] hover:text-white"
                  }`}
                >
                  {t}
                  {tab === t && (
                    <span className="absolute inset-x-0 -bottom-px h-0.5 rounded-full bg-[#00AAFF]" />
                  )}
                </button>
              ))}
            </nav>
          </div>
          <div className="flex shrink-0 flex-col gap-2 sm:flex-row sm:items-center">
            <div className="relative w-full sm:w-72">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#666]" />
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="搜作品名、作者、标签..."
                className="w-full rounded-md border border-[#1A1A1A] bg-[#0D0D0D] py-1.5 pl-9 pr-4 text-sm text-white placeholder:text-[#666] focus:border-[#00AAFF] focus:outline-none"
              />
            </div>
          </div>
        </div>

        {/* 筛选器 —— 头部下方内容，间距对齐大厅 mt-8；按钮规格/间隔同公告牌 */}
        <div className="mb-6 mt-8 flex flex-wrap items-center gap-4">
          <FilterSelect label="风格" value={style} options={STYLE_OPTIONS.map((s) => ({ value: s, label: s }))} onChange={setStyle} />
          <FilterSelect label="性质" value={nature} options={NATURE_OPTIONS.map((s) => ({ value: s, label: s }))} onChange={setNature} />
          <FilterSelect label="乐器" value={instrument} options={INSTRUMENT_OPTIONS.map((s) => ({ value: s, label: s }))} onChange={setInstrument} />
        </div>

        {/* 作品网格 — 直接用现有的 TrackCard（已含 icon） */}
        {!loaded ? (
          <TracksSkeleton count={12} />
        ) : shown.length > 0 ? (
          <div className="grid grid-cols-2 gap-5 md:grid-cols-3 lg:grid-cols-4">
            {shown.map((t) => (
              <TrackCard key={t.id} track={t} />
            ))}
          </div>
        ) : allTracks.length === 0 ? (
          <div className="py-[60px] text-center text-sm text-[#9A9A9A]">
            作品库还没有作品，去房间里录第一首吧！
          </div>
        ) : (
          <div className="py-[60px] text-center text-sm text-[#9A9A9A]">
            没有找到符合条件的作品
          </div>
        )}

        {/* 无限滚动哨兵 / 结束提示 */}
        {shown.length > 0 && (
          <div ref={sentinelRef} className="py-8 text-center text-xs text-[#9A9A9A]">
            {hasMore ? "加载中..." : "已展示全部作品"}
          </div>
        )}
      </div>

    </div>
  )
}

export function CategoryListPage() {
  return <CategoryListInner />
}
