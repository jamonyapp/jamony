"use client"

import { useEffect, useState } from "react"
import { useRouter } from "next/navigation"
import { Play, Pause, ThumbsUp, MessageCircle, Check, ListMusic, Trash2, Flag, Share2, Download } from "lucide-react"
import { ShareMenu } from "@/components/share/share-menu"
import { usePlayer } from "@/components/jamony/player-context"
import { LikeButton } from "@/components/jamony/like-button"
import { InstrumentIcon } from "@/components/jamony/instrument-icon"
import { CommentCount } from "@/components/jamony/comment-count"
import { useComments } from "@/lib/comments-context"
import { type Track } from "@/lib/jamony-data"
import { useAuth } from "@/lib/auth-context"
import { Avatar } from "@/components/jamony/avatar"
import { useCenterToast } from "@/components/jamony/center-toast"
import { WorkLyrics } from "@/components/jamony/work-lyrics"

const GRADIENTS = [
  "linear-gradient(135deg, #00AAFF, #9933FF)",
  "linear-gradient(135deg, #9933FF, #FF33AA)",
  "linear-gradient(135deg, #FF33AA, #BBEE00)",
  "linear-gradient(135deg, #00AAFF, #BBEE00)",
  "linear-gradient(135deg, #00AAFF, #FF33AA)",
  "linear-gradient(135deg, #9933FF, #BBEE00)",
]
import { UserPopover } from "@/components/jamony/user-popover"
import { VinylRecord } from "@/components/jamony/vinyl-record"

// 10-23 欢哥定稿：遮罩点外关闭须「按下+松开都在遮罩」——click 派发到公共祖先，单判 target 会被拖出松开误关
const downOnOverlay = { current: false }

function VinylCover({ track }: { track: Track }) {
  return (
    <div
      className="relative aspect-square w-44 shrink-0 overflow-hidden rounded-xl sm:w-48"
      style={{ background: track.gradient }}
    >
      {/* 09-27 欢哥: 无封面时与作品库卡片同款——纯渐变底+VinylRecord镂空唱片纹
          (原实心#111圆盘+黑纱盖住渐变的样式废弃) */}
      {track.coverImage ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={track.coverImage} alt={track.title} className="absolute inset-0 h-full w-full object-cover" />
      ) : (
        <VinylRecord centered />
      )}
    </div>
  )
}

function Tag({ text, color }: { text: string; color: string }) {
  return (
    <span
      className="rounded-md px-2.5 py-1 text-xs font-medium"
      style={{ color, backgroundColor: `${color}26` }}
    >
      {text}
    </span>
  )
}

function SectionTitle({ children }: { children: React.ReactNode }) {
  return (
    <div className="mb-3 flex items-center gap-3">
      <h2 className="text-[13px] text-[#8A8A8A]">{children}</h2>
      <span className="h-px flex-1 bg-white/10" />
    </div>
  )
}

// 评论类型（一级评论含 replies；5.3 先用一级，5.4 接入 replies 展示）
interface Comment {
  id: number
  user_id: number
  nickname: string
  content: string
  parent_id: number | null
  reply_to_nickname: string | null
  created_at: string
  replies: Comment[]
  likes: number
  is_liked: boolean
  avatar_url?: string
}

// 相对时间格式化（刚刚 / X分钟前 / X小时前 / X天前 / 日期）
function formatRelativeTime(iso: string): string {
  const t = new Date(iso).getTime()
  const diff = Math.max(0, Date.now() - t)
  const min = Math.floor(diff / 60000)
  if (min < 1) return "刚刚"
  if (min < 60) return `${min}分钟前`
  const hr = Math.floor(min / 60)
  if (hr < 24) return `${hr}小时前`
  const day = Math.floor(hr / 24)
  if (day < 30) return `${day}天前`
  return new Date(iso).toLocaleDateString("zh-CN")
}

// 举报预设理由
const REPORT_REASONS = ["垃圾广告", "辱骂攻击", "色情低俗", "诈骗信息", "其他"]

