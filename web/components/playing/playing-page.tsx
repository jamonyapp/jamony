"use client"

import { useCallback, useEffect, useRef, useState } from "react"
import { useParams, useRouter, useSearchParams } from "next/navigation"
import { TopNav } from "@/components/jamony/top-nav"
import { LeftColumn } from "@/components/playing/left-column"
import { CenterColumn } from "@/components/playing/center-column"
import { RightColumn } from "@/components/playing/right-column"
import { useJamonyDialog } from "@/components/jamony/dialog"
import { PaywallModal } from "@/components/jamony/paywall-modal"
import { ProgramStage } from "@/components/playing/program-tool"
import { DisconnectDialog } from "@/components/playing/disconnect-dialog"
import { KickConfirmDialog } from "@/components/playing/kick-confirm-dialog"
import { KickedDialog } from "@/components/playing/kicked-dialog"
import { DissolvedDialog } from "@/components/playing/dissolved-dialog"
import { JamsoulExitedDialog } from "@/components/playing/jamsoul-exited-dialog"
import { BecomeHostDialog } from "@/components/playing/become-host-dialog"
import { ShareRoomHintDialog } from "@/components/playing/share-room-hint-dialog"
import { useAuth } from "@/lib/auth-context"
import { useChatSocket } from "@/lib/chat-socket"
import { useRoomSession } from "@/lib/room-session"
import type { RoomScore } from "@/lib/jam-data"

declare global {
  interface Window {
    jamonyAPI?: {
      joinRoom: (p: { serverIp: string; port: number; nickname?: string; ticket?: string | null }) => void  // 1119: +ticket 一次性入场票
      killJamsoul: () => void
      enterRoom: (p: { roomCode: string; userId: number }) => void
      leaveRoom: () => void
      setLastMusician: (value: boolean) => void  // jamony 08-31 补声明(8-5加的API, 类型漏了)
      testFeedback: () => void                    // jamony 08-27 反馈保护弹窗debug通道
      onJamsoulLaunched: (cb: (data: unknown) => void) => () => void  // 09-30 起返回 cleanup
      onJamsoulExited?: (cb: (data: { code?: number | null; signal?: string | null; reason?: string }) => void) => () => void  // preload 实际返回 cleanup，10-06 补声明；1118 reason='selfheal-giveup'（自愈放弃移交）
      showFallbackPage?: () => void  // 1118 黑洞终局弹窗(断网分支): 落壳「乐器没插线」兜底页(网回自动回家)
      onJamsoulReconnecting?: (cb: (data: { stage: 'netdown' | 'healing' }) => void) => () => void  // 1112 P2.1 自愈中间态
      onJamsoulReconnected?: (cb: (data: { respawns: number }) => void) => () => void  // 1112 P2.1 自愈收官
      onJamsoulDelay?: (cb: (data: unknown) => void) => () => void  // 1112 P2.1 banner 心跳兜底收尾(可选存在)
    }
  }
}

type RoomData = {
  id: number
  name: string
  description: string
  style: string
  host_id: number
  host_name: string
  is_private: boolean
  room_code: string
  password?: string  // 加密房明文密码（成员/房主可见，用于分享房间）
  server_port: number
  server_ip?: string  // 1111 P0: api 下发的数据面端点(真实 IP);缺失时 spawn 回退 hostname
  musician_count: number
  listener_count: number
  max_musicians: number
}

