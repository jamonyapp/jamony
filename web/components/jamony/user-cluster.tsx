"use client"

import { ChevronDown, Download, LogOut, Mail, RefreshCw, Settings, User, LogIn } from "lucide-react"
import { usePathname, useRouter } from "next/navigation"
import { useEffect, useRef, useState } from "react"
import { useAuth } from "@/lib/auth-context"
import { useNotifications } from "@/lib/notifications-context"
import { useDM } from "@/lib/dm-context"
import { useRoomSession } from "@/lib/room-session"
import { Avatar } from "@/components/jamony/avatar"
import { PlanBadge } from "@/components/jamony/plan-badge"
import { useJamonyDialog } from "@/components/jamony/dialog"
import { NotificationDrawer } from "@/components/jamony/notification-drawer"
import { NoticeDetailModal } from "@/components/jamony/notice-detail-modal"
import { PaywallModal } from "@/components/jamony/paywall-modal"
import { DisconnectDialog } from "@/components/playing/disconnect-dialog"
import { mapNotice } from "@/lib/notice-mappers"
import { type Notice } from "@/lib/jamony-data"

const menuItems = [
  { id: "profile", label: "个人主页", icon: User },
  { id: "settings", label: "设置", icon: Settings },
  { id: "checkupdate", label: "检查更新", icon: Download },
  { id: "logout", label: "退出登录", icon: LogOut },
]

