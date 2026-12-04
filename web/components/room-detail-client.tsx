"use client"

import { useEffect, useState } from "react"
import { useParams, useRouter } from "next/navigation"
import { Headphones, Crown, Lock, Loader2, Check, UserCheck, X, ShieldAlert, ChevronDown, ChevronUp, SearchX } from "lucide-react"
import { useAuth } from "@/lib/auth-context"
import { Avatar } from "@/components/jamony/avatar"
import { UserPopover } from "@/components/jamony/user-popover"
import { InstrumentIcon } from "@/components/jamony/instrument-icon"
import { RoomPasswordModal } from "@/components/room-password-modal"
import { useJamonyDialog } from "@/components/jamony/dialog"

type Member = {
  id: number
  user_id: number
  nickname: string
  avatar_url?: string
  instrument_category?: string
  role: "musician" | "listener"
  audio_status: string
  joined_at: string
}

type RoomData = {
  id: number
  name: string
  description: string
  style: string
  host_id: number
  host_name: string
  host_avatar_url?: string
  is_private: boolean
  max_musicians: number
  musician_count: number
  listener_count: number
  total_members: number
  server_port: number
  status: string
}

export function RoomDetailClient() {
  const params = useParams()
  const router = useRouter()
  const dialog = useJamonyDialog()
  const { user, loggedIn, setShowLoginModal } = useAuth()
  const [room, setRoom] = useState<RoomData | null>(null)
  const [members, setMembers] = useState<Member[]>([])
  const [loading, setLoading] = useState(true)
  const [joinState, setJoinState] = useState<"idle" | "connecting" | "joined">("idle")
  const [myRole, setMyRole] = useState<"musician" | "listener" | null>(null)
  const [pwdOpen, setPwdOpen] = useState(false)
  const [pwdRole, setPwdRole] = useState<"musician" | "listener">("musician")
  const [kickedNotice, setKickedNotice] = useState(false) // 被房主移出后重新进入的提示
  const [listenersExpanded, setListenersExpanded] = useState(false) // 1109欢哥定稿: 听众chip前8折叠,点+N展开/收起

  const roomId = params?.code as string

  useEffect(() => {
    if (!roomId) return
    setLoading(true)
    fetch(`/api/rooms/${roomId}`)
      .then(r => r.json())
      .then(data => {
        if (data.ok) {
          setRoom(data.room)
          setMembers(data.members || [])
          const me = (data.members || []).find((m: Member) => m.user_id === user?.id)
          if (me) setMyRole(me.role)
        }
        setLoading(false)
      })
      .catch(() => setLoading(false))
  }, [roomId, user?.id])

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-black text-white">
        <p className="text-[#8A8A8A]">加载中...</p>
      </div>
    )
  }

  if (!room) {
    // 1119: pb-24 垫高居中盒——页头顶着 TopNav,纯 viewport 居中会视觉偏下;上移≈内容区中心(欢哥审美令)
    return (
      <div className="flex min-h-screen items-center justify-center bg-black pb-24">
        <div className="text-center">
          {/* 1119: 照品牌弹窗体系(1017)规范重排——lucide 线性图标带中性底衬圈(弃系统彩色 emoji),
               标题字重对齐家族,按钮弃细边框改家族式无边框填充(hover 提亮一档) */}
          <div className="mx-auto grid size-12 place-items-center rounded-full" style={{ background: "rgba(255,255,255,0.06)" }}>
            <SearchX className="size-6" style={{ color: "#8A8A8A" }} />
          </div>
          <p className="mt-4 text-lg font-semibold text-white">房间不存在</p>
          <button onClick={() => router.push("/lobby")}
            className="mt-6 rounded-[10px] px-4 py-2.5 text-sm font-medium transition-colors hover:bg-white/5"
            style={{ background: "#141414", color: "#B0B0B0" }}>
            返回列表
          </button>
        </div>
      </div>
    )
  }

  const musicians = members.filter(m => m.role === "musician")
  const listeners = members.filter(m => m.role === "listener")
  const isFull = musicians.length >= room.max_musicians

  const handleJoin = (role: "musician" | "listener") => {
    if (!loggedIn) { setShowLoginModal(true); return }
    if (!user) return
    // 加密房非成员 → 弹密码框（已成员 myRole!=null 免密直接 join）
    if (room?.is_private && !myRole) {
      setPwdRole(role)
      setPwdOpen(true)
      return
    }
    setJoinState("connecting")
    fetch(`/api/rooms/${roomId}/join`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ userId: user.id, role }),
    })
      .then(r => r.json())
      .then(data => {
        if (data.ok) {
          setMyRole(role)
          setJoinState("joined")
          setTimeout(() => router.push(`/room/${roomId}/playing`), 500)
        } else if (data.code === "KICKED") {
          setKickedNotice(true)
        } else {
          dialog.alert(data.msg || "加入失败")
        }
        setJoinState("idle")
      })
      .catch(() => setJoinState("idle"))
  }

  // 密码验证成功后跳 playing
  const onPasswordSuccess = (role: "musician" | "listener") => {
    setPwdOpen(false)
    setMyRole(role)
    setJoinState("joined")
    setTimeout(() => router.push(`/room/${roomId}/playing`), 500)
  }

  return (
    <div className="min-h-screen bg-black">
      {/* 09-27 左栏常驻: 自画返回 header 已删（返回大厅由壳层左栏"房间大厅"+返回箭头承接） */}
      <main className="mx-auto max-w-3xl px-4 pt-8">
        <div className="rounded-2xl border p-6" style={{ borderColor: "#1A1A1A", background: "#0D0D0D" }}>
          <h1 className="text-2xl font-bold text-white">{room.name}</h1>

          <div className="mt-3 flex items-center gap-3">
            <span className="rounded-full px-2.5 py-0.5 text-xs font-medium" style={{ color: "#00AAFF", backgroundColor: "rgba(0,170,255,0.12)" }}>
              {room.style || "通用"}
            </span>
            <span className="text-xs" style={{ color: "#8A8A8A" }}>
              <InstrumentIcon value="电吉他" size={16} className="align-[-3px]" /> {room.musician_count}/{room.max_musicians} · <InstrumentIcon value="听众" size={16} className="align-[-3px]" /> {room.listener_count}
            </span>
          </div>

          {room.description && <p className="mt-3 text-sm" style={{ color: "#8A8A8A" }}>{room.description}</p>}

          <div className="my-5 flex items-center gap-3 rounded-[10px] border p-3" style={{ borderColor: "rgba(255,255,255,0.05)", background: "rgba(255,255,255,0.02)" }}>
            <UserPopover nickname={room.host_name}><Avatar nickname={room.host_name} avatarUrl={room.host_avatar_url} size={40} /></UserPopover>
            <div>
              <span className="text-sm font-semibold text-white"><UserPopover nickname={room.host_name}>{room.host_name}</UserPopover></span>
              <span className="ml-1 inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-medium align-middle" style={{ color: "#ffb84d", backgroundColor: "rgba(255,184,77,0.12)" }}>
                <Crown className="h-3 w-3" />房主
              </span>
            </div>
          </div>

          <div className="h-px" style={{ background: "#1A1A1A" }} />

          {/* 合奏者 */}
          <section className="mt-5">
            <h3 className="flex items-center gap-1.5 text-sm font-semibold text-white">
              <Headphones className="h-4 w-4" style={{ color: "#00AAFF" }} />
              合奏者（{musicians.length}/{room.max_musicians}）
            </h3>
            <div className="mt-3 flex flex-col gap-2">
              {musicians.map((m) => (
                <div key={m.id} className="flex items-center gap-3 rounded-lg px-3 py-2" style={{ background: "rgba(0,170,255,0.05)", border: "1px solid rgba(0,170,255,0.1)" }}>
                  <UserPopover nickname={m.nickname}><Avatar nickname={m.nickname} avatarUrl={m.avatar_url} size={36} /></UserPopover>
                  <span className="flex-1 text-sm font-medium text-white"><UserPopover nickname={m.nickname}>{m.nickname}</UserPopover>{m.user_id === room.host_id && (<span className="ml-1 inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-medium align-middle" style={{ color: "#ffb84d", backgroundColor: "rgba(255,184,77,0.12)" }}><Crown className="h-3 w-3" />房主</span>)}</span>
                                    {/* 1205: 与弹窗版对齐,合奏者列表速览乐器 */}
                  <span className="shrink-0"><InstrumentIcon value={m.instrument_category || ""} size={26} /></span>
                  <span className="text-[11px]" style={{ color: m.audio_status === "connected" ? "#BBEE00" : "#8A8A8A" }}>
                    <span className="mr-1 inline-block h-2 w-2 rounded-full" style={{ backgroundColor: m.audio_status === "connected" ? "#BBEE00" : "#555" }} />
                    {m.audio_status === "connected" ? "已连" : "未连"}
                  </span>
                </div>
              ))}
            </div>
          </section>

          {/* 听众 */}
          {listeners.length > 0 && (
          <section className="mt-4">
            <h3 className="flex items-center gap-1.5 text-sm font-semibold text-white">
              <UserCheck className="h-4 w-4" style={{ color: "#FF33AA" }} />
              听众（{listeners.length}）
            </h3>
            <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1.5">
              {(listenersExpanded ? listeners : listeners.slice(0, 8)).map((m) => (
                <span key={m.id} className="flex items-center gap-1.5">
                  <UserPopover nickname={m.nickname}><Avatar nickname={m.nickname} avatarUrl={m.avatar_url} size={28} /></UserPopover>
                  <span className="text-xs text-white"><UserPopover nickname={m.nickname}>{m.nickname}</UserPopover></span>
                </span>
              ))}
              {listeners.length > 8 && (
                <button
                  type="button"
                  onClick={() => setListenersExpanded(v => !v)}
                  className="flex items-center gap-1 rounded-full border px-2.5 py-1 text-xs transition-colors hover:text-white active:scale-[0.97]"
                  style={{ color: "#B0B0B0", borderColor: "#2A2A2A" }}
                >
                  {listenersExpanded
                    ? <><ChevronUp className="h-3 w-3" />收起</>
                    : <><ChevronDown className="h-3 w-3" />+{listeners.length - 8} 位</>}
                </button>
              )}
            </div>
          </section>
          )}

          {/* 操作按钮 */}
          {!myRole && (
          <div className="mt-6 flex flex-col gap-2">
            <button onClick={() => handleJoin("musician")} disabled={isFull || joinState !== "idle"}
              className="flex w-full items-center justify-center gap-2 rounded-[10px] px-6 py-3 text-sm font-semibold text-white transition-transform active:scale-[0.97] disabled:opacity-50"
              style={{ background: "linear-gradient(90deg,#9933ff,#ff33aa)" }}>
              {joinState === "connecting" ? <Loader2 className="h-5 w-5 animate-spin" /> : null}
              {joinState === "joined" ? <Check className="h-5 w-5" /> : null}
              {isFull ? "合奏名额已满" : joinState !== "idle" ? "处理中..." : "🎵 加入合奏"}
            </button>
            <button onClick={() => handleJoin("listener")} disabled={joinState !== "idle"}
              className="flex w-full items-center justify-center gap-2 rounded-[10px] border px-6 py-2.5 text-sm font-medium transition-colors hover:bg-white/5"
              style={{ borderColor: "#2A2A2A", color: "#B0B0B0" }}>
              <InstrumentIcon value="听众" size={18} className="align-[-3px]" /> 作为听众进入
            </button>
          </div>
          )}
        </div>
      </main>
      <RoomPasswordModal open={pwdOpen} roomId={roomId} role={pwdRole}
        onClose={() => setPwdOpen(false)} onSuccess={onPasswordSuccess}
        onKicked={() => setKickedNotice(true)} />
      {kickedNotice && (
        <div className="fixed inset-0 z-[80] flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm"
          role="dialog" aria-modal="true">
          <div className="w-full max-w-sm rounded-[10px] border p-6 text-center"
            style={{ borderColor: "#1A1A1A", background: "#0D0D0D" }}>
            <div className="mx-auto grid size-12 place-items-center rounded-full" style={{ background: "rgba(255,51,170,0.15)" }}>
              <ShieldAlert className="size-6" style={{ color: "#FF33AA" }} />
            </div>
            <h2 className="mt-4 text-lg font-semibold text-white">无法进入该房间</h2>
            <p className="mt-1 text-sm" style={{ color: "#8A8A8A" }}>
              你已被房主移出该房间，无法再次进入，试试别的房间吧。
            </p>
            <button onClick={() => { setKickedNotice(false); router.push("/lobby") }}
              className="mt-6 w-full rounded-[10px] px-4 py-2.5 text-sm font-semibold text-white transition-opacity hover:opacity-90"
              style={{ background: "linear-gradient(90deg,#9933ff,#ff33aa)" }}>
              返回大厅
            </button>
          </div>
        </div>
      )}
    </div>
  )
}