export function PlayingPage() {
  const params = useParams()
  const router = useRouter()
  const searchParams = useSearchParams()
  const { user } = useAuth()
  const dialog = useJamonyDialog()
  const roomSession = useRoomSession()
  const streamStalled = roomSession.streamStalled  // 1119: 流停摆事实源(听众 banner 第三通道)
  // 10-07 漫游续听：收听音频上移 Provider 全局常驻，listenerActive 为派生值（漫游不断流）
  const listenerActive = roomSession.listening != null
  const { connected, realtimeChords, pushChords, realtimeTheme, pushTheme, pushScore, clearScore, hydrateScore, realtimeScore, realtimeGpState, playGp, pauseGp, updateGpMix, setGpSpeed, setGpCountin, setGpLoop, setGpRange, realtimeBpm, realtimeMembers, realtimeHostId, realtimeSessions, realtimeRecordingActive, realtimeRecordingBy, realtimeRecordingStartedAt, realtimeRecordingMax, realtimeRecordingFinalizing, kickedEvent, dissolvedEvent, revokedEvent, realtimeProgram, realtimeProgramState, programError, playProgram, pauseProgram, stopProgram, updateProgramMix, setProgramRange, hydrateProgram, roomViolation, discardEvent, openMixer, closeMixerPresence } = useChatSocket(params?.code as string, user?.nickname)

  // 1024 推流抽检: 房间违规全房弹窗(抽检有延迟, 命中时房间若仍活跃即提醒全员——告知是义务也是权利)
  useEffect(() => {
    if (roomViolation) {
      dialog.alert(roomViolation.msg, { title: roomViolation.final ? "房间已被强行解散" : "房间违规提醒" })
    }
  }, [roomViolation])
  const [room, setRoom] = useState<RoomData | null>(null)
  const [showShareHint, setShowShareHint] = useState(false)
  // 建房跳转带 ?new=1 → 弹分享引导窗（room 加载完才弹），并清掉 query 避免刷新重复弹
  useEffect(() => {
    if (searchParams?.get("new") === "1") {
      setShowShareHint(true)
      router.replace(`/room/${params?.code}/playing`)
    }
  }, [searchParams])
  const [chords, setChords] = useState<string[]>([])
  const [customTheme, setCustomTheme] = useState("")
  const [chordTextFromPush, setChordTextFromPush] = useState("")
  const [currentBpm, setCurrentBpm] = useState(0)
  // 投谱单一真相源（10-10 倍速双bug根治）：score 直读 realtimeScore，水合喂 hydrateScore——
  // 此前独立 score state 与 realtimeScore 双轨，水合后 realtimeScore=null 把 gp-mix/gp-speed
  // 的乐观/广播合并静默丢弃（UI 不切换 + playbackSpeed 恒1=指针原速被半速对表拽回）
  const score = realtimeScore
  const [gpState, setGpState] = useState<{ playing: boolean; startedAt?: string } | null>(null)
  useEffect(() => { if (realtimeChords.length > 0) { setChords(realtimeChords); setChordTextFromPush(realtimeChords.join(' ')) } }, [realtimeChords])
  useEffect(() => { if (realtimeTheme) setCustomTheme(realtimeTheme) }, [realtimeTheme])
  useEffect(() => { if (realtimeGpState) setGpState(realtimeGpState) }, [realtimeGpState])
  // 收回：clearScore 内部 setRealtimeScore(null)（水合喂过即非 null，值变必触发；同值跳过坑随双轨拆除消失）
  const handleClearScore = useCallback(() => { clearScore() }, [clearScore])
  const initBpmRef = useRef(false)
  useEffect(() => {
    if (realtimeBpm > 0) { setCurrentBpm(realtimeBpm); initBpmRef.current = true }
    else if (initBpmRef.current && realtimeBpm === 0) setCurrentBpm(0)
  }, [realtimeBpm])
  const [confirmOpen, setConfirmOpen] = useState(false)
  const [audioConnected, setAudioConnected] = useState(false)
  const [roomGone, setRoomGone] = useState(false)
  // 10-19 三态角色：null=身份未定（详情 fetch 落地前）——首帧不渲染任何角色视角，
  // 根治"听众进房闪现合奏者左栏再消失"；旧默认 "musician" 还有一个更重的伴生问题：
  // 直连 playing URL 的非成员被当合奏者自动调起 jamsoul（成员表无记录=不可见/名额不计/房主踢不掉）
  const [myRole, setMyRole] = useState<"musician" | "listener" | null>(null)
  const [refreshTrigger, setRefreshTrigger] = useState(0) // v2 - listenerActive cleanup
  const [confirmTarget, setConfirmTarget] = useState<"stay" | "home" | "lobby">("stay")
  const pendingSwitchRef = useRef(false) // v3 — 监听→合奏切换：Icecast 停干净后再启动 jamsoul
  const killingRef = useRef(false) // 主动杀 jamsoul 标记（doDisconnect 主动杀时 true，jamsoul-exited 不重复 alert）

  // program 背景轨混音器（1015 建，1016 改）：全屏弹层开关——浮窗 mini 已废，走带条常驻左栏（ProgramTransportBar）
  const [programMixerOpen, setProgramMixerOpen] = useState(false)

  // 踢人相关：房主踢人确认 + 自己被踢通知
  const [kickTarget, setKickTarget] = useState<{ user_id: number; nickname: string } | null>(null)
  const [kickOpen, setKickOpen] = useState(false)
  const [kickedOpen, setKickedOpen] = useState(false)
  const kickedHandledRef = useRef(false) // 双 socket 实例都会收到 member-kicked，幂等防重复处理
  const [dissolvedOpen, setDissolvedOpen] = useState(false)
  const [dissolvedMessage, setDissolvedMessage] = useState<string | undefined>() // 弹窗文案覆盖（!ok 场景用），undefined=默认"最后一位合奏者已离开"
  const dissolvedHandledRef = useRef(false) // 房间解散广播全员收到，幂等防重复处理
  const [jamsoulExitedOpen, setJamsoulExitedOpen] = useState(false) // jamsoul被叉掉→切听众后弹窗通知
  const [jamsoulExitedDissolve, setJamsoulExitedDissolve] = useState(false) // jamony: 叉 jamsoul 导致房间解散（非切听众）
  const [jamsoulExitedGiveup, setJamsoulExitedGiveup] = useState(false) // 1118: 自愈三败放弃移交（黑洞终局，不主张身份）
  const revokedHandledRef = useRef(false) // 1118 门票裁决幂等
  // 1112 P2.1（差距四）：重连自愈状态条 — netdown=系统断网等待恢复 / healing=壳正在换防
  const [reconnectStage, setReconnectStage] = useState<"none" | "netdown" | "healing">("none")
  // 1204: jamsoul 存活锁存 — 合奏者进房后、调音台调起前的空窗提示(Win 慢机 3~5s);
  // jamsoul-delay 心跳(~1Hz)到达=调音台已连房即隐; jamsoul-exited 重置(切房/自愈重拉自动复亮)
  const [jamsoulAlive, setJamsoulAlive] = useState(false)

  // 房主转移：effectiveHostId 实时跟随 broadcastMembers 的 hostId；转移给自己时弹通知
  const effectiveHostId = realtimeHostId ?? room?.host_id
  const [becomeHostOpen, setBecomeHostOpen] = useState(false)
  const [paywallOpen, setPaywallOpen] = useState(false) // 1208 付费·场2: 房内切乐手被拦 → 付费页(四场景之一)
  const prevHostIdRef = useRef<number | null>(null)

  // v3: 提取 launchJamsoul 为可复用的回调，供 useEffect 和 handleReconnect 共用
  const launchJamsoul = useCallback(async () => {
    if (!room) return
    // 1119 倒装(欢哥拍板): 先登记拿票成功→再拉起。消灭「先拉起失败再杀」回滚丑态;
    // 名额满/降级时压根不拉起。票=一次性入场票(join 回包带票,乐手),无票照拉由服务端观察/强制档仲裁。
    // 1111 P0: 数据面直连真实 IP——api 下发的 server_ip 优先(防 Clash 类 TUN fake-ip 劫持:域名 spawn=关 VPN 死透,
    // 七轮实验定案)。缺失回退 hostname=1020 时代行为。HTTP/icecast/聊天仍走域名无妨(有成熟断线重连;UDP 音频数据面没有)。
    let ticket: string | null = null
    if (user?.id && room?.id) {
      try {
        const r = await fetch(`/api/rooms/${room.room_code}/join`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ userId: user.id, role: "musician" }),
        })
        const d = await r.json().catch(() => ({ ok: false }))
        if (!r.ok || !d.ok) {
          // 切合奏失败（名额满等）——未拉起零回滚,只弹服务器消息(1017 回滚机制随倒装退役)
          // 1208 付费·场2: PLAN_REQUIRED(免费+闸开) → 付费页替代普通提示
          if (d.code === "PLAN_REQUIRED") { setPaywallOpen(true); return }
          await dialog.alert(d.msg || "切换失败")
          return
        }
        ticket = d.ticket || null
        setRefreshTrigger(n => n + 1)
        fetch(`/api/rooms/${room.room_code}`).then(r => r.json()).then(d => {
          if (d.ok) setRoom(prev => prev ? {...prev, musician_count: d.room.musician_count, listener_count: d.room.listener_count} : prev)
        }).catch(() => {})
      } catch {
        // 网络失败:不拦调起——照拉无票(服务端观察档记账;断网场景用户自有感知)
      }
    }
    const payload = { serverIp: room.server_ip || window.location.hostname, port: room.server_port, nickname: user?.nickname, ticket }
    if (window.jamonyAPI) { window.jamonyAPI.joinRoom(payload) }
    else { window.postMessage({ type: "JOIN_ROOM", payload }, "*") }
    setAudioConnected(true)
    setMyRole("musician")
    roomSession.setRole("musician")  // 全局心跳身份同步（乐手榜计时）——join 已成功,确认态非乐观
  }, [room, user?.id])

  // v3: Icecast 停干净后再启动 jamsoul（事件驱动，不用 setTimeout）
  useEffect(() => {
    if (!listenerActive && pendingSwitchRef.current) {
      pendingSwitchRef.current = false
      launchJamsoul()
    }
  }, [listenerActive, launchJamsoul])

  // 从 API 读取房间数据 + 检测用户角色
  useEffect(() => {
    const roomId = params?.code
    if (!roomId || !user?.id) return
    fetch(`/api/rooms/${roomId}`)
      .then(r => r.json())
      .then(data => {
        if (data.ok) {
          // 1111 P0: server_ip 由 api 随 room 下发(spread 自带);旧 stored_server_ip 是零消费者死字段,随本仗删除
          const roomData = {
            ...data.room,
          }
          // 加密房非成员（GET 返回 server_port=null）→ 回详情页输密码
          if (roomData.is_private && !roomData.server_port) {
            router.replace(`/room/${roomId}`)
            return
          }
          setRoom(roomData)
          // 检测当前用户在房间的角色（10-19：非成员不再默认合奏者——一律回详情页走正规加入，
          // 堵"音频层直入但成员表无记录"的窟窿；强刷保房不受影响，60s L2 窗口内成员行健在 me 必命中）
          const me = (data.members || []).find((m: any) => m.user_id === user.id)
          if (!me) {
            window.jamonyAPI?.killJamsoul?.()  // 防孤儿 jamsoul 挂在进不去的房间端口上
            router.replace(`/room/${roomId}`)
            return
          }
          const role = me.role === "musician" ? "musician" : "listener"
          setMyRole(role)
          // 10-06 漫游改造：进房确认 → 通知全局 Provider（启动全局心跳）
          roomSession.refresh()

          // 加载已保存的房间主题
          if (data.room.current_theme) setCustomTheme(data.room.current_theme)
          // 加载已保存的和弦进程
          if (data.room.current_chords) setChords(data.room.current_chords.split(' '))
          if (data.room.current_bpm) setCurrentBpm(data.room.current_bpm)
          // 加载正在投屏的谱子（强刷/后进来的人能看到）——喂 realtimeScore 单一真相源
          if (data.room.current_score) {
            try { hydrateScore(JSON.parse(data.room.current_score)) } catch (e) { /* 脏数据忽略 */ }
          }
          if (data.room.gp_state) { try { setGpState(JSON.parse(data.room.gp_state)) } catch (e) {} }
          // program 背景轨水合（1015）：物料/走带双通道，照 current_score/gp_state 模式
          if (data.room.current_program || data.room.program_state) {
            let prog = null
            try { prog = data.room.current_program ? JSON.parse(data.room.current_program) : null } catch (e) {}
            let pState = null
            try { pState = data.room.program_state ? JSON.parse(data.room.program_state) : null } catch (e) {}
            hydrateProgram(prog, pState)
          }

          // 仅合奏者自动调起 jamsoul
          if (role === "musician") {
            setTimeout(async () => {
              // 1119: 先票后 spawn——自动调起前领票(用户已在房,补票端点直领);
              // 领票失败照调起无票,服务端观察/强制档仲裁(壳 respawn 同款兜底)
              let ticket: string | null = null
              try {
                const tr = await fetch(`/api/rooms/${roomId}/ticket`)
                const td = await tr.json().catch(() => null)
                if (tr.ok && td && td.ok && td.ticket) ticket = td.ticket
              } catch {}
              const payload = { serverIp: roomData.server_ip || window.location.hostname, port: roomData.server_port, nickname: user?.nickname, ticket }
              if (window.jamonyAPI) {
                window.jamonyAPI.joinRoom(payload)
              } else {
                window.postMessage({ type: "JOIN_ROOM", payload }, "*")
              }
              setAudioConnected(true)
              // 更新音频状态到数据库
              fetch(`/api/rooms/${roomId}/members/${user.id}/audio-status`, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ audioStatus: "connected" }),
              }).catch(() => {})
            }, 500)
          }
        } else {
          // 房间不存在/已解散（强刷晚于 L2 60s 兜底才回来、或直接打开已散房间链接）
          // → 杀本地孤儿 jamsoul（防花屏）+ 弹窗告知 + 回大厅
          window.jamonyAPI?.killJamsoul?.()
          setDissolvedMessage("房间不存在或已解散，将返回大厅。")
          setDissolvedOpen(true)
        }
      })
      .catch(() => {})
  }, [params?.code, user?.id])

  const doDisconnect = (target: "stay" | "home" | "lobby") => {
    setConfirmOpen(false)
    killingRef.current = true  // 标记主动杀，jamsoul-exited 不重复 alert
    roomSession.markManualKill()  // 全局 Provider 漫游分支同样跳过（防误 join 回房，10-07）
    window.jamonyAPI?.killJamsoul?.()
    setAudioConnected(false)
    const rid = params?.code
    if (!rid || !user?.id) return

    // jamony: 唯一合奏者——任何断开操作都解散房间（没其他合奏者能维持房间）
    if (isLastMusician) {
      fetch(`/api/rooms/${rid}/leave`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ userId: user.id }),
      }).then(() => { setRoomGone(true); roomSession.refresh() })  // leave 完成后才查（抢跑会把人重新置回漫游态）
       .catch(() => roomSession.refresh())
      router.push(target === "lobby" ? "/lobby" : "/")
      return
    }

    if (target === "stay") {
      // 断开但不离开页面 → 切换为听众
      setMyRole("listener")
      roomSession.setRole("listener")  // 全局心跳降级（不再计乐手时长）
      roomSession.stopListening()  // 停 Icecast，回来时显示"开始收听"
      fetch(`/api/rooms/${rid}/join`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ userId: user.id, role: "listener" }),
      }).then(() => {
        setRefreshTrigger(n => n + 1)
        // 重新拉取房间数据
        fetch(`/api/rooms/${rid}`).then(r => r.json()).then(d => {
          if (d.ok) setRoom(prev => prev ? {...prev, musician_count: d.room.musician_count, listener_count: d.room.listener_count} : prev)
        })
      }).catch(() => {})
    } else {
      // 离开房间
      roomSession.stopListening()  // 10-07：Icecast 已全局常驻，离开房间显式停流
      // 1030 欢哥定稿「先结算，后跳转」：原 push 不等 leave 返回=抢跑，到大厅先看到旧卡片再等 15s 轮询。
      //   现等 leave 归档完成再跳（并行化后 ~0.8s），落地即真相；1.5s 保险丝封顶——级联偶发卡腿不困人，
      //   保险丝先到也走得干净（残留由 rooms-changed 广播兜底补刷）。
      const settled = fetch(`/api/rooms/${rid}/leave`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ userId: user.id }),
      }).then(() => { setRoomGone(true); roomSession.refresh() })  // leave 完成后才查（防抢跑残留 session）
       .catch(() => roomSession.refresh())
      const fuse = new Promise<void>(r => setTimeout(r, 1500))
      Promise.race([settled, fuse]).then(() => {
        if (target === "home") router.push("/")
        else if (target === "lobby") router.push("/lobby")
      })
    }
  }

  const handleReconnect = () => {
    if (!room || roomGone) return
    // jamony 1017: 名额预检改吃实时成员广播现算——room.musician_count 只在部分动作后手动重拉不随广播更新,
    // 曾以陈旧 4/5 放行满房请求(预检形同虚设); realtimeMembers 由 members-update 持续喂养永远新鲜, 旧值仅兜底
    const liveMusicianCount = realtimeMembers && realtimeMembers.length > 0
      ? realtimeMembers.filter(m => m.role === "musician").length
      : room.musician_count
    if (liveMusicianCount >= room.max_musicians) {
      dialog.alert("合奏名额已满")
      return
    }

    // v3: 如果正在收听 Icecast，先停掉 → useEffect 监听 listenerActive=false 后自动 launchJamsoul
    if (listenerActive) {
      pendingSwitchRef.current = true
      roomSession.stopListening()
    } else {
      launchJamsoul()
    }
  }

  // 房主踢人
  const doKick = () => {
    if (!kickTarget || !room) return
    const target = kickTarget
    setKickOpen(false)
    setKickTarget(null)
    fetch(`/api/rooms/${room.room_code}/kick`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ targetUserId: target.user_id }),
    }).then(r => r.json()).then(() => {
      // 成员列表靠 members-update 自动刷新，无需手动 setRefreshTrigger
    }).catch(() => {})
  }

  // jamony: enter-room/leave-room 通知已上移到 RoomSessionProvider（10-07 漫游退出丢 leave 修复）
  // ——主进程 currentRoom 跟随全局 session，不再随 playing 页卸载清空

  // jamony: 60s 心跳已上移到全局 RoomSessionProvider（10-06 漫游改造）——
  // 离开 playing 页漫游也持续发，L2 服务端交叉验证；此处不再页面级发（防双心跳）

  // jamony: 是否唯一合奏者（doDisconnect/onJamsoulExited 路由 + 主进程叉 jamony/dock 弹窗文案）
  // 1119 修复: 改吃实时成员表(1017 名额预检同款范式)——room.musician_count 是进页快照
  // 不随成员广播更新,后进场的合奏者会让本判据误判"唯一合奏者"→切听众被误走离房分支
  // (欢哥A3实锤:真乐手后进房同样复现);socket 断线 realtimeMembers 空时回退旧值兜底
  const liveMusicianCount = realtimeMembers && realtimeMembers.length > 0
    ? realtimeMembers.filter(m => m.role === "musician").length
    : Number(room?.musician_count)
  const isLastMusician = liveMusicianCount === 1 && myRole === "musician"
  useEffect(() => {
    window.jamonyAPI?.setLastMusician?.(isLastMusician)
  }, [isLastMusician])

  // jamony: 删 renderer beforeunload leave（2026-09-16）——强刷会误发 leave 导致唯一合奏者房间被解散。
  // 明确退出（叉窗/dock 退出/断开按钮）全走主进程 sendLeaveRequest（main.js 可靠 leave）；
  // 意外断连由服务器 L2 延迟兜底。刷新场景：不发 leave，页面重载回来房间原样。

  // jamony 09-30: jamsoul 启动回执（主进程 3 秒存活确认）。失败=回滚合奏状态+可见提示
  // （Win 缺 DLL/杀软拦截秒退场景，此前 spawn 即假成功——界面进合奏中但 jamsoul 没起来）
  useEffect(() => {
    const cleanup = window.jamonyAPI?.onJamsoulLaunched?.((data: any) => {
      if (data?.ok) return
      console.error("[jamony] jamsoul 启动失败:", data)
      setAudioConnected(false)
      const reasonMap: Record<string, string> = {
        "spawn-error": "无法启动 jamsoul 程序",
        "early-exit": "jamsoul 启动后立即退出了",
      }
      const why = reasonMap[data?.reason as string] || "未知原因"
      // 1201 欢哥令:弹窗带退出码(用户经左栏意见反馈上报,远程分诊用;0xC0000135=缺DLL等)
      const codeHint =
        data?.reason === "early-exit" && (data?.code != null || data?.signal != null)
          ? `（退出码 ${data?.code ?? data?.signal}）`
          : ""
      dialog.alert(
        `jamsoul 启动失败：${why}${codeHint}\n\n请重新进入房间再试一次；若反复失败，请完全退出 jamony 再打开重试。\n可以通过jamony左栏的意见反馈告知此码和故障细节。`,
      )
    })
    return () => { cleanup?.() }
  }, [])

  // jamsoul 子进程退出（用户叉掉/直接退出 jamsoul）→ 感知 + 切听众（主动杀时不 alert）
  useEffect(() => {
    const cleanup = window.jamonyAPI?.onJamsoulExited?.(async (d: { reason?: string }) => {
      if (killingRef.current) { killingRef.current = false; return }  // doDisconnect 主动杀，不重复 alert
      if (!audioConnected) return
      // 1118 欢哥定稿（黑洞终局）: 自愈三败放弃移交（reason=selfheal-giveup）——断网期不主张身份
      // （绝不「已切换为听众」：无从核实），弹「合奏连接已断开」；点击分流：断网→壳「乐器没插线」兜底页 / 联网→B 版
      if (d?.reason === "selfheal-giveup") {
        setAudioConnected(false)
        roomSession.refresh()  // 席位大概率已被 L2 释放；刷新全局心跳态
        setJamsoulExitedGiveup(true)
        setJamsoulExitedOpen(true)
        return
      }
      const rid = params?.code
      // 1117: 席位已失(断网超线被L2移除,壳查房=成员校验判死后 giveUp 补发)=离房人——直接回房间详情卡
      // (B版,可选合奏/听众身份进),不切听众不弹窗(欢哥 2.1.4 验2 拍板:联网后自动翻B版,免刷新,仅此而已)
      // null=服务器确认无在房;undefined=网络判不明→走下方原逻辑(保守)
      const stillRoom = await roomSession.refresh()
      if (stillRoom === null) { if (rid) router.push(`/room/${rid}`); return }
      // jamony: 唯一合奏者叉掉 jamsoul → 房间解散（leave，不切听众、不改 audioConnected，避免背景闪现听众视角）
      if (isLastMusician && rid && user?.id) {
        fetch(`/api/rooms/${rid}/leave`, {
          method: "POST", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ userId: user.id }), keepalive: true,
        }).then(() => setRoomGone(true)).catch(() => {})
        roomSession.refresh()  // 房解散 → 全局心跳停
        setJamsoulExitedDissolve(true)
        setJamsoulExitedOpen(true)
        return  // 不 setAudioConnected(false)/setMyRole，保持合奏者视角直到跳大厅
      }
      // 非唯一合奏者：切听众
      setAudioConnected(false)
      setMyRole("listener")
      roomSession.setRole("listener")  // 全局心跳降级
      roomSession.stopListening()
      if (rid && user?.id) {
        fetch(`/api/rooms/${rid}/join`, {
          method: "POST", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ userId: user.id, role: "listener" }),
        }).then(() => setRefreshTrigger(n => n + 1)).catch(() => {})
      }
      setJamsoulExitedOpen(true) // 状态驱动：React先渲染听众页面，弹窗由state控制渲染
    })
    return cleanup
  }, [audioConnected, params, user, isLastMusician, roomSession])

  // 1112 P2.1（差距四）：重连自愈 banner 的显隐——壳事件驱动，非定时器
  // 显示：jamsoul-reconnecting（netdown/healing 两态文案）；收尾三通道：
  //   ① jamsoul-reconnected 显式收官 ② jamsoul-delay 心跳到达即活（兜底） ③ jamsoul-exited（放弃移交/被杀，让路业务弹窗）
  useEffect(() => {
    const c1 = window.jamonyAPI?.onJamsoulReconnecting?.((d) => { if (d?.stage) { console.log("[net] 壳banner事件", d.stage); setReconnectStage(d.stage) } })
    const c2 = window.jamonyAPI?.onJamsoulReconnected?.(() => setReconnectStage("none"))
    const c3 = window.jamonyAPI?.onJamsoulDelay?.(() => { setReconnectStage("none"); setJamsoulAlive(true) })  // ~1Hz 同值 setState 无渲染开销; 1204: 心跳=调音台在世, 收启动条
    const c4 = window.jamonyAPI?.onJamsoulExited?.(() => { setReconnectStage("none"); setJamsoulAlive(false) }) // 1204: 退出重置锁存, 切房/重拉复亮
    return () => { c1?.(); c2?.(); c3?.(); c4?.() }
  }, [])

  // 1118 banner 收尾通道④(欢哥真机钓出): 前三通道全依赖 jamsoul 事件,听众无 jamsoul → banner 永粘。
  // socket 重连成功=网络已回+房频道在,听众即收尾;乐手换防期 banner 保留(仍走 jamsoul 三通道)
  // 1118b 振荡器根治(欢哥五连断钓出): 须同验 navigator.onLine——socket 假活(断网后 engine.io 最长
  // ~45s 才认死,connected 仍 true)会把「连着」误读成「网回来了」,断网瞬间秒清刚点亮的 banner(隔轮隐形)
  // 1119c 第四验(欢哥VPN盲区钓出): 须同验 !streamStalled——TUN 盲区 socket 假活+onLine 双假绿灯,
  // ④毫秒级秒清流停摆刚点亮的 banner(案A借尸还魂);数据面一票否决:流还停着=网没回来
  useEffect(() => {
    if (connected && typeof navigator !== "undefined" && navigator.onLine === true && reconnectStage !== "none" && myRole === "listener" && !streamStalled) {
      console.log("[net] banner④清除(socket连+网络通+听众+流在播)")
      setReconnectStage("none")
    }
  }, [connected, reconnectStage, myRole, streamStalled])

  // 1118 方案二(欢哥拍板): 听众 banner web 自绘——不借壳状态机(静默收兵分支哑火案:二断不显)。
  // renderer offline 直显,收尾复用通道④(socket 重连即隐);乐手仍走壳 jamsoul 三通道不动
  useEffect(() => {
    if (myRole !== "listener") return
    if (typeof navigator !== "undefined" && navigator.onLine === false) { console.log("[net] offline→banner(方案二·挂载时)"); setReconnectStage("netdown") }
    const off = () => { console.log("[net] offline→banner(方案二)"); setReconnectStage("netdown") }
    window.addEventListener("offline", off)
    return () => window.removeEventListener("offline", off)
  }, [myRole])

  // 1119 听众 banner 第三事实源(欢哥拍板·对齐体验断裂处): 流停摆=缓冲耗尽(用户开始听到
  // 沉默)才亮,恢复播放即收——TUN 盲区 offline 永不触发的补口;短断缓冲扛桥=体验无缝不报。
  // 只对听众生效(乐手走壳 jamsoul 三通道);依赖项变更才跑,不会误清 offline 通道的 banner。
  useEffect(() => {
    if (myRole !== "listener") return
    if (streamStalled) {
      console.log("[net] 流停摆→banner")
      setReconnectStage("netdown")
    } else {
      setReconnectStage("none")
    }
  }, [streamStalled, myRole])

  // 收到 member-kicked 事件：若是自己被踢 → 断音频 + 弹通知（幂等）
  useEffect(() => {
    if (!kickedEvent || !user) return
    if (kickedEvent.userId !== user.id || kickedHandledRef.current) return
    kickedHandledRef.current = true
    // 合奏者杀 jamsoul 进程；听众停 Icecast 收听
    if (myRole === "musician") {
      window.jamonyAPI?.killJamsoul?.()
      setAudioConnected(false)
    } else {
      roomSession.stopListening()
    }
    setKickedOpen(true)
    roomSession.refresh()  // 被踢出房 → 全局心跳停
  }, [kickedEvent, user, myRole])

  // 收到 room-dissolved 事件：房间解散（最后合奏者退出）→ 断音频 + 弹通知 + 跳大厅（全员收到，幂等）
  useEffect(() => {
    if (!dissolvedEvent || dissolvedHandledRef.current) return
    dissolvedHandledRef.current = true
    setDissolvedMessage(undefined)  // 真解散事件用默认文案（覆盖 !ok 场景可能设过的自定义文案）
    // 合奏者杀 jamsoul 进程；听众停 Icecast 收听
    if (myRole === "musician") {
      window.jamonyAPI?.killJamsoul?.()
      setAudioConnected(false)
    } else {
      roomSession.stopListening()
    }
    setDissolvedOpen(true)
    roomSession.refresh()  // 房解散 → 全局心跳停
  }, [dissolvedEvent, myRole])

  // 1118 门票裁决: 重连 join-room 验票被拒（席位已失——睡眠>96s 幽灵态/黑洞余波根治点）
  // → 杀 jamsoul（音频不得脱离席位独活）+ 翻 B 版（不给假景渲染的机会）
  useEffect(() => {
    if (!revokedEvent || revokedHandledRef.current) return
    revokedHandledRef.current = true
    console.log("[net] 裁决消费: flip+收摊, role=", myRole)
    if (myRole === "musician") {
      setAudioConnected(false)  // 先置位——随后 exit 广播到此早退，不触发切听众/弹窗
      window.jamonyAPI?.killJamsoul?.()  // 主动杀语义: 壳 suppress 不复活
    } else {
      roomSession.stopListening()
    }
    roomSession.refresh()
    if (params?.code) router.push(`/room/${params.code}`)  // B 版（可选身份进），免刷新
  }, [revokedEvent, myRole])

  // 1026 闸1: 本次录音无有效用户内容（全员静音或仅 looper 发声）→ session 不生成，品牌弹窗告知全房（幂等，chat-socket 已清归档态）
  const discardHandledRef = useRef(0)
  useEffect(() => {
    if (!discardEvent || discardHandledRef.current === discardEvent.ts) return
    discardHandledRef.current = discardEvent.ts
    dialog.alert("本次录音无有效用户内容，未生成段落。")
  }, [discardEvent, dialog])

  // 房主转移感知：hostId 变化且新房主是自己（且之前不是）→ 弹「你已成为房主」
  useEffect(() => {
    if (effectiveHostId == null || !user) return
    if (prevHostIdRef.current !== null
      && prevHostIdRef.current !== effectiveHostId
      && effectiveHostId === user.id
      && prevHostIdRef.current !== user.id) {
      setBecomeHostOpen(true)
    }
    prevHostIdRef.current = effectiveHostId
  }, [effectiveHostId, user])


  return (
    <div className="flex h-screen flex-col pt-11 bg-black">
      {/* 10-07 漫游改造：返回首页/返回大厅改为纯导航（TopNav 内置淡出+router.push，房间保持连接，
          顶栏「回到房间」随时可回）；断开房间的出口=左栏断开连接/漫游态断开房间按钮 */}
      <TopNav
        onRefresh={() => window.location.reload()}
        backLinks={[{ label: "返回大厅", href: "/lobby" }]}
      />

      {/* 1204: jamsoul 启动条 — 合奏者进房到调音台调起之间的空窗提示(Win 慢机 3~5s / Mac ~2s)。
          心跳到达即隐; 切房/自愈重拉经 jamsoul-exited 自动复亮; 听众与 pure web 永不显(角色+桥缺失双闸)。
          视觉同重连条: 纯黑铁律 + 品牌蓝呼吸点; 重连条在场时让路(不叠双条) */}
      {myRole === "musician" && audioConnected && !jamsoulAlive && reconnectStage === "none" && (
        <div className="flex h-8 shrink-0 items-center justify-center gap-2 border-b px-4 text-xs"
             style={{ background: "#0D0D0D", borderColor: "#1A1A1A", color: "#C8C8C8" }}>
          <span className="inline-block h-2 w-2 animate-pulse rounded-full" style={{ background: "#00AAFF" }} />
          正在启动 jamsoul 调音台… 通常需要几秒钟，取决于本地配置
        </div>
      )}

      {/* 1112 P2.1（差距四）：重连自愈状态条——壳中间态事件驱动显隐（非 5s toast 语义）。
          视觉贴纯黑铁律：#0D0D0D 底/#1A1A1A 边/#C8C8C8 字 + 品牌蓝呼吸点（唯一亮色） */}
      {reconnectStage !== "none" && (
        <div className="flex h-8 shrink-0 items-center justify-center gap-2 border-b px-4 text-xs"
             style={{ background: "#0D0D0D", borderColor: "#1A1A1A", color: "#C8C8C8" }}>
          <span className="inline-block h-2 w-2 animate-pulse rounded-full" style={{ background: "#00AAFF" }} />
          {reconnectStage === "netdown"
            ? (myRole === "musician"
                ? "网络不稳定，jamony 正在尝试重连，期间调音台可能会自动重启，若长时间未恢复，请刷新页面或检查网络连接"
                : "网络不稳定，jamony 正在尝试重连房间，若长时间未恢复，请刷新页面或检查网络连接")  // 1118: 听众版不提调音台（身份化文案）
            : "网络不稳定，jamony 正在尝试重连…"}
        </div>
      )}

      {/* 10-19：身份未定（fetch 前）不渲染任何角色视角——中性空态占位，根治首帧错视角闪烁 */}
      {myRole === null || !room ? (
        <div className="min-h-0 flex-1" />
      ) : (
      <div className="grid min-h-0 flex-1 grid-cols-1 lg:grid-cols-[22%_minmax(0,1fr)_30%]">
        <div className="min-h-0 border-b lg:border-b-0 lg:border-r" style={{ borderColor: "#1A1A1A" }}>
          <LeftColumn
            onPushChord={(c) => { setChords(c); pushChords(c) }}
            onPushTheme={(t) => { setCustomTheme(t); pushTheme(t) }}
            customTheme={customTheme}
            chordTextFromPush={chordTextFromPush}
            realtimeBpm={realtimeBpm}
            audioConnected={audioConnected}
            roomGone={roomGone}
            myRole={myRole}
            roomName={room?.name}
            listenerActive={listenerActive}
            onStartListening={() => { if (roomSession.listening != null) roomSession.stopListening(); else if (room?.server_port) roomSession.startListening(room.server_port) }}
            onDisconnect={() => { setConfirmTarget("stay"); setConfirmOpen(true) }}
            onReconnect={handleReconnect}
            onLeaveRoom={() => { if (audioConnected) { setConfirmTarget("lobby"); setConfirmOpen(true) } else doDisconnect("lobby") }}
            currentScore={score}
            onPushScore={pushScore}
            onClearScore={handleClearScore}
            program={realtimeProgram}
            programState={realtimeProgramState}
            programError={programError}
            onOpenProgramMixer={() => setProgramMixerOpen(true)}
            onProgramPlay={playProgram}
            onProgramPause={pauseProgram}
            onProgramStop={stopProgram}
          />
        </div>
        <div className="min-h-0 border-b lg:border-b-0 lg:border-r" style={{ borderColor: "#1A1A1A" }}>
          <CenterColumn
            chords={chords}
            customTheme={customTheme}
            currentBpm={currentBpm}
            roomId={params?.code as string}
            myRole={myRole}
            currentUserId={user?.id}
            roomName={room?.name || ""}
            roomStyle={room?.style || ""}
            realtimeSessions={realtimeSessions}
            realtimeRecordingActive={realtimeRecordingActive}
            realtimeRecordingBy={realtimeRecordingBy}
            realtimeRecordingStartedAt={realtimeRecordingStartedAt}
            realtimeRecordingMax={realtimeRecordingMax}
            onMixerOpen={openMixer}
            onMixerClose={closeMixerPresence}
            realtimeRecordingFinalizing={realtimeRecordingFinalizing}
            discardTs={discardEvent?.ts ?? null}
            score={score}
            onClearScore={handleClearScore}
            gpState={gpState}
            onGpPlay={playGp}
            onGpPause={pauseGp}
            onGpMix={updateGpMix}
            onGpSpeed={setGpSpeed}
            onGpCountin={setGpCountin}
            onGpLoop={setGpLoop}
            onGpRange={setGpRange}
          />
        </div>
        <div className="min-h-0">
          <RightColumn roomId={params?.code as string} room={room} refreshTrigger={refreshTrigger} realtimeMembers={realtimeMembers} currentUserId={user?.id} hostId={effectiveHostId} onKick={(m) => { setKickTarget({ user_id: m.user_id, nickname: m.nickname }); setKickOpen(true) }} />
        </div>
      </div>
      )}

      {/* program 背景轨混音器（1015 建，1016 改）：全屏弹层，轨被清空自动消失；常驻走带条在左栏 */}
      <ProgramStage
        roomId={params?.code as string}
        program={realtimeProgram}
        progState={realtimeProgramState}
        open={programMixerOpen}
        canOperate={myRole === "musician"}
        onClose={() => setProgramMixerOpen(false)}
        playProgram={playProgram}
        pauseProgram={pauseProgram}
        stopProgram={stopProgram}
        updateProgramMix={updateProgramMix}
        setProgramRange={setProgramRange}
      />

      {null}
      <DisconnectDialog
        open={confirmOpen}
        onCancel={() => setConfirmOpen(false)}
        onConfirm={() => doDisconnect(confirmTarget)}
        isListener={myRole === "listener" && !audioConnected}
        variant={confirmTarget === "stay" ? "switch" : "leave"}
      />
      <KickConfirmDialog
        open={kickOpen}
        nickname={kickTarget?.nickname}
        onCancel={() => { setKickOpen(false); setKickTarget(null) }}
        onConfirm={doKick}
      />
      <KickedDialog
        open={kickedOpen}
        onConfirm={() => { setKickedOpen(false); router.replace("/lobby") }}
      />
      <DissolvedDialog
        open={dissolvedOpen}
        message={dissolvedMessage}
        onConfirm={() => { setDissolvedOpen(false); router.replace("/lobby") }}
      />
      <BecomeHostDialog
        open={becomeHostOpen}
        onConfirm={() => setBecomeHostOpen(false)}
      />
      <JamsoulExitedDialog
        open={jamsoulExitedOpen}
        isDissolved={jamsoulExitedDissolve}
        giveup={jamsoulExitedGiveup}
        onConfirm={() => {
          setJamsoulExitedOpen(false)
          if (jamsoulExitedDissolve) {
            setJamsoulExitedDissolve(false)
            router.push("/lobby")
          } else if (jamsoulExitedGiveup) {
            // 1118 黑洞终局点击分流（欢哥定稿）: 断网→壳「乐器没插线」兜底页（网回自动回家）/ 联网→房间详情卡 B 版
            setJamsoulExitedGiveup(false)
            if (typeof navigator !== "undefined" && !navigator.onLine) {
              window.jamonyAPI?.showFallbackPage?.()
            } else if (params?.code) {
              router.push(`/room/${params.code}`)
            } else {
              router.push("/lobby")
            }
          }
        }}
      />
      <ShareRoomHintDialog
        open={showShareHint && !!room}
        room={room}
        onClose={() => setShowShareHint(false)}
      />
      {/* 1208 付费·场2: 房内切乐手被拦付费页 */}
      <PaywallModal open={paywallOpen} onClose={() => setPaywallOpen(false)} />
    </div>
  )
}
