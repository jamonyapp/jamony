"use client"

import { useCallback, useEffect, useRef, useState } from "react"
import { useRouter } from "next/navigation"
import {
  Pause,
  Play,
  SkipBack,
  SkipForward,
  Volume2,
  Repeat,
  Repeat1,
  Shuffle,
  ArrowRight,
  ListMusic,
  X,
} from "lucide-react"
import { usePlayer, REPEAT_MODE_LABEL, type RepeatMode } from "@/components/jamony/player-context"
import { usePathname } from "next/navigation"
import { useRoomSession } from "@/lib/room-session"
import { Headphones } from "lucide-react"

// 10-23 欢哥定稿：遮罩点外关闭须「按下+松开都在遮罩」——click 派发到公共祖先，单判 target 会被拖出松开误关
const downOnOverlay = { current: false }

function RepeatIcon({ mode }: { mode: RepeatMode }) {
  if (mode === "repeat-one") return <Repeat1 className="h-4 w-4" />
  if (mode === "repeat-all") return <Repeat className="h-4 w-4" />
  if (mode === "shuffle") return <Shuffle className="h-4 w-4" />
  return <ArrowRight className="h-4 w-4" />
}

export function PlayerBar() {
  const router = useRouter()
  const {
    current,
    isPlaying,
    repeatMode,
    playlist,
    currentTime,
    duration,
    volume,
    setVolume,
    togglePlay,
    playNext,
    playPrev,
    seekTo,
    cycleRepeatMode,
    playTrack,
    removeFromPlaylist,
  } = usePlayer()

  const [listOpen, setListOpen] = useState(false)
  const hasTrack = Boolean(current)

  // 10-07 竞权守卫已下沉 PlayerContext（全站播放入口统一拦截）；本组件仅保留"继续收听房间"胶囊
  const roomSession = useRoomSession()

  function formatTime(sec: number): string {
    const m = Math.floor(sec / 60)
    const s = Math.floor(sec % 60)
    return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`
  }
  const modeActive = repeatMode !== "sequential"

  /* 进度条：点击 + 拖拽 */
  const [seeking, setSeeking] = useState(false)
  const seekBarRef = useRef<HTMLDivElement>(null)
  const seekFromClientX = useCallback((clientX: number) => {
    const el = seekBarRef.current
    if (!el || duration <= 0) return
    const rect = el.getBoundingClientRect()
    const ratio = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width))
    seekTo(ratio * duration)
  }, [duration, seekTo])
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

  /* 音量：点击 + 拖拽 */
  const [volDragging, setVolDragging] = useState(false)
  const volBarRef = useRef<HTMLDivElement>(null)
  const volFromClientX = useCallback((clientX: number) => {
    const el = volBarRef.current
    if (!el) return
    const rect = el.getBoundingClientRect()
    const ratio = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width))
    setVolume(ratio)
  }, [setVolume])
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

  const pathname = usePathname()
  if (pathname?.startsWith("/room")) return null
  if (!hasTrack) return null

  return (
    <>
      {/* 竞权让路后的恢复入口：收听被 playbar 暂停 → 胶囊一键续听 */}
      {roomSession.pausedPort != null && (
        <button
          onClick={roomSession.resumeListening}
          className="fixed bottom-[76px] left-4 z-50 flex items-center gap-1.5 rounded-md border px-3 py-1.5 text-xs font-medium transition-colors hover:bg-white/5"
          style={{ borderColor: "#2A2A2A", color: "#BBEE00", background: "#0D0D0D" }}
        >
          <Headphones className="h-3.5 w-3.5" />
          继续收听房间
        </button>
      )}

      {/* 播放列表弹窗 */}
      {listOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center sm:items-center"
          onMouseDown={(e) => { downOnOverlay.current = e.target === e.currentTarget }} onClick={(e) => { if (e.target === e.currentTarget && downOnOverlay.current) setListOpen(false) }}
        >
          <div className="absolute inset-0 bg-black/70" aria-hidden />
          <div
            className="relative z-10 mb-16 flex max-h-[70vh] w-full max-w-[480px] flex-col overflow-hidden rounded-t-2xl border border-[#1A1A1A] bg-black sm:mb-0 sm:rounded-2xl"
            onClick={(e) => e.stopPropagation()}
            role="dialog"
            aria-label="播放列表"
          >
            <div className="flex items-center justify-between border-b border-[#1A1A1A] px-4 py-3">
              <div className="flex items-center gap-2">
                <ListMusic className="h-4 w-4 text-white" />
                <h2 className="text-sm font-bold text-white">播放列表</h2>
                <span className="text-xs text-[#9A9A9A]">{playlist.length} 首</span>
              </div>
              <button
                type="button"
                aria-label="关闭"
                onClick={() => setListOpen(false)}
                className="flex h-7 w-7 items-center justify-center rounded-full text-[#9A9A9A] transition-colors hover:bg-white/10 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-2">
              {playlist.length === 0 ? (
                <p className="px-3 py-10 text-center text-sm text-[#666]">
                  播放列表为空，点击作品「···」菜单加入播放列表
                </p>
              ) : (
                playlist.map((t) => {
                  const active = current?.id === t.id
                  return (
                    <div
                      key={t.id}
                      className={`group flex cursor-pointer items-center gap-3 rounded-lg px-3 py-2 transition-colors hover:bg-white/5 ${
                        active ? "bg-white/5" : ""
                      }`}
                      onClick={() => (active ? togglePlay() : playTrack(t))}
                    >
                      <div
                        className="h-10 w-10 shrink-0 cursor-pointer overflow-hidden rounded-md transition-opacity hover:opacity-80"
                        style={t.coverImage ? undefined : { background: t.gradient }}
                        aria-hidden
                        onClick={(e) => { e.stopPropagation(); router.push(`/library/${t.id}`) }}
                      >
                        {t.coverImage ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img src={t.coverImage} alt="" className="h-full w-full object-cover" />
                        ) : null}
                      </div>
                      <div className="min-w-0 flex-1">
                        <p
                          className="truncate text-sm font-medium"
                          style={{ color: active ? "#00AAFF" : "#FFFFFF" }}
                        >
                          {t.title}
                        </p>
                        <p
                          className="cursor-pointer truncate text-xs text-[#9A9A9A] transition-colors hover:text-white"
                          onClick={(e) => { e.stopPropagation(); router.push(`/library/${t.id}`) }}
                        >
                          {t.author}
                        </p>
                      </div>
                      {active && (
                        <button
                          type="button"
                          aria-label={isPlaying ? "暂停" : "播放"}
                          onClick={(e) => { e.stopPropagation(); togglePlay() }}
                          className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-white transition-all hover:bg-white/10"
                        >
                          {isPlaying ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}
                        </button>
                      )}
                      <span className="shrink-0 text-xs tabular-nums text-[#9A9A9A]">
                        {t.duration}
                      </span>
                      <button
                        type="button"
                        aria-label="移除"
                        onClick={(e) => {
                          e.stopPropagation()
                          removeFromPlaylist(t.id)
                        }}
                        className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-[#666] opacity-0 transition-all hover:bg-white/10 hover:text-white group-hover:opacity-100"
                      >
                        <X className="h-4 w-4" />
                      </button>
                    </div>
                  )
                })
              )}
            </div>
          </div>
        </div>
      )}

      <div
        className="fixed inset-x-0 bottom-0 z-40 h-16 border-t border-[#1A1A1A]"
        style={{ background: "#0D0D0D" }}
      >
        <div className="mx-auto flex h-full max-w-[1280px] items-center gap-4 px-4 md:px-6">
          {/* 左侧：色块 + 信息 */}
          <div className="flex min-w-0 items-center gap-3">
            {/* 1109 欢哥定稿: 播放条=纯预览层不挂用户卡;点封面或作者行直跳作品详情(识人路径=详情页作者区) */}
            <div
              className={`flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-md transition-opacity${current ? " cursor-pointer hover:opacity-80" : ""}`}
              style={{
                background: current
                  ? current.coverImage
                    ? "#161616"
                    : current.gradient
                  : "#1A1A1A",
              }}
              aria-hidden
              onClick={current ? () => router.push(`/library/${current.id}`) : undefined}
            >
              {current?.coverImage ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={current.coverImage} alt="" className="h-full w-full object-cover" />
              ) : !current ? (
                <ListMusic className="h-5 w-5 text-[#555]" />
              ) : null}
            </div>
            <div className="min-w-0">
              <p className="truncate text-sm font-bold text-white">
                {current ? current.title : "未在播放"}
              </p>
              <p
                className={`truncate text-xs transition-colors${current ? " cursor-pointer text-[#9A9A9A] hover:text-white" : " text-[#9A9A9A]"}`}
                onClick={current ? () => router.push(`/library/${current.id}`) : undefined}
              >
                {current ? current.author : "选择一个作品开始播放"}
              </p>
            </div>
          </div>

          {/* 中左：控制按钮 */}
          <div className="flex items-center gap-1">
            <button
              type="button"
              aria-label="上一首"
              onClick={playPrev}
              disabled={!hasTrack || playlist.length === 0}
              className="flex h-8 w-8 items-center justify-center rounded-full text-white/70 transition-colors hover:text-white disabled:opacity-30"
            >
              <SkipBack className="h-4 w-4 fill-current" />
            </button>
            <button
              type="button"
              aria-label={isPlaying ? "暂停" : "播放"}
              onClick={togglePlay}
              disabled={!hasTrack}
              className="flex h-9 w-9 items-center justify-center rounded-full bg-white text-black transition-transform hover:scale-105 disabled:opacity-40 disabled:hover:scale-100"
            >
              {isPlaying ? (
                <Pause className="h-4 w-4 fill-black" />
              ) : (
                <Play className="ml-0.5 h-4 w-4 fill-black" />
              )}
            </button>
            <button
              type="button"
              aria-label="下一首"
              onClick={playNext}
              disabled={!hasTrack || playlist.length === 0}
              className="flex h-8 w-8 items-center justify-center rounded-full text-white/70 transition-colors hover:text-white disabled:opacity-30"
            >
              <SkipForward className="h-4 w-4 fill-current" />
            </button>
          </div>

          {/* 中间：进度条 */}
          <div className="flex flex-1 items-center gap-3">
            <div
              ref={seekBarRef}
              className="relative h-1 flex-1 cursor-pointer overflow-hidden rounded-full bg-white/15"
              onMouseDown={(e) => {
                if (!hasTrack || duration <= 0) return
                setSeeking(true)
                seekFromClientX(e.clientX)
              }}
            >
              {hasTrack && duration > 0 && (
                <div
                  className="absolute inset-y-0 left-0 rounded-full"
                  style={{
                    width: `${(currentTime / duration) * 100}%`,
                    background: "linear-gradient(90deg, #00AAFF, #9933FF)",
                  }}
                />
              )}
            </div>
            <span className="hidden shrink-0 text-xs tabular-nums text-[#9A9A9A] sm:block">
              {hasTrack ? formatTime(currentTime) : "00:00"} / {hasTrack ? formatTime(duration) : "00:00"}
            </span>
          </div>

          {/* 右侧：播放模式 + 播放列表 + 音量 */}
          <div className="flex items-center gap-1">
            <button
              type="button"
              aria-label={`播放模式：${REPEAT_MODE_LABEL[repeatMode]}`}
              onClick={cycleRepeatMode}
              className="jamony-tip-host flex h-8 w-8 items-center justify-center rounded-full transition-colors hover:bg-white/10"
              style={{ color: modeActive ? "#00AAFF" : "#9A9A9A" }}
            >
              <span className="jamony-tip left-0 top-full mt-1.5">{REPEAT_MODE_LABEL[repeatMode]}</span>
              <RepeatIcon mode={repeatMode} />
            </button>
            <button
              type="button"
              aria-label="播放列表"
              onClick={() => setListOpen((o) => !o)}
              className="relative flex h-8 w-8 items-center justify-center rounded-full transition-colors hover:bg-white/10"
              style={{ color: listOpen ? "#00AAFF" : "#9A9A9A" }}
            >
              <ListMusic className="h-4 w-4" />
              {playlist.length > 0 && (
                <span
                  className="absolute -right-0.5 -top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full px-1 text-[10px] font-bold text-black"
                  style={{ background: "#00AAFF" }}
                >
                  {playlist.length}
                </span>
              )}
            </button>
            <div className="ml-1 hidden items-center gap-2 md:flex">
              <Volume2 className="h-4 w-4 text-[#9A9A9A]" />
              <div
                ref={volBarRef}
                className="relative h-1 w-20 cursor-pointer overflow-hidden rounded-full bg-white/15"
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
        </div>
      </div>
    </>
  )
}
