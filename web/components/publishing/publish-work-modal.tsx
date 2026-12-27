"use client"

import type React from "react"
import { useCallback, useEffect, useRef, useState } from "react"
import {
  X,
  Loader2,
  Play,
  Pause,
  Square,
  Check,
  Shield,
  Upload,
  RefreshCw,
  ChevronRight,
  AlertTriangle,
  Headphones,
  Volume2,
} from "lucide-react"
import { autoMix, type MixTrackInfo } from "@/lib/auto-mix"
import { FilterSelect } from "@/components/jamony/filter-select"
import { InstrumentIcon } from "@/components/jamony/instrument-icon"
import { Avatar } from "@/components/jamony/avatar"
import { useRestrictedDialog } from "@/components/jamony/restricted-dialog"

/* ============ 类型 ============ */
interface Author {
  id: string
  name: string
  anonymous: boolean
  instrument: string // emoji
  avatarUrl?: string // 1216 发表弹窗头像根治: 与用户表一致的真头像(session_tracks 广播层 JOIN users 下发)
}

/** 全量作者记录（含匿名，用于留档） */
interface TrackAuthorRecord {
  userId: number
  nickname: string
  instrumentCategory: string
  isAnonymous: boolean
}

interface PublishWorkModalProps {
  open: boolean
  onClose: () => void
  session: { index: number; duration: string }
  roomName: string
  roomStyle: string
  authors: Author[]
  anonymousCount: number
  hasDrumTrack: boolean
  /* 真实混音 + 发表 */
  roomId?: string
  sessionId?: number
  currentUserId?: number
  /** 已授权分轨的 id 列表（allow_use === true），按此顺序取 WAV */
  authorizedTrackIds?: number[]
  /** 各分轨是否鼓机轨，与 authorizedTrackIds 一一对应 */
  authorizedTrackIsDrums?: boolean[]
  /** 全量作者（含匿名 user_id/nickname/instrument_category），用于发表存档 */
  allTrackAuthors?: TrackAuthorRecord[]
  /** 发表成功后回调（通知父组件刷新 session 状态） */
  onPublished?: () => void
  /* demo 用：初始注入错误态 */
  forceMixError?: boolean
  forcePublishFail?: boolean
  forceLockLost?: boolean
  /** 当前 session 的最新 publisher_user_id（socket 实时更新，用于检测锁丢失） */
  livePublisherUserId?: number | null
  /** 1026 注入模式：成品已在发表混音器渲染（用户参数+定位器区间），跳过内部 autoMix 直达表单 */
  injectedMix?: { mp3Blob: Blob; durationSec: number; mixParamsJson: string } | null
  /** 1026 发表锁 deadline（epoch ms；claimed_at+15min，混音器与卡片共用同一倒计时）；缺省回退旧5分钟 */
  deadlineMs?: number | null
  /** 1026 往返保留：关卡调参再点发表作品回来，已填字段不清零（只重注入新成品 blob） */
  keepFieldsOnReopen?: boolean
}

type State = "mixing" | "form" | "publishing" | "success" | "failure" | "lockLost"

const STYLES = [
  "摇滚",
  "民谣",
  "爵士",
  "布鲁斯",
  "放克",
  "雷鬼",
  "电子",
  "古典",
  "流行",
  "嘻哈",
  "R&B",
  "国风",
  "金属",
  "ACG",
  "实验",
]

const PALETTE = ["#00AAFF", "#9933FF", "#FF33AA", "#BBEE00"]

const DECLARATION = `【jamony 作品发布声明】
1. 共创：本作品由房间内所有授权参与者共同创作，所有署名作者共享创作权，无独占者。发表者仅代为发起流程，不享额外权益。任何商用行为请联系创作者或创作者之间自行协商。
2. 责任：所有署名作者对本作品内容（演奏、改编、来源标注）共同负责。jamony 仅作展示与技术平台，不参与创作，不承担任何连带责任。
3. 不可删除：作品一经发表不可删除。退出署名须至「个人信息页 → 我参与的作品」取消署名（变更匿名，不可恢复）。
4. 版权与来源：原创须为共创者原创；翻唱/Remix 建议标注来源。涉第三方版权由作者自行处理授权。
5. jamony 有权对涉权/违规作品经核实后下架。`

/* 随机品牌渐变 */
function randomGradient(): string {
  const n = Math.random() > 0.5 ? 3 : 2
  const shuffled = [...PALETTE].sort(() => Math.random() - 0.5).slice(0, n)
  const angle = Math.floor(Math.random() * 360)
  return `linear-gradient(${angle}deg, ${shuffled.join(", ")})`
}

/* 黑胶纹理 */
function VinylRecord() {
  return (
    <svg
      viewBox="0 0 100 100"
      fill="none"
      style={{ opacity: 0.16 }}
      className="absolute inset-0 m-auto h-3/4 w-3/4"
    >
      <circle cx="50" cy="50" r="48" fill="#000" />
      <circle cx="50" cy="50" r="40" stroke="#fff" strokeWidth="0.6" />
      <circle cx="50" cy="50" r="33" stroke="#fff" strokeWidth="0.6" />
      <circle cx="50" cy="50" r="26" stroke="#fff" strokeWidth="0.6" />
      <circle cx="50" cy="50" r="19" stroke="#fff" strokeWidth="0.6" />
      <circle cx="50" cy="50" r="11" fill="#fff" />
      <circle cx="50" cy="50" r="2.2" fill="#000" />
    </svg>
  )
}

