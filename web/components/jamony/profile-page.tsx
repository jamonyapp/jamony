"use client"

import { use, useEffect, useState } from "react"
import { useRouter } from "next/navigation"
import { ChevronLeft, Settings, Mail } from "lucide-react"
import { useAuth } from "@/lib/auth-context"
import { PlanBadge } from "@/components/jamony/plan-badge"
import { AppealForm } from "@/components/jamony/appeal-form"
import { useDM } from "@/lib/dm-context"
import { TrackCard } from "@/components/jamony/track-card"
import { AnonymizeDialog } from "@/components/jamony/anonymize-dialog"
import { FollowButton } from "@/components/jamony/follow-button"
import { Avatar } from "@/components/jamony/avatar"
import { UserPopover } from "@/components/jamony/user-popover"
import { InstrumentIcon } from "@/components/jamony/instrument-icon"
import { NoticeDetailModal } from "@/components/jamony/notice-detail-modal"
import { useJamonyDialog } from "@/components/jamony/dialog"
import { PublishNoticeModal } from "@/components/jamony/publish-notice-modal"
import { PaywallModal } from "@/components/jamony/paywall-modal"
import { mapNotice } from "@/lib/notice-mappers"
import { type Track, type Notice, NOTICE_TYPE_COLOR, NOTICE_TYPE_LABEL } from "@/lib/jamony-data"

const GRADIENT = "linear-gradient(90deg, #00AAFF, #9933FF, #FF33AA, #BBEE00)"

type UserProfile = {
  id: number
  nickname: string
  bio: string
  signature: string
  city: string
  birthday?: string | null // 1229 生日公开开关: 服务端开+已填才下发(未填/关=NULL 绝不下发)
  primary_instrument: string
  instrument_category?: string // 1211 乐器图标键(恒枚举,字典必中;primary可为自定义文本)
  styles: string[]
  avatar_index: number
  level: number
  points: number
  works_count: number
  total_likes: number
  followers_count: number | null
  following_count: number | null
  is_following?: boolean
  avatar_url?: string
  created_at: string
  deleted?: boolean // 1123 注销降级: 墓碑刻名(头像+昵称保留,零数据字段,作品/公告tab保留)
  plan?: string | null // 1207 付费: by-nickname 下发的有效订阅档位(他人视图会员标识)
}

function SectionLabel({ children }: { children: React.ReactNode }) {
  return (
    <h2 className="inline-block border-b border-[#1A1A1A] pb-1 text-[13px] text-[#8A8A8A]">
      {children}
    </h2>
  )
}