function resolveId(): string {
  if (typeof window === "undefined") return ""
  return window.location.pathname.replace(/^\/library\//, "").replace(/\/$/, "")
}

function WorkDetailInner() {
  const router = useRouter()
  const { setQueue, playTrack, current, isPlaying, togglePlay, stop, addToPlaylist } = usePlayer()
  const [liked, setLiked] = useState(false)
  const [likeCount, setLikeCount] = useState(0)
  // 1207 下载工程: 开关值+参与者判定(服务端详情 API 下发;判定门在服务端,此处只管显灰)
  const [allowDownload, setAllowDownload] = useState(false)
  const [isParticipant, setIsParticipant] = useState(false)
  const denyToast = useCenterToast(80)
  // 1207 深夜·歌词工程: 歌词内容(折叠态在 WorkLyrics 组件内部)
  const [lyrics, setLyrics] = useState("")
  const [commentText, setCommentText] = useState("")
  const [track, setTrack] = useState<Track | null>(null)
  const [shareOpen, setShareOpen] = useState(false)
  const [workAuthors, setWorkAuthors] = useState<any[]>([])
  const [anonymousCount, setAnonymousCount] = useState(0)
  const [loading, setLoading] = useState(true)
  const [intro, setIntro] = useState("")
  const [coverSong, setCoverSong] = useState("")
  const [coverAuthor, setCoverAuthor] = useState("")
  const [remixSource, setRemixSource] = useState("")
  const [comments, setComments] = useState<Comment[]>([])
  const [pendingDelete, setPendingDelete] = useState<Comment | null>(null)
  const [replyTo, setReplyTo] = useState<{ parentId: number; nickname: string } | null>(null)
  const [pendingReport, setPendingReport] = useState<Comment | null>(null)
  const [workReportOpen, setWorkReportOpen] = useState(false)
  const [reportReason, setReportReason] = useState("")
  const [reportCustom, setReportCustom] = useState("")
  const [reportSent, setReportSent] = useState(false)
  const { loggedIn, setShowLoginModal, user } = useAuth()
  const { adjustCount } = useComments()

  const handleSendComment = async () => {
    if (!loggedIn) { setShowLoginModal(true); return }
    if (!commentText.trim() || !user || !track) return
    const content = commentText.trim()
    const parentId = replyTo?.parentId || null
    const replyToNickname = replyTo?.nickname || null
    setCommentText("")
    setReplyTo(null)
    try {
      const r = await fetch(`/api/works/${track.id}/comments`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ userId: user.id, content, parentId, replyToNickname }),
      })
      const data = await r.json()
      if (data.ok) {
        // 客户端补头像：POST 返回体可能不带 avatar_url，用当前登录用户头像兜底
        // （与公告牌 comment-section.tsx 同规则，评论后立刻显示真实头像，无需刷新）
        const nc = { ...data.comment, avatar_url: user.avatarUrl }
        if (parentId) {
          // 回复：追加到父评论 replies（回复不计入 works.comments）
          setComments((cs) => cs.map((c) => c.id === parentId ? { ...c, replies: [...c.replies, nc] } : c))
        } else {
          // 一级评论：顶部 + 评论数 +1
          setComments((cs) => [nc, ...cs])
          adjustCount(track.id, 1, track.comments)
        }
      }
    } catch {}
  }

  const handleDeleteComment = async (commentId: number, parentId: number | null) => {
    if (!user || !track) return
    try {
      const r = await fetch(`/api/works/${track.id}/comments/${commentId}?userId=${user.id}`, { method: 'DELETE' })
      const data = await r.json()
      if (data.ok) {
        if (parentId) {
          // 删除回复：从父评论 replies 移除（回复不计入 works.comments）
          setComments((cs) => cs.map((c) => c.id === parentId ? { ...c, replies: c.replies.filter((r) => r.id !== commentId) } : c))
        } else {
          // 删除一级评论：移除 + 评论数 -1
          setComments((cs) => cs.filter((c) => c.id !== commentId))
          adjustCount(track.id, -1, track.comments)
        }
      }
    } catch {}
  }

  // 评论点赞/取消（一级评论与回复通用，遍历 comments + replies 更新）
  const handleLikeComment = async (commentId: number, isLiked: boolean) => {
    if (!loggedIn) { setShowLoginModal(true); return }
    if (!user || !track) return
    const action = isLiked ? 'unlike' : 'like'
    const delta = isLiked ? -1 : 1
    // 乐观更新
    setComments((cs) => cs.map((c) => {
      if (c.id === commentId) return { ...c, is_liked: !isLiked, likes: c.likes + delta }
      if (c.replies.some((r) => r.id === commentId)) {
        return { ...c, replies: c.replies.map((r) => r.id === commentId ? { ...r, is_liked: !isLiked, likes: r.likes + delta } : r) }
      }
      return c
    }))
    try {
      const r = await fetch(`/api/works/${track.id}/comments/${commentId}/like`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ userId: user.id, action }),
      })
      const data = await r.json()
      if (data.ok) {
        // 后端准确值校正
        setComments((cs) => cs.map((c) => {
          if (c.id === commentId) return { ...c, likes: data.likes }
          if (c.replies.some((r) => r.id === commentId)) {
            return { ...c, replies: c.replies.map((r) => r.id === commentId ? { ...r, likes: data.likes } : r) }
          }
          return c
        }))
      }
    } catch {}
  }

  // 举报评论
  const handleReport = async () => {
    if (!user || !track || !pendingReport) return
    const desc = reportCustom.trim()
    if (desc.length < 20) return
    const reason = reportReason === "其他" ? desc : `${reportReason}：${desc}`
    try {
      await fetch(`/api/works/${track.id}/comments/${pendingReport.id}/report`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ userId: user.id, reason }),
      })
      setPendingReport(null)
      setReportReason("")
      setReportCustom("")
      setReportSent(true)
      setTimeout(() => setReportSent(false), 2000)
    } catch {}
  }

  // 举报作品本体(1024 举报系统: 详情页此前零通道——评论能举报而作品不能)
  const handleReportWork = async () => {
    if (!user || !track) return
    const desc = reportCustom.trim()
    if (desc.length < 20) return
    const reason = reportReason === "其他" ? desc : `${reportReason}：${desc}`
    try {
      await fetch(`/api/works/${track.id}/report`, {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ reason }),
      })
      setWorkReportOpen(false)
      setReportReason("")
      setReportCustom("")
      setReportSent(true)
      setTimeout(() => setReportSent(false), 2000)
    } catch {}
  }

  // 从 /api/works 读取作品
  useEffect(() => {
    const id = resolveId()
    if (!id) { setLoading(false); return }

    const uidQ = user?.id ? `?userId=${user.id}` : ""
    Promise.all([
      fetch(`/api/works/${id}${uidQ}`).then(r => r.json()),
      fetch(`/api/works${uidQ}`).then(r => r.json()),
    ]).then(([workData, allData]) => {
      if (workData.ok) {
        const w = workData.work
        const mapped: Track = {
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
          gradient: w.coverGradient || GRADIENTS[w.id % GRADIENTS.length],
          date: w.date || "",
          members: w.members || [],
          coverImage: w.coverImage || "",
          mp3Url: w.mp3Url || "",
        }
        setTrack(mapped)
        setLikeCount(w.likes)
        setLiked(w.isLiked || false)
        setAllowDownload(Boolean(w.allowDownload))
        setIsParticipant(Boolean(w.isParticipant))
        setLyrics(w.lyrics || "")
        setWorkAuthors(w.authors || [])
        setAnonymousCount(w.anonymousCount || 0)
        setIntro(w.description || "")
        setCoverSong(w.coverSong || "")
        setCoverAuthor(w.coverAuthor || "")
        setRemixSource(w.source || "")
      }
      if (allData.ok) {
        const queue: Track[] = allData.works.map((wr: any, i: number) => ({
          id: String(wr.id),
          title: wr.title,
          author: wr.author,
          type: wr.type,
          nature: wr.nature,
          styles: wr.styles || [],
          instruments: wr.instruments || [],
          plays: wr.plays,
          likes: wr.likes,
          comments: wr.comments,
          duration: wr.duration,
          gradient: wr.coverGradient || GRADIENTS[i % GRADIENTS.length],
          date: wr.date || "",
          members: wr.members || [],
          coverImage: wr.coverImage || "",
          mp3Url: wr.mp3Url || "",
        }))
        setQueue(queue)
      }
      setLoading(false)
    }).catch(() => setLoading(false))
  }, [setQueue, user?.id])

  // 拉取评论列表
  useEffect(() => {
    if (!track) return
    const uidQ = user?.id ? `?userId=${user.id}` : ""
    fetch(`/api/works/${track.id}/comments${uidQ}`)
      .then((r) => r.json())
      .then((data) => { if (data.ok) setComments(data.comments) })
      .catch(() => {})
  }, [track?.id, user?.id])

  // 加载中
  if (loading) {
    return <div className="min-h-screen bg-black text-white flex items-center justify-center"><p className="text-[#8A8A8A]">加载中...</p></div>
  }

  // 如果没找到作品
  if (!track) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-4 bg-black text-white">
        <p className="text-[#9A9A9A]">作品未找到</p>
        <button onClick={() => router.push("/library")} className="text-sm text-[#00AAFF] hover:underline">
          返回作品库
        </button>
      </div>
    )
  }

  const isCurrent = current?.id === track.id
  const isCurrentPlaying = isCurrent && isPlaying

  function handlePlay() {
    if (!track) return
    if (isCurrent) {
      togglePlay()
    } else {
      playTrack(track)
    }
  }


  // 1205: 乐器emoji散表退役,统一走 InstrumentIcon 字典(原表新旧键+电子,字典均已覆盖;快照固化语义不变)

  // 详情行
  const detailRows = [
    { label: "创作类型", value: track.type === "rehearsal" ? "排练作品" : "Jam 时刻" },
    { label: "性质", value: track.nature === "original" ? "原创" : track.nature === "cover" ? "翻唱" : "Remix" },
    { label: "风格", value: track.styles.join(" · ") },
    // 1127 欢哥拍板(实例20260706-111): 乐器行从署名快照取(有is_system维度)——looper项出圆形logo,
    // 文案同步「乐器」→「参与乐器」(准确语义=真人参与合奏的乐器,非「能听到什么乐器」;匿名乐手乐器照显示=乐器维度非身份维度)
    { label: "参与乐器", value: workAuthors.length > 0
      ? <>{[...workAuthors].sort((a: any, b: any) => Number(a.is_system) - Number(b.is_system)).map((a: any, i: number) => (
          <InstrumentIcon key={i} value={a.is_system ? "LOGO" : (a.instrument_category || "其他")} size={22} className="mr-1.5 align-[-2px]" />))}</>
      : <>{track.instruments.map((cat: string, i: number) => (
          <InstrumentIcon key={i} value={cat} size={22} className="mr-1.5 align-[-2px]" />))}</> },
    { label: "发表时间", value: track.date },
    { label: "时长", value: track.duration },
  ]

  // 给乐手分配假渐变和乐器
  const musicianGradients = [
    "linear-gradient(135deg,#00AAFF,#9933FF)",
    "linear-gradient(135deg,#9933FF,#FF33AA)",
    "linear-gradient(135deg,#FF33AA,#BBEE00)",
    "linear-gradient(135deg,#00AAFF,#BBEE00)",
    "linear-gradient(135deg,#00AAFF,#FF33AA)",
    "linear-gradient(135deg,#9933FF,#BBEE00)",
  ]

  return (
    <div className="min-h-screen bg-black pb-28 text-white">
      <div className="mx-auto w-full max-w-3xl px-4 pb-32">
        {/* 主视觉区 */}
        <section className="flex flex-col gap-5 pt-2 sm:flex-row sm:items-stretch">
          <button
            type="button"
            onClick={handlePlay}
            className="group relative w-44 shrink-0 self-start sm:w-48"
            aria-label={isCurrentPlaying ? "暂停" : "播放"}
          >
            <VinylCover track={track} />
            <div className={`absolute inset-0 flex items-center justify-center rounded-xl transition-colors ${isCurrentPlaying ? "bg-black/30" : "bg-black/0 group-hover:bg-black/30"}`}>
              <span
                className={`flex h-12 w-12 items-center justify-center rounded-md bg-black/60 text-white backdrop-blur transition-all ${
                  isCurrentPlaying
                    ? "scale-100 opacity-100"
                    : "scale-90 opacity-0 group-hover:scale-100 group-hover:opacity-100"
                }`}
              >
                {isCurrentPlaying ? (
                  <Pause className="h-5 w-5 fill-white" />
                ) : (
                  <Play className="ml-0.5 h-5 w-5 fill-white" />
                )}
              </span>
            </div>
          </button>

          {/* 右侧：上半（信息列 + CTA）+ 下半（简介框拉通到最右） */}
          <div className="flex flex-1 flex-col gap-3 pt-1">
            <div className="flex gap-5 sm:items-start">
              <div className="flex flex-1 flex-col gap-3">
                <h1 className="text-2xl font-bold text-white sm:text-[28px]">
                  {track.title}
                </h1>

                <div className="flex flex-wrap gap-2">
                  {track.styles.map((s) => (
                    <Tag key={s} text={s} color="#00AAFF" />
                  ))}
                  <Tag text={track.nature === "original" ? "原创" : track.nature === "cover" ? "翻唱" : "Remix"} color="#FF33AA" />
                </div>

                {/* 翻唱/Remix 来源（发表时若填写则显示） */}
                {track.nature === "cover" && (coverSong || coverAuthor) && (
                  <p className="text-xs text-[#8A8A8A]">
                    翻唱自{coverSong ? `《${coverSong}》` : ""}{coverAuthor ? ` - ${coverAuthor}` : ""}
                  </p>
                )}
                {track.nature === "remix" && remixSource && (
                  <p className="text-xs text-[#8A8A8A]">素材来源：{remixSource}</p>
                )}
              </div>

              {/* CTA — 右上角小卡片 */}
              <div className="flex shrink-0 flex-col items-center gap-3 rounded-xl border border-white/10 bg-[#0D0D0D] px-5 py-4 sm:w-56">
                <p className="text-sm font-bold text-white">听不过瘾？来玩真的！</p>
                <button
                  type="button"
                  onClick={() => {
                    router.push("/lobby")
                  }}
                  className="flex items-center justify-center gap-2 rounded-full px-5 py-2 text-sm font-semibold text-white transition-opacity hover:opacity-80"
                  style={{ background: "linear-gradient(135deg, #9933FF, #FF33AA)" }}
                >
                  去房间大厅
                </button>
              </div>
            </div>

            {/* 操作行(1024 欢哥验收三轮: 提出信息列横贯右列全宽——举报右端与下方作品详情表格右端对齐) */}
            <div className="flex flex-wrap items-center justify-between gap-y-2 pt-1 text-sm text-white">
              <div className="flex items-center gap-x-3">
                <button
                  type="button"
                  onClick={handlePlay}
                  className="flex items-center gap-1.5 whitespace-nowrap"
                >
                  <Play className="h-4 w-4" fill="currentColor" />
                  {track.plays}
                </button>
                <LikeButton workId={track.id} isLiked={liked} likes={likeCount} iconClass="h-4 w-4" />
                <CommentCount
                  workId={track.id}
                  count={track.comments}
                  iconClass="h-4 w-4"
                  onClick={() => document.getElementById('comments')?.scrollIntoView({ behavior: 'smooth' })}
                />
                <button
                  type="button"
                  onClick={() => addToPlaylist(track)}
                  className="flex items-center gap-1.5 whitespace-nowrap text-sm text-white/70 transition-colors hover:text-white"
                >
                  <ListMusic className="h-4 w-4" />
                  加入播放列表
                </button>
                {/* 1110 分享第一步(欢哥): Share2 按钮+下拉菜单静态壳,行为下一步;
                    位置/形态=1110 夜战验收批定稿(操作行内,「加入播放列表」右邻) */}
                <div className="relative">
                  <button
                    type="button"
                    onClick={() => setShareOpen(v => !v)}
                    className="jamony-tip-host flex items-center gap-1.5 whitespace-nowrap text-sm text-white/70 transition-colors hover:text-white"
                    aria-label="分享作品"
                  >
                    <Share2 className="h-4 w-4" />
                    分享
                    <span className="jamony-tip left-0 top-full mt-1.5">分享作品</span>
                  </button>
                  <ShareMenu open={shareOpen} onClose={() => setShareOpen(false)} workId={track.id} title={track.title} />
                </div>
                {/* 1207 下载工程: 常驻显示(欢哥晚三定稿);灰态=开关关∧非参与者,仍可点击→居中 toast;
                    可下=同源 GET download 端点(带 cookie),壳 will-download 弹系统保存框 */}
                {allowDownload || isParticipant ? (
                  <a
                    href={`/api/works/${track.id}/download`}
                    download
                    className="flex items-center gap-1.5 whitespace-nowrap text-sm text-white/70 transition-colors hover:text-white"
                  >
                    <Download className="h-4 w-4" />
                    下载
                  </a>
                ) : (
                  <button
                    type="button"
                    onClick={() => denyToast.show()}
                    className="flex items-center gap-1.5 whitespace-nowrap text-sm text-white/30 transition-colors hover:text-white/40"
                    aria-label="该作品发表者未开放下载。"
                  >
                    <Download className="h-4 w-4" />
                    下载
                  </button>
                )}
              </div>
              <button
                type="button"
                onClick={() => { if (!user) { router.push('/login'); return } setWorkReportOpen(true) }}
                className="jamony-tip-host flex items-center gap-1.5 whitespace-nowrap text-sm text-white/70 transition-colors hover:text-white"
                aria-label="举报该作品"
              >
                <Flag className="h-4 w-4" />
                举报
                <span className="jamony-tip left-0 top-full mt-1.5">举报该作品</span>
              </button>
            </div>

            {/* 作品简介 — 去框纯文字，统一字号，预设 2 行空间，从第一行左端开始，贴齐封面底 */}
            <p className="mt-auto line-clamp-2 min-h-[2.875rem] text-sm leading-relaxed text-[#C9C9C9]">
              <span className="text-[#8A8A8A]">作品简介</span>　　{intro || "考验悟性的时刻到了！这些随性的乐手什么都不想说。"}
            </p>
          </div>
        </section>

        {/* 作品详情区 */}
        <section className="mt-10">
          <SectionTitle>作品详情</SectionTitle>
          <dl className="grid grid-cols-1 overflow-hidden rounded-xl border border-white/10 sm:grid-cols-2">
            {detailRows.map((row) => (
              <div
                key={row.label}
                className="flex items-start gap-3 border-b border-white/10 px-4 py-3 sm:[&:nth-last-child(-n+1)]:border-b-0"
              >
                <dt className="w-20 shrink-0 text-sm text-[#8A8A8A]">{row.label}</dt>
                <dd className="text-sm text-white">{row.value}</dd>
              </div>
            ))}
          </dl>
        </section>

        {/* 参与乐手区 */}
        <section className="mt-10">
          <SectionTitle>参与乐手</SectionTitle>

          {/* 署名乐手 */}
          {[...workAuthors].sort((a: any, b: any) => Number(a.is_system) - Number(b.is_system)).filter((a: any) => !a.is_anonymous).length > 0 && (
            <div className="mt-3 flex flex-wrap gap-x-6 gap-y-4">
              {[...workAuthors].sort((a: any, b: any) => Number(a.is_system) - Number(b.is_system)).filter((a: any) => !a.is_anonymous).map((a: any, i: number) => (
                <div key={a.user_id || `anon-${i}`} className="flex items-center gap-2">
                  <UserPopover nickname={a.nickname}><Avatar nickname={a.nickname} avatarUrl={a.avatar_url} size={36} /></UserPopover>
                  <span className="text-sm text-white"><UserPopover nickname={a.nickname}>{a.nickname}</UserPopover></span>
                </div>
              ))}
            </div>
          )}

          {/* 匿名乐手 */}
          {anonymousCount > 0 && (
            <p className="mt-3 text-sm" style={{ color: "#8A8A8A" }}>
              {anonymousCount}位匿名乐手
            </p>
          )}
        </section>

        {/* 1207 深夜·歌词工程: 歌词板块(欢哥定位=参与乐手下/评论区上;无词不渲染;默认10行折叠可开可回) */}
        {lyrics && (
          <section className="mt-10">
            <SectionTitle>歌词</SectionTitle>
            <WorkLyrics lyrics={lyrics} />
          </section>
        )}

        {/* 评论区 — 可滚动 + 时间戳 + 输入框 */}
        <section id="comments" className="mt-10">
          <div className="mb-3 flex items-center gap-3">
            <h2 className="text-[13px] text-[#8A8A8A]">评论区</h2>
            <span className="h-px flex-1 bg-white/10" />
            <span className="text-[11px]" style={{ color: "#666" }}>你可以摇滚，但文明永不过时。</span>
            <span className="h-px flex-1 bg-white/10" />
          </div>

          {/* 评论输入框 */}
          <div className="mb-4 flex gap-3">
            <Avatar nickname={user?.nickname || "U"} avatarUrl={user?.avatarUrl} size={32} className="mt-1" />
            <div className="flex flex-1 flex-col gap-2">
              {replyTo && (
                <div className="flex items-center gap-2 text-xs" style={{ color: "#8A8A8A" }}>
                  <span>回复 {replyTo.nickname}</span>
                  <button
                    type="button"
                    onClick={() => setReplyTo(null)}
                    className="text-[#666] transition-colors hover:text-white"
                  >
                    取消
                  </button>
                </div>
              )}
              <textarea
                value={commentText}
                onChange={(e) => setCommentText(e.target.value)}
                placeholder={replyTo ? `回复 ${replyTo.nickname}…` : "说点什么…"}
                rows={2}
                maxLength={200}
                className="w-full resize-none rounded-lg border border-[#1A1A1A] bg-[#0D0D0D] px-3 py-2 text-sm text-white placeholder:text-[#666] outline-none transition-colors focus:border-[#00AAFF]"
              />
              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={handleSendComment}
                  disabled={!commentText.trim()}
                  className="rounded-md px-4 py-1.5 text-xs font-medium text-white transition-opacity disabled:opacity-30"
                  style={{ background: "linear-gradient(135deg, #00AAFF, #9933FF)" }}
                >
                  发送
                </button>
              </div>
            </div>
          </div>

          {/* 评论列表 */}
          {comments.length === 0 ? (
            <p className="py-8 text-center text-sm text-[#8A8A8A]">还没有评论，来抢沙发吧</p>
          ) : (
            <div className="max-h-[440px] overflow-y-auto rounded-xl border border-white/10">
              <ul>
                {comments.map((c) => (
                  <li key={c.id} className="border-b border-white/10 px-4 py-3 last:border-b-0">
                    <div className="flex items-start gap-2.5">
                      <UserPopover nickname={c.nickname}><Avatar nickname={c.nickname} avatarUrl={c.avatar_url} size={28} /></UserPopover>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-baseline gap-2">
                          <span className="text-sm font-medium text-white"><UserPopover nickname={c.nickname}>{c.nickname}</UserPopover></span>
                          <span className="text-[11px] text-[#666]">{formatRelativeTime(c.created_at)}</span>
                          {c.user_id === user?.id && (
                            <button
                              type="button"
                              onClick={() => setPendingDelete(c)}
                              className="ml-auto text-[#999] transition-colors hover:text-[#FF33AA]"
                              aria-label="删除评论"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          )}
                        </div>
                        <p className="mt-0.5 text-sm text-[#C9C9C9]">{c.content}</p>
                        <div className="mt-1 flex items-center gap-4">
                          <button
                            type="button"
                            onClick={() => handleLikeComment(c.id, c.is_liked)}
                            className="flex items-center gap-1 text-[11px] transition-transform active:scale-125"
                            style={{ color: c.is_liked ? "#00AAFF" : "#666" }}
                            aria-label="点赞"
                          >
                            <ThumbsUp className="h-3 w-3" fill={c.is_liked ? "#00AAFF" : "none"} />
                            {c.likes}
                          </button>
                          <button
                            type="button"
                            onClick={() => setReplyTo({ parentId: c.id, nickname: c.nickname })}
                            className="text-[11px] text-[#666] transition-colors hover:text-white"
                          >
                            回复
                          </button>
                          {c.user_id !== user?.id && (
                            <button
                              type="button"
                              onClick={() => setPendingReport(c)}
                              className="ml-auto text-[11px] text-[#666] transition-colors hover:text-[#FF33AA]"
                            >
                              举报
                            </button>
                          )}
                        </div>

                        {/* 回复列表（字号小颜色暗） */}
                        {c.replies.length > 0 && (
                          <div className="mt-2 space-y-2 border-l border-white/10 pl-3">
                            {c.replies.map((r) => (
                              <div key={r.id} className="flex items-start gap-2">
                                <UserPopover nickname={r.nickname}><Avatar nickname={r.nickname} avatarUrl={r.avatar_url} size={22} /></UserPopover>
                                <div className="min-w-0 flex-1">
                                  <div className="flex items-baseline gap-2">
                                    <span className="text-xs font-medium text-white"><UserPopover nickname={r.nickname}>{r.nickname}</UserPopover></span>
                                    <span className="text-[10px] text-[#666]">{formatRelativeTime(r.created_at)}</span>
                                    {r.user_id === user?.id && (
                                      <button
                                        type="button"
                                        onClick={() => setPendingDelete(r)}
                                        className="ml-auto text-[#999] transition-colors hover:text-[#FF33AA]"
                                        aria-label="删除回复"
                                      >
                                        <Trash2 className="h-3 w-3" />
                                      </button>
                                    )}
                                  </div>
                                  <p className="mt-0.5 text-xs text-[#A0A0A0]">
                                    {r.reply_to_nickname && <span className="text-[#666]">回复 {r.reply_to_nickname}：</span>}
                                    {r.content}
                                  </p>
                                  <div className="mt-1 flex items-center gap-3">
                                    <button
                                      type="button"
                                      onClick={() => handleLikeComment(r.id, r.is_liked)}
                                      className="flex items-center gap-1 text-[10px] transition-transform active:scale-125"
                                      style={{ color: r.is_liked ? "#00AAFF" : "#666" }}
                                      aria-label="点赞"
                                    >
                                      <ThumbsUp className="h-2.5 w-2.5" fill={r.is_liked ? "#00AAFF" : "none"} />
                                      {r.likes}
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => setReplyTo({ parentId: c.id, nickname: r.nickname })}
                                      className="text-[10px] text-[#666] transition-colors hover:text-white"
                                    >
                                      回复
                                    </button>
                                    {r.user_id !== user?.id && (
                                      <button
                                        type="button"
                                        onClick={() => setPendingReport(r)}
                                        className="ml-auto text-[10px] text-[#666] transition-colors hover:text-[#FF33AA]"
                                      >
                                        举报
                                      </button>
                                    )}
                                  </div>
                                </div>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    </div>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </section>

        {/* 举报作品弹窗(1024 举报系统; 理由组与评论举报共享 REPORT_REASONS) */}
        {workReportOpen && (
          <div
            className="fixed inset-0 z-[60] flex items-center justify-center p-6"
            style={{ background: "rgba(0,0,0,0.6)" }}
            onMouseDown={(e) => { downOnOverlay.current = e.target === e.currentTarget }} onClick={(e) => { if (e.target === e.currentTarget && downOnOverlay.current) setWorkReportOpen(false) }}
          >
            <div
              className="w-full max-w-sm rounded-2xl border p-5"
              style={{ background: "#0D0D0D", borderColor: "#1A1A1A" }}
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center gap-2 text-sm text-white">
                <Flag className="h-4 w-4" style={{ color: "#FF33AA" }} />
                举报这个作品
              </div>
              <div className="mt-3 flex flex-wrap gap-2">
                {REPORT_REASONS.map((r) => (
                  <button
                    key={r}
                    type="button"
                    onClick={() => setReportReason(r)}
                    className="rounded-md px-3 py-1 text-xs transition-colors"
                    style={reportReason === r
                      ? { background: "linear-gradient(135deg, #FF33AA, #9933FF)", color: "#FFF" }
                      : { border: "1px solid #2A2A2A", color: "#9A9A9A" }}
                  >
                    {r}
                  </button>
                ))}
              </div>
              <textarea
                value={reportCustom}
                onChange={(e) => setReportCustom(e.target.value)}
                placeholder="请具体说明违规情况（至少 20 字）"
                rows={3}
                maxLength={90}
                className="mt-3 w-full resize-none rounded-lg border border-[#2A2A2A] bg-black px-3 py-2 text-xs text-white outline-none placeholder:text-[#666] focus:border-[#00AAFF]"
              />
              <p className="mt-1 text-right text-[10px] tabular-nums" style={{ color: reportCustom.trim().length >= 80 ? "#FF5C5C" : "#8A8A8A" }}>已输入 {reportCustom.trim().length} 字 · 20~90</p>
              <div className="mt-4 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => { setWorkReportOpen(false); setReportReason(""); setReportCustom("") }}
                  className="px-4 py-1.5 text-xs text-[#9A9A9A] transition-colors hover:text-white"
                >
                  取消
                </button>
                <button
                  type="button"
                  disabled={!reportReason || reportCustom.trim().length < 20}
                  onClick={handleReportWork}
                  className="rounded-md px-4 py-1.5 text-xs font-medium text-white disabled:opacity-30"
                  style={{ background: "linear-gradient(135deg, #FF33AA, #9933FF)" }}
                >
                  提交举报
                </button>
              </div>
            </div>
          </div>
        )}

        {/* 删除评论确认弹窗 */}
        {pendingDelete && (
          <div
            className="fixed inset-0 z-[60] flex items-center justify-center p-6"
            style={{ background: "rgba(0,0,0,0.6)" }}
            onMouseDown={(e) => { downOnOverlay.current = e.target === e.currentTarget }} onClick={(e) => { if (e.target === e.currentTarget && downOnOverlay.current) setPendingDelete(null) }}
          >
            <div
              className="w-full max-w-sm rounded-2xl border p-5"
              style={{ background: "#0D0D0D", borderColor: "#1A1A1A" }}
              onClick={(e) => e.stopPropagation()}
            >
              <p className="text-sm text-white">确认删除这条评论吗？</p>
              <p className="mt-1 text-xs text-[#8A8A8A] line-clamp-2">{pendingDelete.content}</p>
              <div className="mt-4 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setPendingDelete(null)}
                  className="px-4 py-1.5 text-xs text-[#9A9A9A] transition-colors hover:text-white"
                >
                  取消
                </button>
                <button
                  type="button"
                  onClick={async () => {
                    await handleDeleteComment(pendingDelete.id, pendingDelete.parent_id)
                    setPendingDelete(null)
                  }}
                  className="rounded-md px-4 py-1.5 text-xs font-medium text-white"
                  style={{ background: "linear-gradient(135deg, #FF33AA, #9933FF)" }}
                >
                  删除
                </button>
              </div>
            </div>
          </div>
        )}

        {/* 举报评论弹窗 */}
        {pendingReport && (
          <div
            className="fixed inset-0 z-[60] flex items-center justify-center p-6"
            style={{ background: "rgba(0,0,0,0.6)" }}
            onMouseDown={(e) => { downOnOverlay.current = e.target === e.currentTarget }} onClick={(e) => { if (e.target === e.currentTarget && downOnOverlay.current) { setPendingReport(null); setReportReason(""); setReportCustom("") } }}
          >
            <div
              className="w-full max-w-sm rounded-2xl border p-5"
              style={{ background: "#0D0D0D", borderColor: "#1A1A1A" }}
              onClick={(e) => e.stopPropagation()}
            >
              <p className="text-sm text-white">举报这条评论</p>
              <p className="mt-1 text-xs text-[#8A8A8A] line-clamp-2">{pendingReport.content}</p>
              <div className="mt-3 flex flex-wrap gap-2">
                {REPORT_REASONS.map((r) => (
                  <button
                    key={r}
                    type="button"
                    onClick={() => setReportReason(r)}
                    className="rounded-md px-3 py-1 text-xs transition-colors"
                    style={reportReason === r
                      ? { background: "linear-gradient(135deg, #FF33AA, #9933FF)", color: "#fff" }
                      : { background: "#161616", color: "#8A8A8A" }}
                  >
                    {r}
                  </button>
                ))}
              </div>
              <textarea
                value={reportCustom}
                onChange={(e) => setReportCustom(e.target.value)}
                placeholder="请具体说明违规情况（至少 20 字）"
                rows={3}
                maxLength={90}
                className="mt-2 w-full resize-none rounded-lg border border-[#1A1A1A] bg-black px-3 py-2 text-xs text-white outline-none placeholder:text-[#555] focus:border-[#00AAFF]"
              />
              <p className="mt-1 text-right text-[10px] tabular-nums" style={{ color: reportCustom.trim().length >= 80 ? "#FF5C5C" : "#8A8A8A" }}>已输入 {reportCustom.trim().length} 字 · 20~90</p>
              <div className="mt-4 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => { setPendingReport(null); setReportReason(""); setReportCustom("") }}
                  className="px-4 py-1.5 text-xs text-[#9A9A9A] transition-colors hover:text-white"
                >
                  取消
                </button>
                <button
                  type="button"
                  disabled={!reportReason || reportCustom.trim().length < 20}
                  onClick={handleReport}
                  className="rounded-md px-4 py-1.5 text-xs font-medium text-white disabled:opacity-30"
                  style={{ background: "linear-gradient(135deg, #FF33AA, #9933FF)" }}
                >
                  提交举报
                </button>
              </div>
            </div>
          </div>
        )}

        {/* 举报成功提示 */}
        {reportSent && (
          <div className="fixed bottom-6 left-1/2 z-[60] -translate-x-1/2 rounded-md px-4 py-2 text-xs text-white" style={{ background: "linear-gradient(135deg, #00AAFF, #9933FF)" }}>
            举报已提交，感谢反馈
          </div>
        )}

        {/* 1207 下载工程: 未开放下载居中提示(share「链接已复制」同款盒·内容区正中) */}
        {denyToast.node(<>该作品发表者未开放下载。</>)}

      </div>

    </div>
  )
}

export function WorkDetailPage() {
  return <WorkDetailInner />
}