// 右上角用户簇：刷新/通知信箱/头像下拉（或登录按钮）——从 TopNav 原样抽取（09-27 左栏常驻改造），
// TopNav(playing 页) 与 (shell) 布局共用一份，避免两处复制漂移
export function UserCluster({ onRefresh }: { onRefresh?: () => void }) {
  const router = useRouter()
  const pathname = usePathname()
  const [openMenu, setOpenMenu] = useState<"none" | "user">("none")
  const [paywallOpen, setPaywallOpen] = useState(false) // 1209 场6: 下拉菜单徽章=付费主动入口(与个人主页同款)
  const [refreshing, setRefreshing] = useState(false)
  const { drawerOpen, openDrawer, closeDrawer } = useDM()
  const dialog = useJamonyDialog()
  const [globalNotice, setGlobalNotice] = useState<Notice | null>(null)
  const clusterRef = useRef<HTMLDivElement>(null)
  const { loggedIn, ready, setShowLoginModal, logout, user } = useAuth()
  const { unreadCount, refreshUnread } = useNotifications()
  const { session, disconnectRoom } = useRoomSession()

  // 10-06 漫游改造：非 playing 页 + 有活跃房间 → 显示「回到房间/离开房间」
  // playing 页有自己的断开/返回出口，不重复展示
  const isPlayingRoute = /^\/room\/[^/]+\/playing/.test(pathname || "")
  const showRoomButtons = !isPlayingRoute && !!session

  // 断开确认弹窗（合奏者专属；听众直接断）与退出登录确认共用 DisconnectDialog，
  // pendingAction 区分确认后的动作
  const [pendingAction, setPendingAction] = useState<"none" | "disconnect" | "logout">("none")

  // 1031 版本漂移红点（欢哥裁定：红点=版本漂移指示，不取决于用户是否点过稍后，只看版本是否真的差了）
  const [versionDrift, setVersionDrift] = useState(false)
  const [latestVer, setLatestVer] = useState<string>("")
  useEffect(() => {
    let cancelled = false
    const check = async () => {
      try {
        const shellVersion = (window as unknown as { jamonyAPI?: { version?: string } }).jamonyAPI?.version
        if (!shellVersion) return  // 非 Electron 环境（浏览器/开发模式）不检
        const r = await fetch("/api/version/latest", { credentials: "include" })
        const d = await r.json()
        if (cancelled || !d.ok || !d.update) return
        setLatestVer(d.version)
        const cur = shellVersion.split(".").map(Number)
        const neu = d.version.split(".").map(Number)
        for (let i = 0; i < Math.max(cur.length, neu.length); i++) {
          if ((neu[i] || 0) > (cur[i] || 0)) { if (!cancelled) setVersionDrift(true); return }
          if ((neu[i] || 0) < (cur[i] || 0)) return
        }
        if (!cancelled) setVersionDrift(false)  // 版本对齐=红点消失
      } catch { /* 静默 */ }
    }
    check()
    const timer = setInterval(check, 4 * 60 * 60 * 1000)
    return () => { cancelled = true; clearInterval(timer) }
  }, [])

  const handleCheckUpdate = () => {
    setOpenMenu("none")
    const api = (window as unknown as { jamonyAPI?: { checkForUpdate?: () => void; version?: string } }).jamonyAPI
    if (api?.checkForUpdate) {
      // Electron 壳环境：IPC 让壳弹原生更新窗
      api.checkForUpdate()
    } else {
      // 浏览器环境（开发/非壳）：诚实提示
      dialog.alert("此功能仅在 jamony 客户端内可用。")
    }
  }

  const handleDisconnectClick = () => {
    if (session?.role === "musician") setPendingAction("disconnect")
    else disconnectRoom()  // 听众无音频资产，直接断
  }

  const handleConfirm = async () => {
    const action = pendingAction
    setPendingAction("none")
    if (action === "none") return
    await disconnectRoom()  // 先 leave（需要登录 cookie），后动登录态
    if (action === "logout") {
      logout() // 1024: 跳转已内聚在 logout()——整页回首页(会话边界全量重置)
    }
  }

  // 通知点击 → 全局弹公告详情（不跳转，任何页面都能看）
  const handleOpenNotice = async (noticeId: number) => {
    try {
      const r = await fetch(`/api/notices/${noticeId}`, { credentials: "include" })
      const data = await r.json()
      // jamony 1018: 作者本人可开已过期公告(带删除按钮的卡片,与个人主页公告tab一致);真被删的诚实提示不再静默
      if (data.ok) { setGlobalNotice(mapNotice(data.notice)); closeDrawer() }
      else { await dialog.alert(data.msg || '该公告已删除') }
    } catch {}
  }
  const handleGlobalDelete = async (n: Notice) => {
    if (!(await dialog.confirm(`确认删除公告「${n.title}」？`, { danger: true, confirmText: "删除" }))) return
    try {
      const res = await fetch(`/api/notices/${n.id}`, { method: "DELETE", credentials: "include" })
      const data = await res.json()
      if (data.ok) { setGlobalNotice(null); refreshUnread() }
      else await dialog.alert(data.msg || "删除失败")
    } catch { await dialog.alert("网络错误") }
  }

  useEffect(() => {
    if (openMenu === "none") return
    function handleClickOutside(e: MouseEvent) {
      if (clusterRef.current && !clusterRef.current.contains(e.target as Node)) {
        setOpenMenu("none")
      }
    }
    document.addEventListener("mousedown", handleClickOutside)
    return () => document.removeEventListener("mousedown", handleClickOutside)
  }, [openMenu])

  const handleRefresh = () => {
    if (refreshing || !onRefresh) return
    setRefreshing(true)
    onRefresh()
    setTimeout(() => setRefreshing(false), 1000)
  }

  return (
    <div ref={clusterRef} className="flex items-center gap-3">
      {/* 刷新按钮(1104二轮: 一并纳入ready门控——整簇原子出现, 单独先显会漏出「孤按钮→整簇」跳变) */}
      {ready && onRefresh && (
        <button
          onClick={handleRefresh}
          disabled={refreshing}
          className="jamony-tip-host flex h-8 w-8 items-center justify-center rounded-lg text-white transition-colors hover:bg-white/5 disabled:opacity-50"
          aria-label="刷新"
        >
          <RefreshCw className={`h-[18px] w-[18px] ${refreshing ? "animate-spin" : ""}`} />
          <span className="jamony-tip right-0 top-full mt-1.5">刷新</span>
        </button>
      )}

      {/* 1104: ready门控——登录态恢复前不渲染登录按钮(SSR静态HTML/首帧=user null, 杜绝「登录/注册」漏显约1s的廉价感) */}
      {!ready ? null : loggedIn ? (
        <>
          {/* 漫游态房间出口（10-06）：回到房间 / 离开房间 */}
          {showRoomButtons && (
            <>
              <div className="group relative">
                <button
                  onClick={() => router.push(`/room/${session!.code}/playing`)}
                  className="flex h-7 items-center rounded-lg px-2.5 text-xs font-semibold text-white transition-colors hover:bg-white/5 active:scale-[0.97]"
                  style={{ borderColor: "#2A2A2A", borderWidth: 1.5, borderStyle: "solid" }}
                >
                  回到房间
                </button>
                {/* 房间名秒显 tooltip（照抄鼓机节奏型下拉的 group-hover 方案，替代原生 title 的 2-3s 延迟） */}
                <span
                  className="pointer-events-none absolute left-0 top-[calc(100%+6px)] z-50 rounded border bg-black px-1.5 py-0.5 text-xs text-white opacity-0 transition-opacity duration-75 group-hover:opacity-100"
                  style={{ borderColor: "#333", whiteSpace: "nowrap" }}
                >
                  {session!.name}
                </span>
              </div>
              <button
                onClick={handleDisconnectClick}
                className="flex h-7 items-center rounded-lg px-2.5 text-xs font-semibold text-white transition-colors hover:bg-white/5 active:scale-[0.97]"
                style={{ borderColor: "#2A2A2A", borderWidth: 1.5, borderStyle: "solid" }}
              >
                离开房间
              </button>
            </>
          )}

          {/* 通知 */}
          <div className="relative">
            <button
              aria-label="通知"
              className="relative flex h-8 w-8 items-center justify-center rounded-lg text-white transition-colors hover:bg-white/5"
              onClick={openDrawer}
            >
              <Mail className="h-[18px] w-[18px]" />
              {/* 1031 欢哥裁定：信封红点=未读 OR 版本漂移（版本漂移分量不可消，仅版本对齐消失） */}
              {(unreadCount > 0 || versionDrift) && (
                <span className="absolute right-1 top-1 h-2 w-2 rounded-full" style={{ background: "#FF33AA" }} />
              )}
            </button>
          </div>
          <NotificationDrawer open={drawerOpen} onClose={closeDrawer} onOpenNotice={handleOpenNotice} versionDrift={versionDrift} latestVersion={versionDrift ? latestVer : undefined} />
          <NoticeDetailModal notice={globalNotice} onClose={() => setGlobalNotice(null)} onDelete={handleGlobalDelete} />
          <PaywallModal open={paywallOpen} onClose={() => setPaywallOpen(false)} />

          {/* 头像（1031 欢哥裁定：头像本身不放红点——通知归信封，手动检查归下拉菜单） */}
          <div className="relative">
            <button
              className="flex items-center gap-1.5 rounded-lg p-0.5 transition-colors hover:bg-white/5"
              onClick={() => setOpenMenu((m) => (m === "user" ? "none" : "user"))}
            >
              <Avatar nickname={user?.nickname || "U"} avatarUrl={user?.avatarUrl} size={28} />
              <ChevronDown className="h-4 w-4" style={{ color: "#8A8A8A" }} />
            </button>

            {openMenu === "user" && (
              <div
                className="absolute right-0 top-[calc(100%+8px)] w-[200px] overflow-hidden rounded-xl border"
                style={{ background: "#0D0D0D", borderColor: "#1A1A1A" }}
              >
                {/* 用户信息条 */}
                {user && (
                  <div className="border-b px-4 pb-1.5 pt-1.5" style={{ borderColor: "#1A1A1A" }}>
                    <p className="text-[14px] font-semibold text-white">{user.nickname}</p>
                    {/* 1207 欢哥令: 等级/积分显示退役(不做积分等级体系; 库与API字段保留未来引擎用, 1105 用户卡同款先例) */}
                    {/* 1209 场6: 本人徽章=付费主动入口(欢哥补点: 下拉菜单同款, 与个人主页一致; 点击关菜单弹paywall); 1209欢哥反馈: 间距收紧防孤零 */}
                    <div>
                      <button
                        type="button"
                        onClick={() => { setOpenMenu("none"); setPaywallOpen(true) }}
                        className="jamony-tip-host group inline-flex leading-none items-center gap-0.5 rounded-md transition-all hover:brightness-125 active:scale-[0.97]"
                        aria-label="会员"
                      >
                        <PlanBadge plan={user.plan} promo={user.promo} />
                        <span className="text-[10px] leading-none opacity-0 transition-opacity group-hover:opacity-100" style={{ color: "#8A8A8A" }}>›</span>
                        <span className="jamony-tip left-0 top-full mt-1.5">会员</span>
                      </button>
                    </div>
                  </div>
                )}
                <div className="p-1">
                  {menuItems.map((item) => {
                    const Icon = item.icon
                    return (
                      <button
                        key={item.id}
                        className="flex h-10 w-full items-center gap-2.5 rounded-lg px-3 text-[14px] transition-colors hover:bg-white/5"
                        style={{ color: "#E0E0E0" }}
                        onClick={() => {
                          if (item.id === "checkupdate") {
                            handleCheckUpdate()
                            return
                          }
                          if (item.id === "logout") {
                            setOpenMenu("none")
                            // 10-06：有活跃房间先弹断开确认（退出登录=断开连接语义，欢哥拍板复用弹窗）
                            if (session) { setPendingAction("logout"); return }
                            logout()
                            return
                          }
                          if (item.id === "profile" && user?.nickname) {
                            router.push(`/profile?nickname=${encodeURIComponent(user.nickname)}`)
                            return
                          }
                          if (item.id === "settings") {
                            router.push("/settings")
                            return
                          }
                          console.log("[v0] user menu:", item.id)
                          setOpenMenu("none")
                        }}
                      >
                        <Icon className="h-4 w-4" />
                        {item.label}
                        {item.id === "checkupdate" && versionDrift && (
                          <span className="ml-auto h-2 w-2 rounded-full" style={{ background: "#FF33AA" }} />
                        )}
                      </button>
                    )
                  })}
                </div>
              </div>
            )}
          </div>
        </>
      ) : (
        <button
          onClick={() => setShowLoginModal(true)}
          className="flex items-center gap-1.5 rounded-[10px] px-4 py-1.5 text-sm font-semibold text-white transition-opacity hover:opacity-90"
          style={{ background: "linear-gradient(90deg, #9933FF, #FF33AA)" }}
        >
          <LogIn className="h-4 w-4" />
          登录 / 注册
        </button>
      )}

      {/* 离开房间/退出登录 共用确认弹窗（文案与合奏页返回弹窗一致，欢哥拍板复用） */}
      <DisconnectDialog
        open={pendingAction !== "none"}
        onCancel={() => setPendingAction("none")}
        onConfirm={handleConfirm}
        isListener={false}
        variant="leave"
      />
    </div>
  )
}