function fmt(sec: number): string {
  const m = Math.floor(sec / 60)
  const s = Math.floor(sec % 60)
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`
}

export default function PublishWorkModal({
  open,
  onClose,
  session,
  roomName,
  roomStyle,
  authors,
  anonymousCount,
  hasDrumTrack,
  roomId,
  sessionId,
  currentUserId,
  authorizedTrackIds,
  authorizedTrackIsDrums,
  allTrackAuthors,
  onPublished,
  forceMixError,
  forcePublishFail,
  forceLockLost,
  livePublisherUserId,
  injectedMix,
  deadlineMs,
  keepFieldsOnReopen,
}: PublishWorkModalProps) {
  const { openRestricted } = useRestrictedDialog()
  const [state, setState] = useState<State>("mixing")
  const [mixDone, setMixDone] = useState(false)
  const [mixError, setMixError] = useState(false)
  const [mixErrorMessage, setMixErrorMessage] = useState("")
  const [publishErrorMessage, setPublishErrorMessage] = useState("")
  const [mixProgress, setMixProgress] = useState("")
  const isRealMix = !!(roomId && sessionId && currentUserId && authorizedTrackIds?.length)

  /* 发表锁检测：标记是否已确认抢到锁 */
  const [acquired, setAcquired] = useState(false)

  /* 打开时重置 acquired，确认锁归自己后标记 */
  useEffect(() => {
    if (!open) { setAcquired(false); return }
    if (livePublisherUserId === currentUserId && !acquired) {
      setAcquired(true)
    }
  }, [open, livePublisherUserId, currentUserId, acquired])

  /* 5 分钟超时自动释放锁 */
  const lockTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  // 1228 修: 最新 deadline 的 ref 镜像——旧 timer 到点时若 deadline 已被重抢刷新(新窗),不切 lockLost
  const deadlineMsRef = useRef<number | null>(null)
  useEffect(() => { deadlineMsRef.current = deadlineMs ?? null }, [deadlineMs])

  const clearLockTimer = useCallback(() => {
    if (lockTimerRef.current) { clearTimeout(lockTimerRef.current); lockTimerRef.current = null }
  }, [])

  const startLockTimer = useCallback(() => {
    clearLockTimer()
    // 1026: 锁窗=claimed_at+15min 单一 deadline（发表混音器与发表卡共用）；缺省回退旧5分钟
    const ms = deadlineMs ? Math.max(1000, deadlineMs - Date.now()) : 5 * 60 * 1000
    lockTimerRef.current = setTimeout(() => {
      // 1228 修: 到点先核对再切态——若锁已重新回到我手上(静默重抢场景),只清 timer 不切 lockLost,
      // 防「重抢成功但开卡仍是超时态+无倒计时」的残留(欢哥实弹发现)
      if (deadlineMsRef.current && Date.now() < deadlineMsRef.current - 1000) return
      if (roomId && sessionId !== undefined && currentUserId) {
        // 释放锁
        fetch(`/api/rooms/${roomId}/sessions/${sessionId}/release-claim`, {
          method: "POST", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ userId: currentUserId }),
        }).catch(() => {})
      }
      setState("lockLost")
    }, ms)
  }, [roomId, sessionId, currentUserId, clearLockTimer, deadlineMs])

  /* 监听 acquired + state → 启动/取消 5分钟计时 */
  useEffect(() => {
    if (!open) { clearLockTimer(); return }
    if (!acquired) { clearLockTimer(); return }
    if (state === "success" || state === "publishing" || state === "lockLost") { clearLockTimer(); return }
    startLockTimer()
    return () => clearLockTimer()
  }, [open, acquired, state, startLockTimer, clearLockTimer])

  /* 监听 publisher_user_id 变化 → 锁被释放/抢走 */
  useEffect(() => {
    if (!open) return
    if (!acquired) return
    if (state === "success" || state === "publishing" || state === "lockLost") return
    if (livePublisherUserId !== currentUserId) {
      clearLockTimer()
      setState("lockLost")
    }
  }, [open, acquired, livePublisherUserId, currentUserId, state, clearLockTimer])

  /* 混音产出的 MP3 Blob & 时长 */
  const mp3BlobRef = useRef<Blob | null>(null)
  const mixDurationRef = useRef(0) // autoMix 返回的真实时长

  /* 封面 */
  const [gradient, setGradient] = useState<string>(() => randomGradient())
  const [coverType, setCoverType] = useState<'gradient' | 'image'>('gradient')
  const [coverImage, setCoverImage] = useState<string | null>(null)

  /* 裁剪 */
  const [cropOpen, setCropOpen] = useState(false)
  const [cropImageSrc, setCropImageSrc] = useState<string | null>(null)
  const [cropPan, setCropPan] = useState({ x: 50, y: 50 }) // 裁剪时图片位置（百分比）
  const [cropZoom, setCropZoom] = useState(1) // 裁剪时缩放倍数，最小 1（填满封面框）
  const [cropDrag, setCropDrag] = useState(false)
  const cropDragRef = useRef({ startX: 0, startY: 0, panX: 50, panY: 50, zoom: 1 })
  const cropOrientation = useRef<'portrait' | 'landscape'>('portrait')
  const cropDragActiveRef = useRef(false) // 裁剪拖拽中，禁止背板关闭
  const mouseDownOnCardRef = useRef(false) // 鼠标在卡片内按下，防拖出释放关闭弹窗
  const fileInputRef = useRef<HTMLInputElement>(null)
  const coverFileRef = useRef<File | null>(null) // 原始上传文件，用于提交

  /* 播放器 */
  const [playing, setPlaying] = useState(false)
  const [current, setCurrent] = useState(0)
  const [duration, setDuration] = useState(0)
  const [audioUrl, setAudioUrl] = useState<string | null>(null)
  const audioRef = useRef<HTMLAudioElement | null>(null)
  const [volume, setVolume] = useState(1)
  const [seeking, setSeeking] = useState(false)
  const [volDragging, setVolDragging] = useState(false)
  const seekBarRef = useRef<HTMLDivElement>(null)
  const volBarRef = useRef<HTMLDivElement>(null)

  /* 混音完成时创建 audio URL + 挂载播放器事件 */
  useEffect(() => {
    if (mixDone && mp3BlobRef.current) {
      const url = URL.createObjectURL(mp3BlobRef.current)
      setAudioUrl(url)
      setCurrent(0)
      setPlaying(false)
      // 直接从混音结果设置时长（备用，以防 onloadedmetadata 跑在 React 之前）
      if (mixDurationRef.current > 0) setDuration(mixDurationRef.current)
      if (audioRef.current) {
        // 在此直接挂载回调，不再依赖 setupAudio（setupAudio 挂载时 <audio> 还没渲染）
        audioRef.current.onloadedmetadata = () => {
          const d = audioRef.current?.duration || mixDurationRef.current
          if (d > 0) setDuration(d)
        }
        audioRef.current.ontimeupdate = () => {
          setCurrent(audioRef.current?.currentTime || 0)
        }
        audioRef.current.onended = () => {
          setPlaying(false)
        }
        audioRef.current.src = url
        audioRef.current.load()
      }
    }
    return () => {
      if (audioUrl) URL.revokeObjectURL(audioUrl)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mixDone])

  /* 真实的音频播放器管理 */
  const setupAudio = useCallback(() => {
    if (audioRef.current) {
      audioRef.current.onloadedmetadata = () => {
        setDuration(audioRef.current?.duration || 0)
      }
      audioRef.current.ontimeupdate = () => {
        setCurrent(audioRef.current?.currentTime || 0)
      }
      audioRef.current.onended = () => {
        setPlaying(false)
      }
    }
  }, [])
  useEffect(() => { setupAudio() }, [setupAudio])

  // 音量同步到 audio
  useEffect(() => {
    if (audioRef.current) audioRef.current.volume = volume
  }, [volume, mixDone, audioUrl])

  /* 表单 */
  const [name, setName] = useState("")
  const [style, setStyle] = useState("")
  const [copyright, setCopyright] = useState<"" | "原创" | "翻唱" | "Remix">("")
  const [coverName, setCoverName] = useState("")
  const [coverAuthor, setCoverAuthor] = useState("")
  const [remixSource, setRemixSource] = useState("")
  const [intro, setIntro] = useState("")
  // 1207 深夜·歌词工程: 选填≤2000字,入口行+弹窗编辑(长文内部滚动;编辑即生效)
  const [lyrics, setLyrics] = useState("")
  const [lyricsModalOpen, setLyricsModalOpen] = useState(false)
  const [agreed, setAgreed] = useState(false)
  // 1207 下载工程: 下载开关(必选项·默认关,发表时一次性决定) + 声明弹窗(原内嵌滚动框退役)
  const [allowDownload, setAllowDownload] = useState(false)
  const [declModalOpen, setDeclModalOpen] = useState(false)

  const nonAnonAuthors = authors.filter((a) => !a.anonymous)

  /* 真实的自动混音 */
  const startRealMix = useCallback(async () => {
    if (!roomId || sessionId === undefined || !currentUserId || !authorizedTrackIds) return
    setMixDone(false)
    setMixError(false)
    setMixErrorMessage("")
    setPublishErrorMessage("")
    setMixProgress("")
    mp3BlobRef.current = null

    try {
      setMixProgress("加载分轨…")

      // 1. 拉取所有授权分轨的 WAV
      const wavPromises = authorizedTrackIds.map(async (trackId) => {
        const url = `/api/rooms/${roomId}/sessions/${sessionId}/tracks/${trackId}/download`
        const res = await fetch(url)
        if (!res.ok) throw new Error(`分轨 ${trackId} 加载失败`)
        return res.arrayBuffer()
      })
      const wavBuffers = await Promise.all(wavPromises)

      // 2. 解码
      const audioCtx = new AudioContext()
      const decoded = await Promise.all(
        wavBuffers.map((buf) => audioCtx.decodeAudioData(buf)),
      )
      audioCtx.close()

      // 3. 构建 MixTrackInfo
      const isDrums = authorizedTrackIsDrums ?? authorizedTrackIds.map(() => false)
      const mixTracks: MixTrackInfo[] = decoded.map((buffer, i) => ({
        buffer,
        isDrum: isDrums[i],
      }))

      // 4. 自动混音
      setMixProgress("自动混音中…")
      const result = await autoMix(mixTracks, (msg) => setMixProgress(msg))

      // 5. 存 Blob
      mp3BlobRef.current = result.mp3Blob
      mixDurationRef.current = result.duration
      setMixDone(true)
      setMixProgress("")
    } catch (err) {
      console.error("[autoMix] 混音失败:", err)
      setMixError(true)
      setMixErrorMessage(err instanceof Error ? err.message : String(err))
      setMixProgress("")
    }
  }, [roomId, sessionId, currentUserId, authorizedTrackIds, authorizedTrackIsDrums])

  /* 初始化：打开时重置 + 启动混音（1026 注入模式：成品已在混音器渲染，直达表单） */
  const fieldsInitRef = useRef(false)
  /* 1228 修·自愈保险: 开卡瞬间若 state=lockLost 残留但「锁主确实是我 + 新锁窗仍活着」(静默重抢场景),
     归位正常态(倒计时随之回来)——timer 残留态在重抢后不允许再糊在卡上;
     ⚠️必带时间维度: 只看 livePublisherUserId 会误伤真超时(放锁广播延迟窗内锁主仍显我),红字被吞 */
  useEffect(() => {
    if (!open) return
    if (state === "lockLost" && livePublisherUserId === currentUserId
        && typeof deadlineMs === "number" && deadlineMs > Date.now() + 1000) {
      setState(forceLockLost ? "lockLost" : "mixing")
    }
  }, [open, state, livePublisherUserId, currentUserId, forceLockLost, deadlineMs])
  useEffect(() => {
    if (!open) return
    // ⚠️ 防父组件因 socket 更新重渲染导致成功/发表中/失败/锁失状态被重置
    // 1228 判例: failure(403红字)/lockLost 必须常驻——socket 推送重渲染曾把红字 2 秒顶回 mixing 态吞掉
    if (mixDone && (state === "success" || state === "publishing" || state === "failure" || state === "lockLost")) return
    // 1026 往返保留：已初始化过则字段不清零，只重注入新成品（回混音器调参后重新渲染过）
    if (keepFieldsOnReopen && fieldsInitRef.current) {
      if (injectedMix) {
        mp3BlobRef.current = injectedMix.mp3Blob
        mixDurationRef.current = injectedMix.durationSec
        setMixDone(true)
        setMixProgress("")
      }
      setState(forceLockLost ? "lockLost" : "mixing")
      return
    }
    fieldsInitRef.current = true
    setState(forceLockLost ? "lockLost" : "mixing")
    setMixDone(false)
    setMixError(false)
    setMixProgress("")
    setCoverType('gradient')
    setCoverImage(null)
    setCropOpen(false)
    setCropImageSrc(null)
    setCropPan({ x: 50, y: 50 })
    setCropZoom(1)
    coverFileRef.current = null
    setName(`jam-${roomName}`)
    setStyle(roomStyle)
    setCopyright("")
    setCoverName("")
    setCoverAuthor("")
    setRemixSource("")
    setIntro("")
    setLyrics("")
    setLyricsModalOpen(false)
    setAgreed(false)
    setDeclModalOpen(false)
    setPlaying(false)
    setCurrent(0)
    setDuration(0)
    setAudioUrl(null)
    mp3BlobRef.current = null
    if (audioRef.current) {
      audioRef.current.pause()
      audioRef.current.src = ""
    }

    if (forceLockLost) return

    if (injectedMix) {
      // 1026 注入模式：发表混音器已用用户参数渲染成品，直接就绪（卡片只管元数据）
      mp3BlobRef.current = injectedMix.mp3Blob
      mixDurationRef.current = injectedMix.durationSec
      setMixDone(true)
    } else if (isRealMix) {
      // 真实混音
      startRealMix()
    } else if (forceMixError) {
      // Demo：模拟混音失败
      const t = setTimeout(() => setMixError(true), 800)
      return () => clearTimeout(t)
    } else {
      // Demo：模拟混音完成
      const t = setTimeout(() => setMixDone(true), 2500)
      return () => clearTimeout(t)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, roomName, roomStyle, forceMixError, forceLockLost, isRealMix, startRealMix, injectedMix, keepFieldsOnReopen])

  /* demo：注入发表失败 */
  useEffect(() => {
    if (open && forcePublishFail) {
      const t = setTimeout(() => setState("failure"), 400)
      return () => clearTimeout(t)
    }
  }, [open, forcePublishFail])

  /* 播放/暂停 */
  const togglePlay = () => {
    const audio = audioRef.current
    if (!audio || !audioUrl) return
    if (playing) {
      audio.pause()
      setPlaying(false)
    } else {
      audio.play().then(() => setPlaying(true)).catch(() => {})
    }
  }

  const handleStop = () => {
    const audio = audioRef.current
    if (audio) {
      audio.pause()
      audio.currentTime = 0
    }
    setPlaying(false)
    setCurrent(0)
  }

  /* 混音失败重试 */
  const retryMix = () => {
    if (isRealMix) {
      startRealMix()
    } else {
      setMixError(false)
      setMixDone(false)
      setTimeout(() => setMixDone(true), 2000)
    }
  }

  /* 文件选择 — 加载后计算宽高确定初始缩放 */
  const handleFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return
    coverFileRef.current = file
    const reader = new FileReader()
    reader.onload = () => {
      const dataUrl = reader.result as string
      setCropImageSrc(dataUrl)
      setCropPan({ x: 50, y: 50 })
      // 判断横竖图（仅用于 backgroundSize 方向，zoom 统一从 1 开始）
      const img = new Image()
      img.onload = () => {
        cropOrientation.current = img.naturalWidth > img.naturalHeight ? 'landscape' : 'portrait'
        setCropZoom(1)
      }
      img.src = dataUrl
      setCropOpen(true)
    }
    reader.readAsDataURL(file)
    e.target.value = ''
  }

  /* 裁剪 — 拖拽（自然方向：向右拖 → 图片向右移） */
  const startCropDrag = (e: React.MouseEvent) => {
    e.preventDefault()
    cropDragActiveRef.current = true
    cropDragRef.current = { startX: e.clientX, startY: e.clientY, panX: cropPan.x, panY: cropPan.y, zoom: cropZoom }
    setCropDrag(true)
  }

  useEffect(() => {
    if (!cropDrag) return
    const handleMove = (me: MouseEvent) => {
      const dx = me.clientX - cropDragRef.current.startX
      const dy = me.clientY - cropDragRef.current.startY
      const size = 208 // w-52
      // 随缩放调整灵敏度：放大越多，每像素移动的比例越小
      const pctPerPx = 100 / (size * cropDragRef.current.zoom)
      setCropPan({
        x: Math.max(0, Math.min(100, cropDragRef.current.panX - dx * pctPerPx)),
        y: Math.max(0, Math.min(100, cropDragRef.current.panY - dy * pctPerPx)),
      })
    }
    const handleUp = () => { setCropDrag(false); cropDragActiveRef.current = false }
    window.addEventListener('mousemove', handleMove)
    window.addEventListener('mouseup', handleUp)
    return () => { window.removeEventListener('mousemove', handleMove); window.removeEventListener('mouseup', handleUp) }
  }, [cropDrag, cropZoom])

  /* 滚轮缩放 */
  const handleCropWheel = (e: React.WheelEvent) => {
    e.preventDefault()
    const delta = e.deltaY > 0 ? -0.15 : 0.15
    const next = Math.max(1, Math.min(5, cropZoom + delta))
    if (next !== cropZoom) {
      cropDragRef.current = { ...cropDragRef.current, zoom: next, panX: cropPan.x, panY: cropPan.y }
      setCropZoom(next)
    }
  }

  const confirmCrop = () => {
    setCoverType('image')
    setCoverImage(cropImageSrc)
    setCropPan(cropPan)
    setCropZoom(cropZoom) // 保持缩放比例
    setCropOpen(false)
  }

  const cancelCrop = () => {
    setCropOpen(false)
    setCropImageSrc(null)
    setCropZoom(1)
  }

  /* 发表（真实 POST 或 mock） */
  /* 1026 发表确认（欢哥定稿）：不可逆性明示——返回/确认 */
  const [confirmOpen, setConfirmOpen] = useState(false)

  const handlePublish = () => {
    setConfirmOpen(true)
  }

  const doPublish = async () => {
    if (isRealMix && mp3BlobRef.current && roomId && sessionId !== undefined) {
      // 真实发表
      setState("publishing")
      try {
        const fd = new FormData()
        fd.append("mp3", mp3BlobRef.current, "mix.mp3")
        fd.append("title", name.trim())
        fd.append("style", style)
        fd.append("copyright", copyright)
        if (copyright === "翻唱" && coverName) {
          fd.append("cover_song", coverName)
          fd.append("cover_author", coverAuthor)
        }
        if (copyright === "Remix" && remixSource) {
          fd.append("source", remixSource)
        }
        fd.append("description", intro)
        // 1207 深夜·歌词工程: 选填,非空才送(空=纯器乐无词)
        if (lyrics.trim()) fd.append("lyrics", lyrics)
        // 1026 注入模式：时长=区间裁剪后的成品真实时长
        fd.append("duration", injectedMix ? fmt(injectedMix.durationSec) : session.duration)

        /* 封面 */
        if (coverType === 'image' && coverFileRef.current) {
          fd.append("cover_image", coverFileRef.current, "cover." + (coverFileRef.current.name.split('.').pop() || 'jpg'))
        }
        fd.append("cover_gradient", gradient)

        /* 参与者（全量存档，含匿名） */
        if (allTrackAuthors && allTrackAuthors.length > 0) {
          fd.append("authors_json", JSON.stringify(allTrackAuthors))
        }

        fd.append("has_drum_track", hasDrumTrack ? "true" : "false")
        fd.append("allow_public_download", allowDownload ? "true" : "false") // 1207 下载工程: 一次性决定
        fd.append("agreed", "true") // 点到发表必然已勾选
        fd.append("publisher_user_id", String(currentUserId))
        // 1026 闸4：混音快照随发落档（服务端终审+works.mix_params 溯源）
        if (injectedMix) fd.append("mix_params", injectedMix.mixParamsJson)

        const res = await fetch(`/api/rooms/${roomId}/sessions/${sessionId}/publish`, {
          method: "POST",
          body: fd,
        })
        if (!res.ok) {
          const errBody = await res.text().catch(() => '')
          // 1023 七件套②: 限发 403 → 受限专用 Dialog（文案+申诉入口），不进通用失败态文案
          if (res.status === 403) {
            try {
              const d = JSON.parse(errBody)
              if (d.code === "RESTRICTED") {
                setState("failure")
                setPublishErrorMessage(d.msg || "发布受限")
                openRestricted(d.msg)
                return
              }
            } catch { /* 非 JSON 走通用 */ }
          }
          // 1228 欢哥定稿: 用户只看业务文案——JSON msg 原样示人,状态码/JSON壳只进 console(技术残渣不上脸)
          // 1228 补: failure 态 UI 自带「发表失败：」前缀,msg 只传正文防重复
          let userMsg = `HTTP ${res.status}`
          try { const d = JSON.parse(errBody); if (d && d.msg) userMsg = d.msg } catch { /* 非 JSON 走原样 */ }
          throw new Error(userMsg)
        }

        setState("success")
        onPublished?.()
      } catch (err) {
        console.error("[publish] 发表失败:", err)
        setPublishErrorMessage(err instanceof Error ? err.message : String(err))
        setState("failure")
      }
    } else {
      // Demo：模拟发表
      setState("publishing")
      setTimeout(() => setState("success"), 1500)
    }
  }

  const totalSecs = duration || 204 // 真实时长优先，fallback 给 demo
  const progress = totalSecs > 0 ? (current / totalSecs) * 100 : 0

  const seekFromClientX = useCallback((clientX: number) => {
    if (!mixDone || !audioRef.current || !seekBarRef.current) return
    const rect = seekBarRef.current.getBoundingClientRect()
    const ratio = Math.min(1, Math.max(0, (clientX - rect.left) / rect.width))
    const newTime = ratio * totalSecs
    audioRef.current.currentTime = newTime
    setCurrent(newTime)
  }, [mixDone, totalSecs])

  const volFromClientX = useCallback((clientX: number) => {
    if (!volBarRef.current) return
    const rect = volBarRef.current.getBoundingClientRect()
    const ratio = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width))
    setVolume(ratio)
  }, [])

  useEffect(() => {
    if (!seeking) return
    const onMove = (e: MouseEvent) => seekFromClientX(e.clientX)
    const onUp = () => setSeeking(false)
    window.addEventListener("mousemove", onMove)
    window.addEventListener("mouseup", onUp)
    return () => {
      window.removeEventListener("mousemove", onMove)
      window.removeEventListener("mouseup", onUp)
    }
  }, [seeking, seekFromClientX])

  useEffect(() => {
    if (!volDragging) return
    const onMove = (e: MouseEvent) => volFromClientX(e.clientX)
    const onUp = () => setVolDragging(false)
    window.addEventListener("mousemove", onMove)
    window.addEventListener("mouseup", onUp)
    return () => {
      window.removeEventListener("mousemove", onMove)
      window.removeEventListener("mouseup", onUp)
    }
  }, [volDragging, volFromClientX])

  const publishDisabled =
    !mixDone || !name.trim() || !style || !copyright || !agreed

  /* 成功态手动关闭 */
  const handleSuccessClose = () => {
    setState("mixing")
    setMixDone(false)
    mp3BlobRef.current = null
    onClose()
  }

  const handleBackdropClick = () => {
    if (cropDragActiveRef.current) return
    if (mouseDownOnCardRef.current) {
      mouseDownOnCardRef.current = false
      return
    }
    onClose()
  }

  /* 全局：鼠标在卡片外释放 → 延迟清标记 */
  useEffect(() => {
    const handleUp = () => setTimeout(() => { mouseDownOnCardRef.current = false }, 200)
    document.addEventListener('mouseup', handleUp)
    return () => document.removeEventListener('mouseup', handleUp)
  }, [])

  /* 1031 黑屏根治（React #310，黑匣子定位）：early return 必须在全部 hook 之后——
     原先卡在组件中段（togglePlay 前），open false→true 翻转时 hook 数量突变
     → React 抛错卸载整树 → 黑屏。组件保持常驻（关着也挂载）= keepFieldsOnReopen 字段保留语义不变。 */
  if (!open) return null

  return (
    <div
      /* 1031：z 70→320——发表确认弹窗必须压过混音器全屏(z-300)；2026 设计时藏在
         混音器背后从未被真人看见（黑匣子全链铁证：弹窗开了但用户看不见）。
         层级序：混音器300 < 发表确认320 < 品牌弹窗400 */
      className="fixed inset-0 z-[320] flex items-center justify-center overflow-y-auto p-4"
      style={{ background: "rgba(0,0,0,0.7)", backdropFilter: "blur(4px)" }}
      onClick={handleBackdropClick}
    >
      <style>{`
        @keyframes jamonyModalEnter {
          from { opacity: 0; transform: translateY(8px); }
          to { opacity: 1; transform: translateY(0); }
        }
        .jamony-modal-enter { animation: jamonyModalEnter 0.2s ease-out; }
        .jamony-input:focus { border-color: #9933FF !important; outline: none; }
      `}</style>

      <div
        className="jamony-modal-enter relative flex max-h-[88vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border"
        style={{
          backgroundColor: "#0D0D0D",
          borderColor: "#1A1A1A",
          fontFamily: "'Geist Sans', 'Noto Sans SC', sans-serif",
        }}
        onClick={(e) => { e.stopPropagation(); mouseDownOnCardRef.current = false }}
        onMouseDown={() => { mouseDownOnCardRef.current = true }}
      >
        {/* 头部(1207 欢哥令:压高防右栏出屏 py-4→3) */}
        <div
          className="flex items-center justify-between border-b px-5 py-3"
          style={{ borderColor: "#1A1A1A" }}
        >
          {/* 1228 欢哥令: 标题+倒计时同组(排法=混音器标题栏同款:flex items-center gap-3),不被 justify-between 推散 */}
          <div className="flex items-center gap-3">
            <h2 className="text-base font-semibold text-white">发表作品</h2>
            {/* 1228 欢哥定稿: 发表卡标题栏常驻整体发表倒计时(与混音器同数据源同文案)——
                发表窗是全程倒计时,不因弹卡而消失;超时后随 lockLost 态收尾 */}
            {state !== "success" && state !== "lockLost" && state !== "failure" && typeof deadlineMs === "number" && deadlineMs > Date.now() && (
              <span className="shrink-0 font-mono text-xs tabular-nums text-white">
                请在 <span style={{ color: "#FF33AA" }}>{Math.floor((deadlineMs - Date.now()) / 60000)}m:{String(Math.floor(((deadlineMs - Date.now()) % 60000) / 1000)).padStart(2, "0")}s</span> 内完成发表，超时将释放发表权。
              </span>
            )}
          </div>
          <button
            onClick={onClose}
            className="absolute right-4 top-4 rounded-lg p-1.5 text-white transition-all duration-200 hover:bg-white/10 active:scale-[0.97]"
            aria-label="关闭"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* 内容区 */}
        {state === "success" ? (
          <SuccessBody onClose={handleSuccessClose} />
        ) : (
          <div className="flex-1 overflow-y-auto px-5 py-3.5">
            {/* 混音提示（全宽） */}
            <MixNotice
              mixDone={mixDone}
              mixError={mixError}
              mixErrorMessage={mixErrorMessage}
              mixProgress={mixProgress}
              onRetry={retryMix}
              onAbort={onClose}
            />

            {/* 两栏布局(1207 压高: mt-4→3) */}
            <div className="mt-3 flex gap-5">
              {/* ===== 左栏：封面+播放器+信息 ===== */}
              <div className="w-80 shrink-0 flex flex-col gap-3">
                {cropOpen && cropImageSrc ? (
                  /* ── 裁剪模式：滚轮缩放 + 自由拖动 ── */
                  <div className="flex gap-3">
                    {/* 裁剪区域（background-image 原生支持任意方向拖动） */}
                    <div
                      className="aspect-square w-52 shrink-0 rounded-[10px]"
                      style={{
                        cursor: cropDrag ? 'grabbing' : 'grab',
                        backgroundImage: `url(${cropImageSrc})`,
                        backgroundSize: cropOrientation.current === 'landscape'
                          ? `auto ${cropZoom * 100}%`
                          : `${cropZoom * 100}% auto`,
                        backgroundPosition: `${cropPan.x}% ${cropPan.y}%`,
                        backgroundRepeat: 'no-repeat',
                      }}
                      onWheel={handleCropWheel}
                      onMouseDown={startCropDrag}
                      data-crop-area
                    />
                    <div className="flex flex-wrap content-start justify-center gap-x-5 gap-y-2">
                      {authors.map((a) => (
                        <span key={a.id} className="leading-none"><InstrumentIcon value={a.instrument} size={22} /></span>
                      ))}
                      {hasDrumTrack && <span className="leading-none"><InstrumentIcon value="LOGO" size={18} /></span>}
                    </div>
                  </div>
                ) : (
                  /* ── 封面 + 乐器 emoji ── */
                  <div className="flex gap-3">
                    {/* 封面图 */}
                    <div
                      className="relative flex aspect-square w-52 shrink-0 items-center justify-center overflow-hidden rounded-[10px]"
                      style={
                        coverType === 'image' && coverImage
                          ? { backgroundColor: '#161616' }
                          : { background: gradient }
                      }
                    >
                      {coverType === 'image' && coverImage ? (
                        <div
                          className="absolute inset-0 h-full w-full"
                          style={{
                            backgroundImage: `url(${coverImage})`,
                            backgroundSize: cropOrientation.current === 'landscape'
                              ? `auto ${cropZoom * 100}%`
                              : `${cropZoom * 100}% auto`,
                            backgroundPosition: `${cropPan.x}% ${cropPan.y}%`,
                            backgroundRepeat: 'no-repeat',
                          }}
                        />
                      ) : (
                        <>
                          <VinylRecord />
                        </>
                      )}
                      {/* 操作按钮叠加在封面底部 */}
                      <div className="absolute bottom-0 left-0 right-0 flex justify-center gap-1.5 bg-gradient-to-t from-black/70 to-transparent px-2 pb-2 pt-5">
                        <button
                          onClick={() => {
                            setCoverType('gradient')
                            setCoverImage(null)
                            setGradient(randomGradient())
                          }}
                          className="flex items-center gap-0.5 rounded-lg border px-2 py-0.5 text-[10px] text-white transition-all duration-200 hover:bg-white/10 active:scale-[0.97]"
                          style={{ borderColor: "rgba(255,255,255,0.25)" }}
                        >
                          <RefreshCw className="h-2.5 w-2.5" />
                          换一张
                        </button>
                        <button
                          onClick={() => fileInputRef.current?.click()}
                          className="flex items-center gap-0.5 rounded-lg border px-2 py-0.5 text-[10px] text-white transition-all duration-200 hover:bg-white/10 active:scale-[0.97]"
                          style={{ borderColor: "rgba(255,255,255,0.25)" }}
                        >
                          <Upload className="h-2.5 w-2.5" />
                          上传
                        </button>
                      </div>
                    </div>

                    {/* 乐器 emoji · 居中排列，多个时自然对齐 */}

                  <div className="flex flex-wrap justify-center content-start gap-x-5 gap-y-2 w-full">
                    {authors.map((a) => (
                      <span key={a.id} className="leading-none"><InstrumentIcon value={a.instrument} size={22} /></span>
                    ))}
                    {hasDrumTrack && <span className="leading-none"><InstrumentIcon value="LOGO" size={18} /></span>}
                  </div>
                </div>
                )}

                {/* 裁剪确认/取消 — 与封面图（w-52）居中对齐 */}
                {cropOpen && cropImageSrc && (
                  <div className="flex flex-col items-center gap-2 w-52">
                    <p className="text-xs" style={{ color: "#FFFFFF" }}>滚轮缩放 · 拖动调整位置</p>
                    <div className="flex gap-3">
                      <button
                        onClick={confirmCrop}
                        className="rounded-[10px] px-5 py-1.5 text-xs font-semibold text-white transition-all duration-200 hover:opacity-90 active:scale-[0.97]"
                        style={{ background: "linear-gradient(90deg,#9933FF,#FF33AA)" }}
                      >
                        确认
                      </button>
                      <button
                        onClick={cancelCrop}
                        className="rounded-lg border px-5 py-1.5 text-xs transition-all duration-200 hover:text-white active:scale-[0.97]"
                        style={{ borderColor: "#2A2A2A", color: "#8A8A8A" }}
                      >
                        取消
                      </button>
                    </div>
                  </div>
                )}

                {/* hidden file input */}
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  className="hidden"
                  onChange={handleFileSelect}
                />

                {/* 播放器（1026 注入模式隐藏：成品已在发表混音器里听过——卡片只管元数据，欢哥定案） */}
                {injectedMix ? (
                  <p className="text-xs" style={{ color: "#5A5A5A" }}>
                    成品时长 {fmt(injectedMix.durationSec)} · 试听请回发表混音器
                  </p>
                ) : !mixDone ? (
                  <div
                    className="flex items-center gap-1.5 text-xs"
                    style={{ color: "#5A5A5A" }}
                  >
                    <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                    混音完成后可试听作品
                  </div>
                ) : (
                  <>
                  <div
                    className="flex items-center gap-3"
                  >
                    <button
                      onClick={togglePlay}
                      className="rounded-lg p-1 text-white transition-all duration-200 hover:bg-white/10 active:scale-[0.97]"
                      aria-label={playing ? "暂停" : "播放"}
                    >
                      {playing ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}
                    </button>
                    <button
                      onClick={handleStop}
                      className="rounded-lg p-1 text-white transition-all duration-200 hover:bg-white/10 active:scale-[0.97]"
                      aria-label="停止"
                    >
                      <Square className="h-4 w-4" />
                    </button>
                    <div
                      ref={seekBarRef}
                      className="relative h-1.5 flex-1 cursor-pointer rounded-full"
                      style={{ backgroundColor: "rgba(255,255,255,0.15)" }}
                      onMouseDown={(e) => {
                        if (!mixDone) return
                        setSeeking(true)
                        seekFromClientX(e.clientX)
                      }}
                    >
                      <div
                        className="absolute inset-y-0 left-0 rounded-full"
                        style={{
                          width: `${progress}%`,
                          background: "linear-gradient(90deg,#00AAFF,#9933FF)",
                        }}
                      />
                    </div>
                    <span className="shrink-0 text-sm tabular-nums" style={{ color: "#8A8A8A" }}>
                      {fmt(current)} / {fmt(totalSecs)}
                    </span>
                    {/* 音量 */}
                    <div className="flex items-center gap-1.5">
                      <Volume2 className="h-3.5 w-3.5" style={{ color: "#8A8A8A" }} />
                      <div
                        ref={volBarRef}
                        className="relative h-1 w-12 cursor-pointer overflow-hidden rounded-full"
                        style={{ backgroundColor: "rgba(255,255,255,0.15)" }}
                        onMouseDown={(e) => {
                          setVolDragging(true)
                          volFromClientX(e.clientX)
                        }}
                      >
                        <div
                          className="absolute inset-y-0 left-0 rounded-full bg-white/70"
                          style={{ width: `${volume * 100}%` }}
                        />
                      </div>
                    </div>
                  </div>
                  <audio ref={audioRef} preload="auto" />
                  </>
                )}

                {/* 段落信息 */}
                <p className="text-xs" style={{ color: "#8A8A8A" }}>
                  段落 {session.index} · {session.duration} ·{" "}
                  {nonAnonAuthors.length + anonymousCount + (hasDrumTrack ? 1 : 0)} 轨
                </p>

                {/* 作者 chips */}
                <div className="flex flex-wrap gap-1.5">
                  {nonAnonAuthors.map((a) => (
                    // 1216 欢哥令: 头像+昵称裸排无边框无背景;昵称=正常白字(looper芯保持原样不动)
                    <span
                      key={a.id}
                      className="flex items-center gap-1.5 text-sm text-white"
                    >
                      <Avatar nickname={a.name} avatarUrl={a.avatarUrl} size={20} />
                      {a.name}
                    </span>
                  ))}
                  {hasDrumTrack && (
                    <span
                      className="rounded-md px-3 py-1 text-sm"
                      style={{ backgroundColor: "#1C1C1C", color: "#8A8A8A" }}
                    >
                      <InstrumentIcon value="LOGO" size={18} className="align-[-3px]" /> jamony-looper
                    </span>
                  )}
                  {anonymousCount > 0 && (
                    <span
                      className="rounded-md px-3 py-1 text-sm"
                      style={{ backgroundColor: "#1C1C1C", color: "#8A8A8A" }}
                    >
                      {anonymousCount} 位匿名乐手
                    </span>
                  )}
                </div>
              </div>

              {/* ===== 右栏：表单(1207 欢哥令:压缩板块间距防滚动出屏 space-y-4→3→2.5) ===== */}
              <div className="flex-1 space-y-2.5">
                {/* 作品名称 */}
                <div>
                  <label className="text-xs" style={{ color: "#9A9A9A" }}>
                    作品名称 <span style={{ color: "#FF3B5C" }}>*</span>
                  </label>
                  <div className="relative mt-1.5">
                    <input
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      maxLength={20}
                      className="jamony-input w-full rounded-lg border px-3 py-2 pr-14 text-sm text-white transition-all duration-200"
                      style={{ backgroundColor: "#141414", borderColor: "#2A2A2A" }}
                      placeholder="给作品起个名字"
                    />
                    <span
                      className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-xs"
                      style={{ color: "#5A5A5A" }}
                    >
                      {name.length}/20
                    </span>
                  </div>
                </div>

                {/* 作品简介(1207 欢哥重排: 名称→简介→风格→版权) */}
                <div>
                  <label className="text-xs" style={{ color: "#9A9A9A" }}>
                    作品简介
                  </label>
                  <div className="relative mt-1.5">
                    <textarea
                      value={intro}
                      onChange={(e) => setIntro(e.target.value)}
                      maxLength={100}
                      rows={2}
                      className="jamony-input w-full resize-none rounded-lg border px-3 py-2 text-xs text-white transition-all duration-200"
                      style={{ backgroundColor: "#141414", borderColor: "#2A2A2A" }}
                      placeholder="一句话介绍一下这首作品（建议填写）"
                    />
                    <span
                      className="pointer-events-none absolute bottom-2 right-3 text-xs"
                      style={{ color: "#5A5A5A" }}
                    >
                      {intro.length}/50
                    </span>
                  </div>
                </div>

                {/* 1207 深夜·歌词工程: 入口行(选填;长文弹窗编辑——欢哥定稿,右栏不膨胀) */}
                <div>
                  <label className="text-xs" style={{ color: "#9A9A9A" }}>
                    歌词<span style={{ color: "#6A6A6A" }}>（作品发布后不支持修改）</span>
                  </label>
                  <button
                    type="button"
                    onClick={() => setLyricsModalOpen(true)}
                    className="mt-1.5 flex w-full items-center justify-between rounded-lg border px-3 py-2 text-left text-xs transition-all duration-200 hover:border-[#3A3A3A] active:scale-[0.99]"
                    style={{ backgroundColor: "#141414", borderColor: "#2A2A2A", color: lyrics.trim() ? "#FFFFFF" : "#5A5A5A" }}
                  >
                    <span className="truncate">
                      {lyrics.trim() ? `已填写 ${lyrics.trim().length} 字 · 点击编辑` : "+ 点击填写歌词"}
                    </span>
                    <ChevronRight className="h-3.5 w-3.5 shrink-0" style={{ color: "#5A5A5A" }} />
                  </button>
                </div>

                {/* 风格 */}
                <div>
                  <label className="text-xs" style={{ color: "#9A9A9A" }}>
                    风格 <span style={{ color: "#FF3B5C" }}>*</span>
                  </label>
                  <div className="mt-1.5">
                    <FilterSelect
                      variant="compact"
                      label="风格"
                      value={style}
                      onChange={setStyle}
                      options={STYLES.map((s) => ({ value: s, label: s }))}
                    />
                  </div>
                </div>

                {/* 版权类型 */}
                <div>
                  <label className="text-xs" style={{ color: "#9A9A9A" }}>
                    版权类型 <span style={{ color: "#FF3B5C" }}>*</span>
                  </label>
                  <div className="mt-1.5 flex gap-2">
                    {(["原创", "翻唱", "Remix"] as const).map((c) => {
                      const active = copyright === c
                      return (
                        <button
                          key={c}
                          onClick={() => setCopyright(c)}
                          className="flex-1 rounded-lg py-1.5 text-xs transition-all duration-200 active:scale-[0.97]"
                          style={
                            active
                              ? {
                                  background: "linear-gradient(90deg,#9933FF,#FF33AA)",
                                  color: "#FFFFFF",
                                }
                              : { backgroundColor: "#161616", color: "#8A8A8A" }
                          }
                        >
                          {c}
                        </button>
                      )
                    })}
                  </div>
                </div>

                {/* 来源（条件） */}
                {copyright === "翻唱" && (
                  <div>
                    <p className="text-xs" style={{ color: "#5A5A5A" }}>
                      建议标注，便于溯源(可选)
                    </p>
                    <div className="mt-1.5 flex gap-2">
                      <input
                        value={coverName}
                        maxLength={30}
                        onChange={(e) => setCoverName(e.target.value)}
                        className="jamony-input w-full rounded-lg border px-3 py-2 text-xs text-white transition-all duration-200"
                        style={{ backgroundColor: "#141414", borderColor: "#2A2A2A" }}
                        placeholder="原曲名（建议填写）"
                      />
                      <input
                        value={coverAuthor}
                        maxLength={30}
                        onChange={(e) => setCoverAuthor(e.target.value)}
                        className="jamony-input w-full rounded-lg border px-3 py-2 text-xs text-white transition-all duration-200"
                        style={{ backgroundColor: "#141414", borderColor: "#2A2A2A" }}
                        placeholder="原作者（建议填写）"
                      />
                    </div>
                  </div>
                )}
                {copyright === "Remix" && (
                  <div>
                    <p className="text-xs" style={{ color: "#5A5A5A" }}>
                      建议标注，便于溯源(可选)
                    </p>
                    <input
                      value={remixSource}
                      maxLength={50}
                      onChange={(e) => setRemixSource(e.target.value)}
                      className="jamony-input mt-1.5 w-full rounded-lg border px-3 py-2 text-xs text-white transition-all duration-200"
                      style={{ backgroundColor: "#141414", borderColor: "#2A2A2A" }}
                      placeholder="素材来源（建议填写）"
                    />
                  </div>
                )}

                {/* 1207 下载工程: 下载开关(必选项·默认关;发表时一次性决定,发表后不支持更改;
                    欢哥晚五: 勾选项退役,设置页托盘开关同款制式;晚六: 删「是否」+行内「是/否」状态字) */}
                <div>
                  <div className="flex items-center justify-between">
                    <div className="pr-3 text-xs text-white">允许其他 jamony 用户下载该作品</div>
                    <div className="flex items-center gap-1.5">
                      <span className="text-xs" style={{ color: allowDownload ? "#9933FF" : "#FFFFFF" }}>{allowDownload ? "是" : "否"}</span>
                      <button
                        type="button"
                        onClick={() => setAllowDownload((v) => !v)}
                        className="relative h-6 w-11 shrink-0 rounded-full transition-colors"
                        style={{ background: allowDownload ? "#9933FF" : "#2A2A2A" }}
                        aria-pressed={allowDownload}
                      >
                        <span
                          className="absolute left-0.5 top-0.5 h-5 w-5 rounded-full bg-white transition-transform"
                          style={{ transform: allowDownload ? "translateX(20px)" : "translateX(0)" }}
                        />
                      </button>
                    </div>
                  </div>
                  <p className="mt-1 text-xs leading-relaxed" style={{ color: "#8A8A8A" }}>
                    下载权限设定后不支持更改。
                  </p>
                </div>

                {/* 不可删除提醒(1207 欢哥令:上下余量收缩 py-2.5→1.5 防右栏出屏) */}
                <div
                  className="flex items-start gap-2 rounded-lg border px-3 py-1.5 text-xs leading-relaxed"
                  style={{ backgroundColor: "#161616", borderColor: "#2A2A2A", color: "#8A8A8A" }}
                >
                  <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" style={{ color: "#FF3B5C" }} />
                  <span>
                    作品发表后不可删除，作者可至「个人信息页 → 我参与的作品」取消署名（变更匿名，不可恢复）
                  </span>
                </div>

                {/* 责任承诺 */}
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <label className="flex items-center gap-2 text-xs text-white">
                      <input
                        type="checkbox"
                        checked={agreed}
                        onChange={(e) => setAgreed(e.target.checked)}
                        className="h-4 w-4 accent-[#9933FF]"
                      />
                      全部作者已阅读并同意声明
                    </label>
                    <button
                      onClick={() => setDeclModalOpen(true)}
                      className="flex items-center gap-0.5 text-xs transition-all duration-200 active:scale-[0.97]"
                      style={{ color: "#9933FF" }}
                    >
                      查看完整声明
                      <ChevronRight className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* 底栏 */}
        <Footer
          state={state}
          publishDisabled={publishDisabled}
          mixDone={mixDone}
          onClose={onClose}
          onPublish={handlePublish}
          onRetry={doPublish}
          onBack={() => { setPublishErrorMessage(""); setState("form") }}
          publishErrorMessage={publishErrorMessage}
        />

        {/* 1026 发表确认弹层（不可逆明示：发表后混音不可调整） */}
        {confirmOpen && (
          <div
            className="absolute inset-0 z-40 flex items-center justify-center p-4"
            style={{ background: "rgba(0,0,0,0.78)", backdropFilter: "blur(4px)" }}
          >
            <div
              className="jamony-modal-enter w-full max-w-xs rounded-2xl border px-5 py-5 text-center"
              style={{ backgroundColor: "#0D0D0D", borderColor: "#1A1A1A" }}
            >
              <p className="text-xs leading-relaxed text-white" style={{ lineHeight: 1.7 }}>
                确认发表作品吗，发表后混音不可调整。
              </p>
              <div className="mt-4 flex items-center justify-center gap-2.5">
                <button
                  onClick={() => setConfirmOpen(false)}
                  className="rounded-lg border px-4 py-1.5 text-xs transition-all duration-200 hover:text-white active:scale-[0.97]"
                  style={{ borderColor: "#2A2A2A", color: "#8A8A8A" }}
                >
                  返回
                </button>
                <button
                  onClick={() => { setConfirmOpen(false); doPublish() }}
                  className="rounded-[8px] px-5 py-1.5 text-xs font-semibold text-white transition-all duration-200 hover:opacity-90 active:scale-[0.97]"
                  style={{ background: "linear-gradient(90deg,#9933FF,#FF33AA)" }}
                >
                  确认
                </button>
              </div>
            </div>
          </div>
        )}

        {/* 1207 深夜·歌词工程: 歌词编辑弹窗(长文内部滚动;编辑即生效——打的字实时进 state,完成只是关窗,无取消丢弃歧义) */}
        {lyricsModalOpen && (
          <div
            className="absolute inset-0 z-40 flex items-center justify-center p-4"
            style={{ background: "rgba(0,0,0,0.78)", backdropFilter: "blur(4px)" }}
          >
            <div
              className="jamony-modal-enter flex w-full max-w-lg flex-col rounded-2xl border"
              style={{ backgroundColor: "#0D0D0D", borderColor: "#1A1A1A" }}
            >
              <p className="px-5 pt-5 text-sm font-semibold text-white">填写歌词</p>
              <div className="mx-5 my-3">
                <textarea
                  value={lyrics}
                  onChange={(e) => setLyrics(e.target.value.slice(0, 2000))}
                  maxLength={2000}
                  rows={10}
                  className="jamony-input max-h-[52vh] w-full resize-none overflow-y-auto rounded-lg border px-3 py-2 text-xs leading-relaxed text-white"
                  style={{ backgroundColor: "#141414", borderColor: "#2A2A2A" }}
                  placeholder="粘贴或输入歌词…"
                />
                <div className="mt-1.5 flex items-center justify-between text-xs">
                  <span style={{ color: "#8A8A8A" }}>歌词建议逐句折行填写。</span>
                  <span style={{ color: lyrics.length >= 2000 ? "#FF3B5C" : "#5A5A5A" }}>
                    {lyrics.length}/2000
                  </span>
                </div>
              </div>
              <div className="flex justify-end border-t px-5 py-3.5" style={{ borderColor: "#1A1A1A" }}>
                <button
                  onClick={() => setLyricsModalOpen(false)}
                  className="rounded-[8px] px-5 py-1.5 text-xs font-semibold text-white transition-all duration-200 hover:opacity-90 active:scale-[0.97]"
                  style={{ background: "linear-gradient(90deg,#9933FF,#FF33AA)" }}
                >
                  完成
                </button>
              </div>
            </div>
          </div>
        )}

        {/* 1207 欢哥定稿: 完整声明=弹窗(原内嵌滚动框退役;confirmOpen 同款卡内弹层制式) */}
        {declModalOpen && (
          <div
            className="absolute inset-0 z-40 flex items-center justify-center p-4"
            style={{ background: "rgba(0,0,0,0.78)", backdropFilter: "blur(4px)" }}
          >
            <div
              className="jamony-modal-enter flex w-full max-w-md flex-col rounded-2xl border"
              style={{ backgroundColor: "#0D0D0D", borderColor: "#1A1A1A" }}
            >
              <p className="px-5 pt-5 text-sm font-semibold text-white">jamony 作品发布声明</p>
              <div
                className="mx-5 my-3 max-h-[52vh] overflow-y-auto whitespace-pre-line text-xs leading-relaxed"
                style={{ color: "#B0B0B0" }}
              >
                {DECLARATION}
              </div>
              <div className="flex justify-end border-t px-5 py-3.5" style={{ borderColor: "#1A1A1A" }}>
                <button
                  onClick={() => setDeclModalOpen(false)}
                  className="rounded-[8px] px-5 py-1.5 text-xs font-semibold text-white transition-all duration-200 hover:opacity-90 active:scale-[0.97]"
                  style={{ background: "linear-gradient(90deg,#9933FF,#FF33AA)" }}
                >
                  知道了
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}

/* ============ 子组件 ============ */

function MixNotice({
  mixDone,
  mixError,
  mixErrorMessage,
  mixProgress,
  onRetry,
  onAbort,
}: {
  mixDone: boolean
  mixError: boolean
  mixErrorMessage: string
  mixProgress: string
  onRetry: () => void
  onAbort: () => void
}) {
  if (mixDone) return null

  if (mixError) {
    return (
      <div className="flex flex-wrap items-center gap-2 text-xs" style={{ color: "#FF3B5C" }}>
        <AlertTriangle className="h-4 w-4" />
        <span>混音失败：{mixErrorMessage || "请重试"}</span>
        <button
          onClick={onRetry}
          className="rounded-lg border px-2.5 py-1 text-white transition-all duration-200 hover:bg-white/5 active:scale-[0.97]"
          style={{ borderColor: "#2A2A2A" }}
        >
          重试
        </button>
        <button
          onClick={onAbort}
          className="rounded-lg border px-2.5 py-1 transition-all duration-200 hover:bg-white/5 active:scale-[0.97]"
          style={{ borderColor: "#2A2A2A", color: "#8A8A8A" }}
        >
          放弃
        </button>
      </div>
    )
  }

  return (
    <div className="flex items-center gap-2 text-xs" style={{ color: mixProgress ? "#9933FF" : "#8A8A8A" }}>
      <Loader2 className="h-3.5 w-3.5 animate-spin" />
      {mixProgress || "正在自动混音…"}
    </div>
  )
}

function SuccessBody({ onClose }: { onClose: () => void }) {
  return (
    <div className="flex flex-1 flex-col items-center justify-center gap-6 px-6 py-12 text-center">
      <div
        className="flex h-16 w-16 items-center justify-center rounded-full"
        style={{ backgroundColor: "#BBEE00" }}
      >
        <Check className="h-8 w-8" style={{ color: "#000" }} strokeWidth={3} />
      </div>
      <h3 className="text-lg font-semibold text-white">作品已发表</h3>
      <button
        onClick={onClose}
        className="rounded-[10px] px-6 py-2 text-sm font-semibold text-white transition-all duration-200 hover:opacity-90 active:scale-[0.97]"
        style={{ background: "linear-gradient(90deg,#9933FF,#FF33AA)" }}
      >
        OK
      </button>
    </div>
  )
}

function Footer({
  state,
  publishDisabled,
  mixDone,
  onClose,
  onPublish,
  onRetry,
  onBack,
  publishErrorMessage,
}: {
  state: State
  publishDisabled: boolean
  mixDone: boolean
  onClose: () => void
  onPublish: () => void
  onRetry: () => void
  onBack: () => void
  publishErrorMessage?: string
}) {
  if (state === "success") return null

  const border = { borderColor: "#1A1A1A" }

  if (state === "publishing") {
    return (
      <div className="flex items-center justify-center gap-2 border-t px-5 py-4" style={border}>
        <Loader2 className="h-4 w-4 animate-spin" style={{ color: "#9933FF" }} />
        <span className="text-sm" style={{ color: "#8A8A8A" }}>
          正在编码上传…请勿关闭页面
        </span>
      </div>
    )
  }

  if (state === "failure") {
    return (
      <div className="flex flex-col items-center gap-3 border-t px-5 py-4" style={border}>
        <div className="flex items-center gap-2 text-sm" style={{ color: "#FF3B5C" }}>
          <AlertTriangle className="h-4 w-4" />
          发表失败：{publishErrorMessage || "网络编码上传中断"}
        </div>
        {/* 1228 欢哥定稿: 发表失败只剩「返回混音器」一条出路——锁可能已易主,重试只会再吃403,返回修改无意义 */}
        <div className="flex gap-3">
          <button
            onClick={onClose}
            className="rounded-lg border px-5 py-1.5 text-sm transition-all duration-200 hover:text-white active:scale-[0.97]"
            style={{ borderColor: "#2A2A2A", color: "#8A8A8A" }}
          >
            返回混音器
          </button>
        </div>
      </div>
    )
  }

  if (state === "lockLost") {
    return (
      <div className="flex flex-col items-center gap-3 border-t px-5 py-4" style={border}>
        <div className="flex items-center gap-2 text-sm" style={{ color: "#FF3B5C" }}>
          <AlertTriangle className="h-4 w-4" />
          超时，发表资格已释放，他人可接手
        </div>
        <button
          onClick={onClose}
          className="rounded-lg border px-5 py-1.5 text-sm transition-all duration-200 hover:text-white active:scale-[0.97]"
          style={{ borderColor: "#2A2A2A", color: "#8A8A8A" }}
        >
          关闭
        </button>
      </div>
    )
  }

  /* form */
  return (
    <div className="flex items-center justify-between gap-3 border-t px-5 py-2.5" style={border}>
      <button
        onClick={onClose}
        className="rounded-lg border px-5 py-1.5 text-sm transition-all duration-200 hover:text-white active:scale-[0.97]"
        style={{ borderColor: "#2A2A2A", color: "#8A8A8A" }}
      >
        取消
      </button>
      <div className="flex items-center gap-2">
        {!mixDone && (
          <span className="text-xs" style={{ color: "#8A8A8A" }}>
            等待混音完成…
          </span>
        )}
        <button
          onClick={onPublish}
          disabled={publishDisabled}
          className="rounded-[10px] px-5 py-1.5 text-sm font-semibold text-white transition-all duration-200 hover:opacity-90 active:scale-[0.97] disabled:cursor-no-drop disabled:opacity-50"
          style={{ background: "linear-gradient(90deg,#9933FF,#FF33AA)" }}
        >
          一键发表
        </button>
      </div>
    </div>
  )
}

/* ============ Demo 包裹 ============ */
export function PublishWorkModalDemo() {
  const [open, setOpen] = useState(false)
  const [mode, setMode] = useState<"normal" | "mixFail" | "publishFail" | "lockLost">("normal")

  const mockProps = {
    session: { index: 3, duration: "04:12" },
    roomName: "放克忍者的客厅",
    roomStyle: "放克",
    authors: [
      { id: "1", name: "放克忍者", anonymous: false, instrument: "🎸" },
      { id: "2", name: "小明", anonymous: false, instrument: "🎹" },
      { id: "3", name: "小红", anonymous: true, instrument: "🎤" },
    ],
    anonymousCount: 1,
    hasDrumTrack: true,
  }

  const openWith = (m: typeof mode) => {
    setMode(m)
    setOpen(true)
  }

  return (
    <div
      className="flex min-h-screen flex-col items-center justify-center gap-4 p-6"
      style={{ backgroundColor: "#000", fontFamily: "'Geist Sans', 'Noto Sans SC', sans-serif" }}
    >
      <button
        onClick={() => openWith("normal")}
        className="rounded-[10px] px-6 py-3 text-sm font-semibold text-white transition-all duration-200 hover:opacity-90 active:scale-[0.97]"
        style={{ background: "linear-gradient(90deg,#9933FF,#FF33AA)" }}
      >
        打开发表卡片
      </button>
      <div className="flex flex-wrap justify-center gap-2">
        <button
          onClick={() => openWith("mixFail")}
          className="rounded-lg border px-3 py-1.5 text-xs transition-all duration-200 hover:text-white active:scale-[0.97]"
          style={{ borderColor: "#2A2A2A", color: "#8A8A8A" }}
        >
          模拟混音失败
        </button>
        <button
          onClick={() => openWith("publishFail")}
          className="rounded-lg border px-3 py-1.5 text-xs transition-all duration-200 hover:text-white active:scale-[0.97]"
          style={{ borderColor: "#2A2A2A", color: "#8A8A8A" }}
        >
          模拟发表失败
        </button>
        <button
          onClick={() => openWith("lockLost")}
          className="rounded-lg border px-3 py-1.5 text-xs transition-all duration-200 hover:text-white active:scale-[0.97]"
          style={{ borderColor: "#2A2A2A", color: "#8A8A8A" }}
        >
          模拟超时锁丢失
        </button>
      </div>

      <PublishWorkModal
        open={open}
        onClose={() => setOpen(false)}
        {...mockProps}
        forceMixError={mode === "mixFail"}
        forcePublishFail={mode === "publishFail"}
        forceLockLost={mode === "lockLost"}
      />
    </div>
  )
}
