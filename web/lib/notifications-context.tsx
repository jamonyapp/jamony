"use client"

import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react"
import { useAuth } from "@/lib/auth-context"

export type Notif = {
  id: number
  type: string
  notice_id: number | null
  notice_title: string | null
  comment_id: number | null
  comment_content: string | null
  work_id: number | null
  work_title: string | null
  work_comment_id: number | null
  work_comment_content: string | null
  message: string | null
  actor_user_id: number | null
  actor_nickname: string | null
  actor_avatar_url: string | null
  count: number
  read_at: string | null
  created_at: string
  updated_at: string
}

type NotificationsContextValue = {
  unreadCount: number
  refreshUnread: () => void
  fetchList: () => Promise<Notif[]>
  markRead: (id: number) => Promise<void>
  markAllRead: (types?: string[]) => Promise<void>
  deleteNotif: (id: number) => Promise<void>
}

const NotificationsContext = createContext<NotificationsContextValue | null>(null)

// 全局通知 store：unreadCount 30s 轮询（红点），列表按需拉（点开抽屉）。
// 站内被动通知，无推送/dock红点（"不烦人"哲学）。边界：只同步自己操作；别人产生通知靠轮询发现。
export function NotificationsProvider({ children }: { children: ReactNode }) {
  const { loggedIn, refreshUser } = useAuth()
  const [unreadCount, setUnreadCount] = useState(0)
  const prevBillingRefund = useRef(false) // 1210: billing_refund 上升沿触发一次身份刷新(防重复刷)

  const refreshUnread = useCallback(() => {
    if (!loggedIn) { setUnreadCount(0); return }
    fetch("/api/notifications/unread-count", { credentials: "include" })
      .then((r) => Promise.all([r, r.ok ? null : r.json().catch(() => null)]))
      .then(([r, err]) => {
        // ⑧banned 拦截(1023): 会话中途被封→30s 轮询兜底跳拦截页(已在拦截页则不跳, 防刷新死循环)
        if (!r.ok && err && err.code === "BANNED" && !window.location.pathname.startsWith("/banned")) {
          window.location.href = "/banned"
          return
        }
        if (r.ok) return r.json()
        return null
      })
      .then((data) => {
        if (data && data.ok) {
          setUnreadCount(data.count)
          // 1210 欢哥令: 退款站内信到达(上升沿)→全局身份自动回翻——旧vip缓存期前端墙失明(点创建房间不拦)被欢哥实弹抓获;
          // 30s 轮询即信号通道, 延迟≤一周期; 通知已读后标志回落, 下次退款再触发新沿
          const br = !!data.billingRefund
          if (br && !prevBillingRefund.current) refreshUser()
          prevBillingRefund.current = br
        }
      })
      .catch(() => {})
  }, [loggedIn, refreshUser])

  useEffect(() => {
    refreshUnread()
    if (!loggedIn) return
    const t = setInterval(refreshUnread, 30000)
    return () => clearInterval(t)
  }, [refreshUnread, loggedIn])

  const fetchList = useCallback(async () => {
    const r = await fetch("/api/notifications", { credentials: "include" })
    const data = await r.json()
    if (data.ok) { setUnreadCount(data.unreadCount); return (data.notifications || []) as Notif[] }
    return []
  }, [])

  const markRead = useCallback(async (id: number) => {
    await fetch(`/api/notifications/${id}/read`, { method: "PATCH", credentials: "include" })
    setUnreadCount((c) => Math.max(0, c - 1))
  }, [])

  const markAllRead = useCallback(async (types?: string[]) => {
    await fetch("/api/notifications/read-all", {
      method: "POST", headers: { "Content-Type": "application/json" }, credentials: "include",
      body: JSON.stringify({ types }),
    })
    refreshUnread()
  }, [refreshUnread])

  const deleteNotif = useCallback(async (id: number) => {
    await fetch(`/api/notifications/${id}`, { method: "DELETE", credentials: "include" })
    refreshUnread()
  }, [refreshUnread])

  return (
    <NotificationsContext.Provider value={{ unreadCount, refreshUnread, fetchList, markRead, markAllRead, deleteNotif }}>
      {children}
    </NotificationsContext.Provider>
  )
}

export function useNotifications() {
  const ctx = useContext(NotificationsContext)
  if (!ctx) throw new Error("useNotifications must be used within NotificationsProvider")
  return ctx
}