export function ProfilePage({ nickname }: { nickname: string }) {
  const router = useRouter()
  const { user: currentUser, loggedIn, ready, setShowLoginModal } = useAuth()
  const { openConversation } = useDM()
  const dialog = useJamonyDialog()
  const [profile, setProfile] = useState<UserProfile | null>(null)
  const [loading, setLoading] = useState(true)
  const [userWorks, setUserWorks] = useState<any[]>([])
  const [anonymizeTarget, setAnonymizeTarget] = useState<{ id: number; title: string } | null>(null)
  const [myNotices, setMyNotices] = useState<Notice[]>([])
  const [noticeDetail, setNoticeDetail] = useState<Notice | null>(null)
  const [paywallOpen, setPaywallOpen] = useState(false) // 1209 场6: 本人徽章=付费主动入口
  const [editingNotice, setEditingNotice] = useState<Notice | null>(null)
  const [publishOpen, setPublishOpen] = useState(false)
  const [myFavorites, setMyFavorites] = useState<Notice[]>([])
  const [myFavWorks, setMyFavWorks] = useState<any[]>([])
  const [favDetail, setFavDetail] = useState<Notice | null>(null)
  const [tab, setTab] = useState<'works' | 'notices' | 'favorites' | 'appeals' | 'following' | 'followers'>(() => {
    // 1023 七件套④: 申诉进度页; 通知回执深链 ?tab=appeals 直达
    try { return new URLSearchParams(window.location.search).get('tab') === 'appeals' ? 'appeals' : 'works' } catch { return 'works' }
  })
  const [myAppeals, setMyAppeals] = useState<any[] | null>(null)
  // 1024: 处罚上下文(状态+截止日期+N天)——申诉表单上方先说账号怎么了再说期限, 过期则不显示表单
  const [appealPunishment, setAppealPunishment] = useState<{ restriction: string; restricted_until: string | null; appeal_deadline: string; appeal_days: number } | null>(null)
  // 1024 欢哥: 无期限处罚明示"不会自动解除"(有期限=带解除日期)——不让人误以为有期限只是没告知
  const appealUntilStr = appealPunishment?.restricted_until
    ? `，将于${new Date(appealPunishment.restricted_until).getMonth() + 1}月${new Date(appealPunishment.restricted_until).getDate()}日自动解除`
    : '，此处罚不会自动解除，您可在下方提交申诉'
  const [followingList, setFollowingList] = useState<any[] | null>(null)
  const [followersList, setFollowersList] = useState<any[] | null>(null)
  const [followPrivateMsg, setFollowPrivateMsg] = useState<string | null>(null)

  useEffect(() => {
    if (!ready) return
    if (!loggedIn) {
      setShowLoginModal(true)
      setLoading(false)
      return
    }
    async function load() {
      try {
        const res = await fetch(`/api/users/by-nickname/${encodeURIComponent(nickname)}`)
        const data = await res.json()
        if (data.ok) {
          setProfile(data.user)
          // works tab 默认，立即拉；其他 tab 懒加载
          const worksRes = await fetch(`/api/users/${data.user.id}/works`)
          const worksData = await worksRes.json()
          if (worksData.ok) {
            setUserWorks(worksData.works)
          }
        }
      } catch { /* ignore */ }
      setLoading(false)
    }
    load()
  }, [nickname, loggedIn, ready, setShowLoginModal])

  async function refreshWorks() {
    if (!profile) return
    try {
      const worksRes = await fetch(`/api/users/${profile.id}/works`)
      const worksData = await worksRes.json()
      if (worksData.ok) setUserWorks(worksData.works)
    } catch { /* ignore */ }
  }

  async function refreshProfile() {
    try {
      const res = await fetch(`/api/users/by-nickname/${encodeURIComponent(nickname)}`)
      const data = await res.json()
      if (data.ok) setProfile(data.user)
    } catch { /* ignore */ }
  }

  async function refreshNotices() {
    if (!profile) return
    try {
      const res = await fetch(`/api/users/${profile.id}/notices`, { credentials: "include" })
      const data = await res.json()
      if (data.ok) setMyNotices((data.notices || []).map(mapNotice))
    } catch { /* ignore */ }
  }

  // tab 懒加载：切换时按需 fetch 对应数据
  useEffect(() => {
    if (!profile) return
    const pid = profile.id
    const self = loggedIn && currentUser?.id === pid
    if (tab === 'notices') {
      fetch(`/api/users/${pid}/notices`, { credentials: 'include' }).then(r => r.json()).then(d => { if (d.ok) setMyNotices((d.notices || []).map(mapNotice)) }).catch(() => {})
    } else if (tab === 'favorites' && self) {
      fetch(`/api/users/${pid}/favorites`, { credentials: 'include' }).then(r => r.json()).then(d => { if (d.ok) { setMyFavorites((d.notices || []).map(mapNotice)); setMyFavWorks(d.works || []) } }).catch(() => {})
    } else if (tab === 'appeals' && self) {
      setMyAppeals(null)
      fetch(`/api/my-appeals`, { credentials: 'include' }).then(r => r.json()).then(d => { setMyAppeals(d.ok ? (d.appeals || []) : []); setAppealPunishment(d.punishment || null) }).catch(() => setMyAppeals([]))
    } else if (tab === 'following') {
      setFollowPrivateMsg(null)
      fetch(`/api/users/${pid}/following`, { credentials: 'include' }).then(r => r.json()).then(d => { if (d.ok) setFollowingList(d.users || []); else if (d.msg) { setFollowingList([]); setFollowPrivateMsg(d.msg) } }).catch(() => {})
    } else if (tab === 'followers') {
      setFollowPrivateMsg(null)
      fetch(`/api/users/${pid}/followers`, { credentials: 'include' }).then(r => r.json()).then(d => { if (d.ok) setFollowersList(d.users || []); else if (d.msg) { setFollowersList([]); setFollowPrivateMsg(d.msg) } }).catch(() => {})
    }
  }, [tab, profile, loggedIn, currentUser])

  const handleNoticeEdit = (n: Notice) => {
    setNoticeDetail(null)
    setEditingNotice(n)
    setPublishOpen(true)
  }
  const handleNoticeDelete = async (n: Notice) => {
    if (!(await dialog.confirm(`确认删除公告「${n.title}」？`, { danger: true, confirmText: "删除" }))) return
    try {
      const res = await fetch(`/api/notices/${n.id}`, { method: "DELETE", credentials: "include" })
      const data = await res.json()
      if (!data.ok) { await dialog.alert(data.msg || "删除失败"); return }
      setMyNotices((prev) => prev.filter((x) => x.id !== n.id))
      setNoticeDetail(null)
    } catch { await dialog.alert("网络错误") }
  }
  const handleNoticePublished = (n: Notice) => {
    setMyNotices((prev) => {
      const idx = prev.findIndex((x) => x.id === n.id)
      if (idx >= 0) { const next = [...prev]; next[idx] = n; return next }
      return [n, ...prev]
    })
  }

  if (!ready) {
    return <div className="min-h-[60vh] bg-black text-white" />
  }

  // 未登录 → 显示透明占位（弹窗已弹出）
  if (!loggedIn) {
    return <div className="min-h-[60vh] bg-black text-white" />
  }

  if (loading) {
    return (
      <div className="min-h-[60vh] bg-black text-white">
        <main className="mx-auto max-w-3xl px-4 pb-28">
          <div className="flex h-64 items-center justify-center">
            <p className="text-[#8A8A8A]">加载中...</p>
          </div>
        </main>
      </div>
    )
  }

  if (!profile) {
    return (
      <div className="min-h-[60vh] bg-black text-white">
        <main className="mx-auto max-w-3xl px-4 pb-28">
          <div className="flex h-64 flex-col items-center justify-center gap-4">
            <p className="text-lg text-[#8A8A8A]">用户不存在</p>
            <button onClick={() => router.push("/")} className="text-sm text-[#00AAFF] hover:underline">
              返回首页
            </button>
          </div>
        </main>
      </div>
    )
  }

  const isSelf = loggedIn && currentUser?.id === profile.id
  const styles: string[] = profile.styles || []
  const instrument = profile.primary_instrument

  return (
    <div className="min-h-[60vh] bg-black text-white">
      <main className="mx-auto max-w-3xl px-4 pb-28">
        <div className="py-8">
          {/* 个人资料区 */}
          <section className="flex items-start gap-5">
            <Avatar nickname={profile.nickname} avatarUrl={profile.avatar_url} size={112} className="shrink-0" />
            <div className="min-w-0 flex-1 self-stretch py-1">
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-2xl font-bold text-white">{profile.nickname}</h1>
                {profile.deleted ? (
                  /* 1123 注销降级: 墓碑刻名——头像+昵称保留,唯一标签=「该用户已注销」 */
                  <span className="rounded-[8px] bg-[#0D0D0D] px-2 py-0.5 text-[11px] text-[#6A6A6A] ring-1 ring-[#1A1A1A]">该用户已注销</span>
                ) : (
                  /* 1207 付费: 会员标识接真实档位(原硬编码「免费用户」退役); promo=观察者的限免全局态, plan=被看者档位 */
                  /* 1209 场6: 本人徽章=付费主动入口(点击弹 paywall 共用件, hover 变亮+「›」affordance; 他人徽章不动=简后繁) */
                  isSelf ? (
                    <button
                      type="button"
                      onClick={() => setPaywallOpen(true)}
                      className="group inline-flex items-center gap-0.5 rounded-md transition-all hover:brightness-125 active:scale-[0.97]"
                      aria-label="会员"
                    >
                      <PlanBadge plan={profile.plan} promo={currentUser?.promo} />
                      <span className="text-[10px] leading-none opacity-0 transition-opacity group-hover:opacity-100" style={{ color: "#8A8A8A" }}>›</span>
                    </button>
                  ) : (
                    <PlanBadge plan={profile.plan} promo={currentUser?.promo} />
                  )
                )}
                {isSelf ? (
                  <button
                    type="button"
                    onClick={() => router.push("/settings")}
                    className="jamony-tip-host flex h-7 w-7 items-center justify-center rounded-lg transition-colors hover:bg-white/10"
                    aria-label="个人设置"
                  >
                    <Settings className="h-4 w-4" style={{ color: "#8A8A8A" }} />
                    <span className="jamony-tip right-0 top-full mt-1.5">个人设置</span>
                  </button>
                ) : !profile.deleted ? (
                  <>
                    <FollowButton targetUserId={profile.id} initialIsFollowing={!!profile.is_following} onAfterToggle={refreshProfile} />
                    <button type="button" onClick={() => openConversation(profile.id)} className="jamony-tip-host flex h-7 w-7 items-center justify-center rounded-lg transition-colors hover:bg-white/10" aria-label="发私信">
                      <Mail className="h-4 w-4" style={{ color: "#8A8A8A" }} />
                      <span className="jamony-tip right-0 top-full mt-1.5">发私信</span>
                    </button>
                  </>
                ) : null}
                {/* 1025 仪式感：已来到 jamony N 天（ceil=注册当天即第1天；看他人主页同样显示对方的天数） */}
                {/* 1123 注销降级: 零数据字段,天数不显示 */}
                {!profile.deleted && (
                  <span className="ml-auto whitespace-nowrap text-xs font-medium text-white">
                    已来到 jamony {Math.max(1, Math.ceil((Date.now() - new Date(profile.created_at).getTime()) / 86400000))} 天
                  </span>
                )}
              </div>
              {/* 1123 注销降级: 签名/城市/乐器匿名化后为空,已注销连空行也不给 */}
              {!profile.deleted && (
                <>
                  {profile.signature && <p className="mt-1 text-[14px] text-[#B0B0B0]">{profile.signature}</p>}
                  {/* 1211 乐器自有图上主页:卡片同款逻辑——图键=instrument_category(枚举安全),文字=primary(可自定义);
                      分隔符跟城市段走(城市空=乐器独走无孤立点,空行同理自愈);顺序翻为乐器在前对齐卡片韵律 */}
                  {/* 1229 生日公开开关(欢哥定稿): 开+已填→🎂+日期拼行尾;未填/关=服务端就不下发,前端零判断 */}
                  <p className="mt-1 flex items-center gap-1 text-[13px] text-[#8A8A8A]">
                    <InstrumentIcon value={profile.instrument_category || ""} size={22} className="shrink-0" />
                    <span>{instrument}{profile.city ? ` · ${profile.city}` : ""}{profile.birthday ? ` · 🎂 ${profile.birthday}` : ""}</span>
                  </p>
                </>
              )}
              {styles.length > 0 && (
                <p className="mt-1.5 text-[13px] text-[#8A8A8A]">风格偏好：{styles.join('、')}</p>
              )}
            </div>
          </section>

          {/* 1209 场6: 会员板块已撤(欢哥裁定=两字段撑不起独立板块熵增, 徽章已承担身份明文; 主动入口=上方本人徽章可点击) */}

          {/* 统计数据区(1123 注销降级: 零数据字段,已注销不渲染) */}
          {!profile.deleted && (
          <section className="mt-8 grid grid-cols-4 gap-3">
            {[
              { value: profile.works_count.toLocaleString(), label: "参与作品", tab: 'works' as const, clickable: true },
              { value: profile.total_likes.toLocaleString(), label: "获赞", tab: null, clickable: false },
              { value: profile.following_count == null ? '--' : profile.following_count.toLocaleString(), label: "关注", tab: 'following' as const, clickable: true },
              { value: profile.followers_count == null ? '--' : profile.followers_count.toLocaleString(), label: "粉丝", tab: 'followers' as const, clickable: true },
            ].map((s) => (
              <button
                key={s.label}
                type="button"
                disabled={!s.clickable}
                onClick={() => s.tab && setTab(s.tab as 'works' | 'notices' | 'favorites' | 'following' | 'followers')}
                className={`flex flex-col items-center justify-center rounded-[10px] border border-[#1A1A1A] bg-[#0D0D0D] py-4 ${s.clickable ? 'cursor-pointer transition-colors hover:bg-white/5' : 'cursor-default'}`}
              >
                <span className="text-[20px] font-bold text-white">{s.value}</span>
                <span className="mt-1 text-[11px] text-[#8A8A8A]">{s.label}</span>
              </button>
            ))}
          </section>
          )}

          {/* tab 头(1123 注销降级: 已注销只留作品+公告——公共资产闭环; 关注/粉丝/收藏/申诉零数据不渲染) */}
          <section className="mt-8 flex gap-1 border-b border-[#1A1A1A]">
            {([
              { key: 'works', label: '作品' },
              { key: 'notices', label: '公告' },
              ...(isSelf ? [{ key: 'favorites', label: '收藏' }] : []),
              ...(profile.deleted ? [] : [
                { key: 'following', label: '关注' },
                { key: 'followers', label: '粉丝' },
              ]),
              ...(isSelf ? [{ key: 'appeals', label: '申诉' }] : []), // 1024 欢哥: 申诉置末位+品牌黄(#F5C518 与审核中徽章同源)
            ] as const).map((t) => (
              <button
                key={t.key}
                type="button"
                onClick={() => setTab(t.key as 'works' | 'notices' | 'favorites' | 'appeals' | 'following' | 'followers')}
                className={`relative px-4 py-2.5 text-[14px] transition-colors${t.key === 'appeals' ? ' ml-auto' : ''}`}
                style={{ color: t.key === 'appeals' ? '#F5C518' : (tab === t.key ? '#fff' : '#8A8A8A'), fontWeight: tab === t.key ? 600 : 400 }}
              >
                {t.label}
                {tab === t.key && <span className="absolute inset-x-3 -bottom-px h-0.5" style={{ background: '#00AAFF' }} />}
              </button>
            ))}
          </section>

          {/* tab body */}
          <section className="mt-6 min-h-[200px]">
            {tab === 'works' && (
              <div>
                {isSelf && userWorks.length > 0 && (
                  <div className="mb-3 flex justify-end">
                    <button type="button" onClick={() => router.push(`/profile/works?nickname=${encodeURIComponent(nickname)}`)}
                      className="rounded-[10px] border px-3 py-1.5 text-xs transition-colors hover:bg-white/5"
                      style={{ borderColor: '#2A2A2A', color: '#8A8A8A' }}>显示全部</button>
                  </div>
                )}
                {userWorks.length === 0 ? (
                  <p className="text-sm" style={{ color: '#8A8A8A' }}>暂无作品记录</p>
                ) : (
                  <div className="grid grid-cols-4 gap-3">
                    {userWorks.slice(0, 8).map((w: any) => {
                      const me = w.authors?.find((a: any) => a.user_id === currentUser?.id)
                      const isAnon = me?.is_anonymous === true
                      const canAnonymize = isSelf && !!me && !isAnon
                      const track: Track = {
                        id: String(w.id), title: w.title, author: w.author, type: w.type,
                        nature: w.nature, styles: w.styles || [], instruments: w.instruments || [],
                        plays: w.plays, likes: w.likes, comments: w.comments, duration: w.duration,
                        gradient: w.gradient, date: w.date, members: w.members || [],
                        coverImage: w.coverImage, mp3Url: w.audioReview === 'pending' ? '' : w.mp3Url, isLiked: w.isLiked ?? false,
                      }
                      return (
                        <TrackCard key={w.id} track={track} size="compact"
                          extraMenuItems={canAnonymize ? [{ label: "取消署名", danger: true, onClick: () => setAnonymizeTarget({ id: w.id, title: w.title }) }] : undefined}
                          badges={[
                            ...(isSelf && me && isAnon ? [{ text: "你已匿名", color: "#9A9A9A" }] : []),
                            // 1024 音频线: 审核中角标(公域已过滤, 能看到此卡的必是本人/署名乐手)+锁听(后端play 403兜底)
                            ...(w.audioReview === 'pending' ? [{ text: "音频审核中", color: "#F5C518" }] : []),
                          ]}
                        />
                      )
                    })}
                  </div>
                )}
              </div>
            )}

            {tab === 'notices' && (
              <div>
                {myNotices.length === 0 ? (
                  <p className="text-sm" style={{ color: '#8A8A8A' }}>暂无公告</p>
                ) : (
                  <div className="flex flex-col gap-2">
                    {myNotices.map((n) => {
                      const expired = !!n.expireAt && new Date(n.expireAt).getTime() < Date.now()
                      return (
                        // jamony 1018: 行改 div(内嵌删除按钮,button套button非法);状态文案补「发布中」+行内删除(欢哥口述,免点开卡片)
                        <div key={n.id} onClick={() => setNoticeDetail(n)}
                          className="flex cursor-pointer items-center gap-3 rounded-lg border px-4 py-3 text-left transition-colors hover:bg-white/5"
                          style={{ borderColor: '#1A1A1A', opacity: expired ? 0.5 : 1 }}>
                          <span className="h-2.5 w-2.5 flex-shrink-0 rounded-full" style={{ backgroundColor: NOTICE_TYPE_COLOR[n.type] }} />
                          <div className="min-w-0 flex-1">
                            <p className="truncate text-sm font-medium text-white">{n.title}</p>
                            <p className="text-xs" style={{ color: '#8A8A8A' }}>{NOTICE_TYPE_LABEL[n.type]} · {n.city} · {n.time}</p>
                          </div>
                          <span className="text-xs" style={{ color: expired ? '#FF5C5C' : '#BBEE00' }}>{expired ? '已过期' : '发布中'}</span>
                          <button onClick={(e) => { e.stopPropagation(); handleNoticeDelete(n) }}
                            className="rounded-md border border-[#2A2A2A] px-2 py-0.5 text-xs transition-colors hover:border-[#FF5C5C] hover:text-[#FF5C5C]"
                            style={{ color: '#9A9A9A' }}>删除</button>
                        </div>
                      )
                    })}
                  </div>
                )}
              </div>
            )}

            {tab === 'favorites' && isSelf && (
              <div className="flex flex-col gap-6">
                <div>
                  <h3 className="mb-3 text-[13px] text-[#8A8A8A]">收藏的公告</h3>
                  {myFavorites.length === 0 ? (
                    <p className="text-sm" style={{ color: '#8A8A8A' }}>暂无</p>
                  ) : (
                    <div className="flex flex-col gap-2">
                      {myFavorites.map((n) => {
                        const expired = !!n.expireAt && new Date(n.expireAt).getTime() < Date.now()
                        return (
                          <button key={n.id} onClick={() => setFavDetail(n)}
                            className="flex items-center gap-3 rounded-lg border px-4 py-3 text-left transition-colors hover:bg-white/5"
                            style={{ borderColor: '#1A1A1A', opacity: expired ? 0.5 : 1 }}>
                            <span className="h-2.5 w-2.5 flex-shrink-0 rounded-full" style={{ backgroundColor: NOTICE_TYPE_COLOR[n.type] }} />
                            <div className="min-w-0 flex-1">
                              <p className="truncate text-sm font-medium text-white">{n.title}</p>
                              <p className="text-xs" style={{ color: '#8A8A8A' }}>{NOTICE_TYPE_LABEL[n.type]} · {n.city} · {n.time}</p>
                              <p className="mt-0.5 flex items-center gap-1 text-xs" style={{ color: '#8A8A8A' }}>
                                <UserPopover nickname={n.author}><Avatar nickname={n.author} avatarUrl={n.authorAvatar} size={14} /></UserPopover>
                                <UserPopover nickname={n.author}>{n.author}</UserPopover>
                              </p>
                            </div>
                            {expired && <span className="text-xs" style={{ color: '#FF5C5C' }}>已过期</span>}
                          </button>
                        )
                      })}
                    </div>
                  )}
                </div>
                <div>
                  <h3 className="mb-3 text-[13px] text-[#8A8A8A]">收藏的作品</h3>
                  {myFavWorks.length === 0 ? (
                    <p className="text-sm" style={{ color: '#8A8A8A' }}>暂无</p>
                  ) : (
                    <div className="grid grid-cols-4 gap-3">
                      {myFavWorks.map((w: any) => {
                        const track: Track = {
                          id: String(w.id), title: w.title,
                          author: w.author_anonymous ? '匿名乐手' : (w.author_name || '未知'),
                          type: 'jam', nature: w.copyright_type === 'cover' ? 'cover' : 'original', styles: [], instruments: [],
                          plays: w.plays || 0, likes: w.likes || 0, comments: w.comments || 0,
                          duration: w.duration || '', gradient: w.cover_gradient || '',
                          date: w.created_at || '', members: [],
                          coverImage: w.cover_image_path ? w.cover_image_path.replace('/var/jamony/works', '/works') : '',
                          mp3Url: w.mp3_path ? w.mp3_path.replace('/var/jamony/works', '/works') : '',
                          isLiked: false,
                        }
                        return (
                          <TrackCard key={w.id} track={track} size="compact" />
                        )
                      })}
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* 1023 七件套④: 我的申诉——提交表单(受限/降级态)+状态机进度+驳回理由（仅本人可见）
                1024 欢哥定稿: 此处是申诉常设正门, 403/站内信文案均指路到这里, 不让用户绕道发布找入口 */}
            {tab === 'appeals' && isSelf && (
              <div className="flex flex-col gap-4">
                {(currentUser?.restriction === 'restricted' || currentUser?.restriction === 'demoted') ? (
                  <div>
                    <h3 className="mb-3 text-[13px]" style={{ color: '#8A8A8A' }}>提交申诉</h3>
                    {appealPunishment && new Date(appealPunishment.appeal_deadline).getTime() < Date.now() ? (
                      <p className="rounded-[10px] border px-4 py-3 text-sm" style={{ color: '#FF9A9A', borderColor: '#FF5C5C', background: 'rgba(255,92,92,0.05)' }}>
                        申诉期已过（处罚生效后{appealPunishment.appeal_days}天内可申诉）。
                      </p>
                    ) : (
                      <>
                        {appealPunishment && (
                          <p className="mb-3 text-xs leading-relaxed" style={{ color: '#F5C518' }}>
                            您的账号异常：{appealPunishment.restriction === 'restricted'
                              ? `发布功能被限制${appealUntilStr}`
                              : `因违规被降级为听众${appealUntilStr}`}。
                            申诉有效期至 {new Date(appealPunishment.appeal_deadline).getMonth() + 1}月{new Date(appealPunishment.appeal_deadline).getDate()}日。
                          </p>
                        )}
                        <AppealForm onSuccess={() => {
                          fetch('/api/my-appeals', { credentials: 'include' })
                            .then(r => r.json())
                            .then(d => { setMyAppeals(d.ok ? (d.appeals || []) : []); setAppealPunishment(d.punishment || null) })
                            .catch(() => {})
                        }} />
                      </>
                    )}
                  </div>
                ) : (
                  // 1024 欢哥: 正常态用户闲逛进来也给个明确交代, 不留空白
                  <p className="rounded-[10px] border px-4 py-3 text-sm" style={{ color: '#8A8A8A', borderColor: '#1A1A1A' }}>
                    您当前的账号状态不支持申诉。若账号受到处罚，可在此提交申诉。
                  </p>
                )}
                <div>
                  <h3 className="mb-3 text-[13px]" style={{ color: '#8A8A8A' }}>申诉记录</h3>
                  {myAppeals === null ? (
                    <p className="text-sm" style={{ color: '#8A8A8A' }}>加载中…</p>
                  ) : myAppeals.length === 0 ? (
                    <p className="text-sm" style={{ color: '#8A8A8A' }}>暂无申诉记录</p>
                  ) : (
                    <div className="flex flex-col gap-2">
                    {myAppeals.map((a) => (
                    <div key={a.id} className="rounded-[10px] border px-4 py-3" style={{ borderColor: '#1A1A1A' }}>
                      <div className="flex items-center justify-between">
                        <span className="rounded-md px-2.5 py-0.5 text-xs font-medium"
                          style={{
                            color: a.status === 'approved' ? '#7BE495' : a.status === 'rejected' ? '#FF5C5C' : '#F5C518',
                            background: a.status === 'approved' ? 'rgba(123,228,149,0.10)' : a.status === 'rejected' ? 'rgba(255,92,92,0.10)' : 'rgba(245,197,24,0.10)',
                          }}>
                          {a.status === 'approved' ? '已通过' : a.status === 'rejected' ? '已驳回' : '审核中'}
                        </span>
                        <span className="text-xs" style={{ color: '#8A8A8A' }}>
                          提交于 {new Date(a.created_at).toLocaleString('zh-CN')}
                          {a.has_screenshot ? ' · 含截图' : ''}
                        </span>
                      </div>
                      <p className="mt-2 text-sm leading-relaxed" style={{ color: '#C8C8C8' }}>{a.reason}</p>
                      {a.status === 'rejected' && a.reject_reason && (
                        <p className="mt-2 rounded-lg border-l-2 px-3 py-2 text-xs leading-relaxed"
                          style={{ color: '#FF9A9A', borderColor: '#FF5C5C', background: 'rgba(255,92,92,0.05)' }}>
                          驳回理由：{a.reject_reason}
                        </p>
                      )}
                      {a.status === 'approved' && (
                        <p className="mt-2 text-xs" style={{ color: '#7BE495' }}>处理时间 {new Date(a.handled_at).toLocaleString('zh-CN')}，相关限制已解除</p>
                      )}
                    </div>
                    ))}
                    </div>
                  )}
                </div>
              </div>
            )}

            {(tab === 'following' || tab === 'followers') && (
              <div>
                {followPrivateMsg ? (
                  <p className="flex h-32 items-center justify-center text-sm" style={{ color: '#8A8A8A' }}>{followPrivateMsg}</p>
                ) : (tab === 'following' ? followingList : followersList) === null ? (
                  <p className="text-sm" style={{ color: '#8A8A8A' }}>加载中...</p>
                ) : (tab === 'following' ? followingList : followersList)!.length === 0 ? (
                  <p className="text-sm" style={{ color: '#8A8A8A' }}>暂无</p>
                ) : (
                  <div className="flex flex-col gap-2">
                    {(tab === 'following' ? followingList : followersList)!.map((u: any) => (
                      <button key={u.id} onClick={() => router.push(`/profile?nickname=${encodeURIComponent(u.nickname)}`)}
                        className="flex items-center gap-3 rounded-lg border px-4 py-3 text-left transition-colors hover:bg-white/5"
                        style={{ borderColor: '#1A1A1A' }}>
                        <UserPopover nickname={u.nickname}><Avatar nickname={u.nickname} avatarUrl={u.avatar_url} size={36} /></UserPopover>
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-sm font-medium text-white"><UserPopover nickname={u.nickname}>{u.nickname}</UserPopover></p>
                          <p className="text-xs" style={{ color: '#8A8A8A' }}>{u.city}{u.instrument_category ? ` · ${u.instrument_category}` : ''}</p>
                        </div>
                        {currentUser?.id !== u.id && (
                          <FollowButton targetUserId={u.id} initialIsFollowing={!!u.is_following} onAfterToggle={refreshProfile} />
                        )}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}
          </section>
        </div>
      </main>
      {anonymizeTarget && (
        <AnonymizeDialog
          workId={anonymizeTarget.id}
          workTitle={anonymizeTarget.title}
          onClose={() => setAnonymizeTarget(null)}
          onDone={() => { setAnonymizeTarget(null); refreshWorks() }}
        />
      )}
      <NoticeDetailModal notice={noticeDetail} onClose={() => setNoticeDetail(null)} onEdit={handleNoticeEdit} onDelete={handleNoticeDelete} />
      <NoticeDetailModal notice={favDetail} onClose={() => setFavDetail(null)} />
      <PublishNoticeModal open={publishOpen} onClose={() => { setPublishOpen(false); setEditingNotice(null) }} onPublished={handleNoticePublished} initialNotice={editingNotice} />
      <PaywallModal open={paywallOpen} onClose={() => setPaywallOpen(false)} onPaid={refreshProfile} />
    </div>
  )
}
