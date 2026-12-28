"use client"

import { useState, useEffect } from "react"
import { useRouter } from "next/navigation"
import { Check, LogOut } from "lucide-react"
import { FilterSelect } from "@/components/jamony/filter-select"
import { useAuth } from "@/lib/auth-context"
import { useRoomSession } from "@/lib/room-session"
import { AvatarUpload } from "@/components/jamony/avatar-upload"
import { RegionPicker } from "@/components/jamony/region-picker"
import { splitRegion, isRegionComplete, joinRegion } from "@/lib/regions"
import { RebindDialog } from "@/components/jamony/rebind-dialog"
import { DeletionDialog } from "@/components/jamony/deletion-dialog"
import { useJamonyDialog } from "@/components/jamony/dialog"

const INSTRUMENTS = ["原声吉他", "电吉他", "贝斯", "打击乐器", "键盘乐器", "主唱", "弦乐", "管乐", "民乐", "其他", "听众"]

const CUSTOM_INSTRUMENT_PLACEHOLDER: Record<string, string> = {
  弦乐: "例如：小提琴、大提琴...",
  管乐: "例如：萨克斯、小号、电吹管",
  民乐: "例如：古筝、二胡、琵琶...",
  其他: "请输入你的乐器",
}

const STYLE_OPTIONS = ["摇滚", "民谣", "爵士", "布鲁斯", "放克", "雷鬼", "电子", "古典", "流行", "嘻哈", "R&B", "国风", "金属", "ACG", "Bossa Nova", "实验"]

const MAX_STYLES = 3

function Divider() {
  return <div className="my-7 h-px" style={{ background: "#1A1A1A" }} />
}

function SectionTitle({ children }: { children: React.ReactNode }) {
  return <h2 className="mb-4 text-base font-bold text-white">{children}</h2>
}

function FieldLabel({ children, hint }: { children: React.ReactNode; hint?: React.ReactNode }) { // 1229: hint 放宽为 ReactNode(生日栏要塞开关,纯文本调用点不受影响)
  return (
    <div className="mb-1.5 flex items-center justify-between">
      <label className="text-xs" style={{ color: "#9A9A9A" }}>{children}</label>
      {hint && <span className="text-xs" style={{ color: "#6A6A6A" }}>{hint}</span>}
    </div>
  )
}

const inputClass = "w-full rounded-[10px] border px-3 py-2.5 text-sm text-white placeholder:text-[#6A6A6A] outline-none transition-colors focus:border-[#9933FF]"

// 1129: 壳的关闭方式接口（electron/preload.js 暴露；仅 Windows 壳有——老壳/mac 取不到=不显示该开关）
// 1205 扩:缓存主权四桥(占用/清理/上限读写,Win+Mac 同款;老壳无=行不显示,3.2.17 起全量)
type ShellCloseAPI = {
  platform?: string
  getCloseBehavior?: () => Promise<boolean>
  setCloseBehavior?: (enabled: boolean) => Promise<boolean>
  getCacheSize?: () => Promise<number>
  clearCache?: () => Promise<boolean>
  getCacheCap?: () => Promise<number>
  setCacheCap?: (mb: number) => Promise<number>
}
const shellCloseAPI = () => (window as unknown as { jamonyAPI?: ShellCloseAPI }).jamonyAPI

// 1205 缓存池 11 档(欢哥定稿,网易云同款;与壳 main.js CACHE_CAP_OPTIONS_MB 同表)
const CACHE_CAPS_MB = [512, 1024, 2048, 3072, 4096, 5120, 6144, 7168, 8192, 9216, 10240]
const capLabel = (mb: number) => (mb >= 1024 ? `${Math.round(mb / 1024)}G` : `${mb}MB`)

export function SettingsPage() {
  const router = useRouter()
  const dialog = useJamonyDialog() // 1202: 昵称改动确认弹窗(品牌制式)
  const { user, loggedIn, ready, logout, updateUser, setShowLoginModal } = useAuth()
  const [saved, setSaved] = useState(false)
  const [saveError, setSaveError] = useState("")
  const [pwdError, setPwdError] = useState("")
  const [rebindOpen, setRebindOpen] = useState(false)
  const [deletionOpen, setDeletionOpen] = useState(false) // 1123 注销弹窗
  const [cancelLoading, setCancelLoading] = useState(false)
  const [nickname, setNickname] = useState("")
  // 1106欢哥令: 昵称1年1改(微信同款)——冷却中输入框禁编,标题右侧提示剩余天数
  const NICK_COOLDOWN_MS = 365 * 86400000
  const nickLastAt = user?.nicknameUpdatedAt ? new Date(user.nicknameUpdatedAt).getTime() : 0
  const nickLocked = nickLastAt > 0 && Date.now() - nickLastAt < NICK_COOLDOWN_MS
  const nickLockedDays = nickLocked ? Math.ceil((nickLastAt + NICK_COOLDOWN_MS - Date.now()) / 86400000) : 0
  // 1120 方案2': 房中锁昵称——票面绑昵称(room_members 铸票拷贝),房中改名后切合奏/强刷=票面旧×clientname新→铁闸 name-mismatch 踢出+换防旧票三连败锁死房外;拆雷=掐断「房中改名」引信,其余字段单拷贝天然安全照常可改
  const { session } = useRoomSession()
  const nickRoomLocked = session != null
  const nickDisabled = nickLocked || nickRoomLocked
  const [signature, setSignature] = useState("")
  const [regionL1, setRegionL1] = useState("") // 1105 地区改造: 两级(广东省|深圳市), 提交拼完整串
  const [regionL2, setRegionL2] = useState("")
  const [ipGuess, setIpGuess] = useState<{ l1: string; l2: string | null } | null>(null)
  const [instrument, setInstrument] = useState("原声吉他")
  const [customInstrument, setCustomInstrument] = useState("")
  const [styles, setStyles] = useState<string[]>([])
  const [email, setEmail] = useState("")
  const [emailSaved, setEmailSaved] = useState(false)
  const [oldPwd, setOldPwd] = useState("")
  const [newPwd, setNewPwd] = useState("")
  const [confirmPwd, setConfirmPwd] = useState("")
  const [pwdSaved, setPwdSaved] = useState(false)
  const [phoneTip, setPhoneTip] = useState(false)
  const [followListPrivate, setFollowListPrivate] = useState(false)
  const [followToggleErr, setFollowToggleErr] = useState(false) // 1229: 开关即时生效,失败短暂亮红(复用「网络错误」文案)
  const [birthdayVisible, setBirthdayVisible] = useState(false) // 1229 生日公开开关(他人可见,欢哥定稿)
  const [birthdayToggleErr, setBirthdayToggleErr] = useState(false)
  const [gender, setGender] = useState("")
  const [birthday, setBirthday] = useState("")
  // 1129 Win 关闭方式（欢哥定稿）: 开=点叉只收进系统托盘 / 关=点叉退出；存在本机, 不跟账号走
  const [shellWin, setShellWin] = useState(false)
  const [trayClose, setTrayClose] = useState(false)
  // 1205 缓存主权(欢哥定稿): 占用数字+一键清理+池上限 11 档推子(默认 1G,重启生效)
  const [shellCache, setShellCache] = useState(false)
  const [cacheBytes, setCacheBytes] = useState<number | null>(null)
  const [cacheCapIdx, setCacheCapIdx] = useState(1) // 默认 1G
  const [cacheCapSaved, setCacheCapSaved] = useState(false)
  const [cacheClearing, setCacheClearing] = useState(false)
  const [cacheCleared, setCacheCleared] = useState(false)

  useEffect(() => {
    const api = shellCloseAPI()
    if (api?.platform !== "win32" || !api.getCloseBehavior || !api.setCloseBehavior) return
    setShellWin(true)
    api.getCloseBehavior().then((v) => setTrayClose(!!v)).catch(() => {})
  }, [])

  useEffect(() => {
    const api = shellCloseAPI()
    if (!api?.getCacheSize || !api.clearCache || !api.getCacheCap || !api.setCacheCap) return
    setShellCache(true)
    api.getCacheSize().then((b) => setCacheSizeFresh(b)).catch(() => {})
    api.getCacheCap().then((mb) => { const i = CACHE_CAPS_MB.indexOf(mb); if (i >= 0) setCacheCapIdx(i) }).catch(() => {})
  }, [])

  const setCacheSizeFresh = (b: number) => setCacheBytes(typeof b === "number" && b >= 0 ? b : null)

  const handleClearCache = async () => {
    if (cacheClearing) return
    const api = shellCloseAPI()
    if (!api?.clearCache) return
    setCacheClearing(true); setCacheCleared(false)
    try {
      const ok = await api.clearCache()
      if (ok) { setCacheCleared(true); setCacheBytes(0); setTimeout(() => setCacheCleared(false), 3000) }
    } finally { setCacheClearing(false) }
  }

  const handleCapSlide = (idx: number) => {
    setCacheCapIdx(idx); setCacheCapSaved(false)
    const api = shellCloseAPI()
    api?.setCacheCap?.(CACHE_CAPS_MB[idx]).then(() => { setCacheCapSaved(true); setTimeout(() => setCacheCapSaved(false), 3000) }).catch(() => {})
  }

  useEffect(() => {
    if (!ready) return
    if (!loggedIn) {
      setShowLoginModal(true)
      return
    }
    setNickname(user?.nickname || "")
    setSignature(user?.signature || "")
    const [gl1, gl2] = splitRegion(user?.city || "") ?? ["", ""] // 旧格式(无空格)拆不了=置空(欢哥定稿不做兼容)
    setRegionL1(gl1)
    setRegionL2(gl2)
    // 1229 回填修复: 自定义乐器四类(弦乐/管乐/民乐/其他)——select 定在类别,自定义名回输入框;
    // 否则 select=乐器名。原版只回填 primaryInstrument,自定义名(如"三弦儿")不在选项集→select 掉占位
    // 「选择乐器」+输入框空,保存后/刷新后都显示未保存(实际库已存对,用户卡即新=欢哥实测)。
    const cat0 = user?.instrumentCategory || ""
    if (cat0 in CUSTOM_INSTRUMENT_PLACEHOLDER) {
      setInstrument(cat0)
      setCustomInstrument(user?.primaryInstrument || "")
    } else {
      setInstrument(user?.primaryInstrument || "原声吉他")
      setCustomInstrument("")
    }
    setStyles(user?.styles || [])
    setGender(user?.gender || "")
    setBirthday(user?.birthday || "")
    setBirthdayVisible(!!user?.birthdayVisible)
    // 1229: 两个隐私开关挂载现查同一端点(auth-context user 是登录快照,页面切换不重拉——生日开关曾因此回显旧值)
    if (user?.id) fetch(`/api/users/${user.id}`).then(r => r.json()).then(d => { if (d.ok) { setFollowListPrivate(!!d.user?.follow_list_private); setBirthdayVisible(!!d.user?.birthday_visible) } }).catch(() => {})
  }, [ready, loggedIn, user, setShowLoginModal])

  // 1105 地区改造: IP 猜你所在(ip2region 离线库, 内网/库外 available:false 静默不显示)
  useEffect(() => {
    fetch("/api/ip-location").then((r) => r.json()).then((d) => {
      if (d?.available) setIpGuess({ l1: d.l1, l2: d.l2 ?? null })
    }).catch(() => {})
  }, [])

  if (!ready) {
    return <div className="min-h-[60vh] bg-black text-white" />
  }

  if (!loggedIn || !user) {
    return <div className="min-h-[60vh] bg-black text-white" />
  }

  const showCustomInput = instrument in CUSTOM_INSTRUMENT_PLACEHOLDER
  const pwdMismatch = confirmPwd.length > 0 && newPwd !== confirmPwd
  // 1104批次2: undefined兜底true——localStorage老缓存无此字段, /api/me校验后全量替换自动纠正
  const hasPwd = user?.hasPassword ?? true

  const toggleStyle = (s: string) => {
    setStyles((prev) => {
      if (prev.includes(s)) return prev.filter((x) => x !== s)
      if (prev.length >= MAX_STYLES) return prev
      return [...prev, s]
    })
  }

  // 1229 欢哥定稿: 隐私开关=即时生效(生日公开/关注列表),与「保存修改」解耦——用户心智里开关就是立即的。
  // 乐观翻转→单独 PATCH 该字段→失败回滚+短暂亮红;不 updateUser(避免触发表单重灌踩掉未保存的编辑)
  const instantToggle = async (field: "birthdayVisible" | "followListPrivate", next: boolean, revert: () => void) => {
    try {
      const res = await fetch(`/api/users/${user.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ [field]: next }),
      })
      const data = await res.json()
      if (!data.ok) throw new Error()
    } catch {
      revert()
      const setErr = field === "birthdayVisible" ? setBirthdayToggleErr : setFollowToggleErr
      setErr(true); setTimeout(() => setErr(false), 3000)
    }
  }
  const toggleBirthdayVisible = () => {
    const next = !birthdayVisible
    setBirthdayVisible(next)
    instantToggle("birthdayVisible", next, () => setBirthdayVisible(!next))
  }
  const toggleFollowListPrivate = () => {
    const next = !followListPrivate
    setFollowListPrivate(next)
    instantToggle("followListPrivate", next, () => setFollowListPrivate(!next))
  }

  const handleSave = async () => {
    setSaveError("")
    // 1216 欢哥令: 先排重再弹1年1改确认窗——重名/jamony保留字直接打回并回退输入框,
    // 排重不通过不该让用户先走一遍「确认重操作」的仪式
    if (nickname.trim() !== (user?.nickname ?? "")) {
      try {
        const chk = await fetch(`/api/nickname-check?nickname=${encodeURIComponent(nickname.trim())}`)
        const cd = await chk.json()
        if (!cd.ok) {
          // 1216 欢哥令: 被拒升级为品牌弹窗(alert态按钮内置「知道了」), 不留按钮下文案
          await dialog.alert(cd.msg || "该昵称已被注册", { title: "修改昵称" })
          setNickname(user?.nickname ?? "")
          return
        }
      } catch {
        setSaveError("网络错误")
        return
      }
      // 1202 欢哥令: 昵称1年1改(微信同款)是重操作,直接保存用户容易没注意——
      // 排重通过才弹确认,「再想想」中止,「确认」才继续走保存链
      const ok = await dialog.confirm("昵称1年内只可修改1次，确认修改吗？", { title: "修改昵称", cancelText: "再想想" })
      if (!ok) return
    }
    const finalInstrument = showCustomInput ? customInstrument : instrument
    const cat = instrument
    // 1105 地区改造: 一级有二级时必须选到二级(直辖市一级即完成, 欢哥定稿)
    if (!isRegionComplete(regionL1, regionL2)) {
      setSaveError("地区请选择完整的省/地区 + 城市")
      return
    }
    const city = joinRegion(regionL1, regionL2) // 完整串/直辖市单值(白名单对齐)

    try {
      const res = await fetch(`/api/users/${user.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          nickname: nickname.trim(),
          signature,
          city,
          primaryInstrument: finalInstrument,
          instrumentCategory: cat,
          styles,
          gender,
          birthday,
        }),
      })
      const data = await res.json()
      if (!data.ok) {
        if (data.code === "NICKNAME_TAKEN") {
          // 1216 欢哥令: 昵称被拒(重名/保留字/竞态)弹窗告知+回退输入框, 不留按钮下文案
          await dialog.alert(data.msg || "该昵称已被注册", { title: "修改昵称" })
          setNickname(user?.nickname ?? "")
        } else {
          setSaveError(data.msg || "保存失败")
        }
        return
      }
      // 更新本地登录状态
      if (data.user) updateUser(data.user)
      setSaved(true)
      setTimeout(() => setSaved(false), 2000)
    } catch {
      setSaveError("网络错误")
    }
  }

  const handleChangePassword = async () => {
    // 1104批次2: 无密码号(短信注册)首设免旧密; 有密码号照旧必验旧
    if (pwdMismatch || !newPwd || (hasPwd && !oldPwd)) return
    setPwdError("")
    try {
      const res = await fetch(`/api/users/${user.id}/password`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ oldPassword: oldPwd, newPassword: newPwd }),
      })
      const data = await res.json()
      if (!data.ok) {
        setPwdError(data.msg || "修改失败")
        return
      }
      updateUser({ hasPassword: true }) // 1104批次2: 首设成功即时切换「修改密码」态
      setPwdSaved(true)
      setOldPwd("")
      setNewPwd("")
      setConfirmPwd("")
      setTimeout(() => setPwdSaved(false), 2000)
    } catch {
      setPwdError("网络错误")
    }
  }

  const handleLogout = () => {
    logout()
    router.push("/")
  }

  // 1129: 切换关闭方式（壳即时生效: 开=立即出现托盘图标, 关=立即移除）
  const toggleTrayClose = async () => {
    const api = shellCloseAPI()
    if (!api?.setCloseBehavior) return
    const next = !trayClose
    setTrayClose(next)
    try { setTrayClose(!!(await api.setCloseBehavior(next))) } catch { setTrayClose(!next) }
  }

  return (
    <div className="min-h-screen bg-black text-white">
      {/* 09-27 左栏常驻: 原 TopNav backLinks"返回个人主页"由壳层返回箭头承接 */}
      <div className="mx-auto max-w-3xl px-4 pb-28">
        <h1 className="mb-8 text-xl font-bold text-white">个人设置</h1>

        {/* ===== 编辑个人资料 ===== */}
        <SectionTitle>编辑个人资料</SectionTitle>

        {/* 头像 + 保存修改(1106欢哥令: 按钮上移到头像行居右,替1018居中版) */}
        <div className="flex items-center justify-between gap-4">
          <AvatarUpload />
          <button type="button" onClick={handleSave}
            className="flex h-10 shrink-0 items-center justify-center rounded-[10px] px-6 text-sm font-medium text-white transition-opacity hover:opacity-90"
            style={{ background: "linear-gradient(90deg, #9933FF, #FF33AA)" }}
          >
            {saved ? <span className="flex items-center gap-1.5"><Check className="h-4 w-4" />已保存</span> : "保存修改"}
          </button>
        </div>
        {saveError && <p className="mt-3 text-right text-xs" style={{ color: "#FF5C5C" }}>{saveError}</p>}

        <div className="mt-6 space-y-5">
          <div className="grid grid-cols-3 gap-4">
            <div>
              <FieldLabel hint={
                nickLocked ? `${nickLockedDays}天后可修改` : nickRoomLocked ? "退出房间后可修改" : "昵称1年内允许修改1次。"
              }>昵称</FieldLabel>
              <input type="text" className={`${inputClass} ${nickDisabled ? "cursor-no-drop opacity-50" : ""}`} maxLength={16} disabled={nickDisabled} style={{ background: "#141414", borderColor: "#2A2A2A" }} value={nickname} onChange={(e) => setNickname(e.target.value)} placeholder="给自己取个名字" />
            </div>
            <div>
              <FieldLabel>性别</FieldLabel>
              <FilterSelect variant="field" label="选择性别" value={gender} onChange={setGender} className="!py-2.5"
                options={[{ value: "", label: "未设置" }, { value: "male", label: "♂ 男" }, { value: "female", label: "♀ 女" }, { value: "secret", label: "保密" }]} />
            </div>
            <div>
              {/* 1229 生日公开开关(欢哥定稿文案「他人可见」): 静态标签+滑块,开=紫;即时生效不随保存修改 */}
              <FieldLabel hint={
                <span className="flex items-center gap-1.5">
                  <span>他人可见</span>
                  <button type="button" onClick={toggleBirthdayVisible}
                    className="relative h-5 w-9 shrink-0 rounded-full transition-colors"
                    style={{ background: birthdayVisible ? "#9933FF" : "#2A2A2A" }}
                    aria-pressed={birthdayVisible}>
                    <span className="absolute left-0.5 top-0.5 h-4 w-4 rounded-full bg-white transition-transform"
                      style={{ transform: birthdayVisible ? "translateX(16px)" : "translateX(0)" }} />
                  </button>
                </span>
              }>生日</FieldLabel>
              <input type="date" className={inputClass} style={{ background: "#141414", borderColor: "#2A2A2A" }} value={birthday} onChange={(e) => setBirthday(e.target.value)} />
              {birthdayToggleErr && <p className="mt-1 text-xs" style={{ color: "#FF5C5C" }}>网络错误</p>}
            </div>
          </div>
          <div>
            <FieldLabel hint={`${signature.length}/30`}>签名</FieldLabel>
            <input type="text" className={inputClass} style={{ background: "#141414", borderColor: "#2A2A2A" }} value={signature} onChange={(e) => setSignature(e.target.value)} placeholder="一句个性签名..." maxLength={30} />
          </div>
          <div>
            <FieldLabel>地区</FieldLabel>
            <RegionPicker l1={regionL1} l2={regionL2} onL1={setRegionL1} onL2={setRegionL2} guess={ipGuess} />
          </div>
          <div>
            <FieldLabel>主力乐器</FieldLabel>
            <FilterSelect variant="field" label="选择乐器" value={instrument} onChange={setInstrument}
              options={INSTRUMENTS.map((i) => ({ value: i, label: i }))} />
            {showCustomInput && (
              <input type="text" className={`${inputClass} mt-3`} style={{ background: "#141414", borderColor: "#2A2A2A" }} value={customInstrument} onChange={(e) => setCustomInstrument(e.target.value)} placeholder={CUSTOM_INSTRUMENT_PLACEHOLDER[instrument]} />
            )}
          </div>
          <div>
            <FieldLabel hint={`${styles.length}/${MAX_STYLES} · 最多3个`}>风格偏好</FieldLabel>
            <div className="flex flex-wrap gap-2">
              {STYLE_OPTIONS.map((s) => {
                const active = styles.includes(s)
                const disabled = !active && styles.length >= MAX_STYLES
                return (
                  <button key={s} type="button" onClick={() => toggleStyle(s)} disabled={disabled}
                    className={`rounded-md border px-3 py-1.5 text-xs transition-colors ${active ? "border-transparent" : disabled ? "cursor-no-drop" : "hover:border-[#3A3A3A] hover:text-white"}`}
                    style={active ? { color: "#00AAFF", backgroundColor: "rgba(0,170,255,0.12)" } : { borderColor: "#2A2A2A", color: disabled ? "#5A5A5A" : "#B0B0B0" }}
                  >{s}</button>
                )
              })}
            </div>
          </div>
        </div>

        {/* 隐私：关注/粉丝列表 */}
        <div className="mt-7 flex items-center justify-between rounded-[10px] border border-[#1A1A1A] bg-[#0D0D0D] px-4 py-3.5">
          <div className="pr-3">
            <div className="text-sm text-white">关注/粉丝列表仅自己可见</div>
            <div className="mt-0.5 text-xs" style={{ color: "#6A6A6A" }}>开启后，其他用户无法查看你的关注和粉丝列表</div>
            {followToggleErr && <div className="mt-1 text-xs" style={{ color: "#FF5C5C" }}>网络错误</div>}
          </div>
          {/* 1229: 即时生效(欢哥令),不再等「保存修改」 */}
          <button type="button" onClick={toggleFollowListPrivate}
            className="relative h-6 w-11 shrink-0 rounded-full transition-colors"
            style={{ background: followListPrivate ? "#9933FF" : "#2A2A2A" }}
            aria-pressed={followListPrivate}>
            <span className="absolute left-0.5 top-0.5 h-5 w-5 rounded-full bg-white transition-transform"
              style={{ transform: followListPrivate ? "translateX(20px)" : "translateX(0)" }} />
          </button>
        </div>

        <Divider />

        {/* ===== 账号安全 ===== */}
        <SectionTitle>账号安全</SectionTitle>
        <div className="space-y-5">
          <div>
            <FieldLabel>手机号</FieldLabel>
            <div className="flex items-center justify-between rounded-[10px] border px-3 py-2.5" style={{ borderColor: "#2A2A2A", background: "#141414" }}>
              {user.phoneMasked ? (
                <>
                  <span className="text-sm text-white">{user.phoneMasked}</span>
                  <button type="button" onClick={() => setRebindOpen(true)}
                    className="shrink-0 rounded-lg border px-3 py-1.5 text-xs transition-colors hover:border-[#3A3A3A] hover:text-white"
                    style={{ borderColor: "#2A2A2A", color: "#B0B0B0" }}>
                    更换
                  </button>
                </>
              ) : (
                <>
                  <span className="text-sm" style={{ color: "#B0B0B0" }}>未绑定</span>
                  <div className="relative">
                    <button type="button" onClick={() => { setPhoneTip(true); setTimeout(() => setPhoneTip(false), 2000) }}
                      className="cursor-no-drop rounded-lg border px-3 py-1.5 text-xs" style={{ borderColor: "#2A2A2A", color: "#6A6A6A" }}>
                      绑定手机号
                    </button>
                    {phoneTip && (
                      <span className="absolute -top-8 right-0 whitespace-nowrap rounded-lg px-2.5 py-1 text-xs shadow-lg" style={{ background: "#0D0D0D", color: "#B0B0B0", boxShadow: "0 0 0 1px #2A2A2A" }}>
                        暂未开放
                      </span>
                    )}
                  </div>
                </>
              )}
            </div>
            <p className="mt-1.5 text-xs" style={{ color: "#6A6A6A" }}>
              {user.phoneMasked ? "手机号已验证，可用于登录和找回密码。" : "绑定手机号功能即将开放。"}
            </p>
          </div>
          <div>
            <FieldLabel hint="选填">邮箱</FieldLabel>
            <div className="flex gap-2">
              <input type="email" className={inputClass} style={{ background: "#141414", borderColor: "#2A2A2A" }} value={email} onChange={(e) => setEmail(e.target.value)} placeholder="example@email.com" />
              <button type="button" onClick={async () => { await fetch(`/api/users/${user.id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email }) }); setEmailSaved(true); setTimeout(() => setEmailSaved(false), 2000) }}
                className="shrink-0 rounded-[10px] border px-4 text-sm transition-colors hover:border-[#3A3A3A] hover:text-white" style={{ borderColor: "#2A2A2A", color: "#B0B0B0" }}>
                {emailSaved ? "已保存" : "保存"}
              </button>
            </div>
          </div>
        </div>

        <Divider />

        {/* 1106欢哥令: 改密按钮上移到标题行居右,替1018居中版 */}
        <div className="mb-4 flex items-center justify-between">
          <h3 className="text-sm font-semibold" style={{ color: "#B0B0B0" }}>{hasPwd ? "修改密码" : "设置密码"}</h3>
          <button type="button" disabled={pwdMismatch || newPwd.length === 0}
            onClick={handleChangePassword}
            className="flex h-9 shrink-0 items-center gap-1.5 rounded-[10px] px-4 text-sm font-medium text-white transition-opacity hover:opacity-90 disabled:cursor-no-drop disabled:opacity-40"
            style={{ background: "#FF33AA" }}>
            {pwdSaved ? <><Check className="h-4 w-4" />{hasPwd ? "已修改" : "已设置"}</> : hasPwd ? "修改密码" : "设置密码"}
          </button>
        </div>
        <div className="space-y-4">
          {hasPwd && <div><FieldLabel>旧密码</FieldLabel><input type="password" className={inputClass} style={{ background: "#141414", borderColor: "#2A2A2A" }} value={oldPwd} onChange={(e) => setOldPwd(e.target.value)} placeholder="请输入当前密码" /></div>}
          <div><FieldLabel>新密码</FieldLabel><input type="password" className={inputClass} style={{ background: "#141414", borderColor: "#2A2A2A" }} value={newPwd} onChange={(e) => setNewPwd(e.target.value)} placeholder="设置新密码" /></div>
          <div>
            <FieldLabel>确认新密码</FieldLabel>
            <input type="password" className={`${inputClass} ${pwdMismatch ? "!border-[#FF5C5C]" : ""}`} style={{ background: "#141414", borderColor: pwdMismatch ? "#FF5C5C" : "#2A2A2A" }} value={confirmPwd} onChange={(e) => setConfirmPwd(e.target.value)} placeholder="再次输入新密码" />
            {pwdMismatch && <p className="mt-1.5 text-xs" style={{ color: "#FF5C5C" }}>两次输入的密码不一致</p>}
            {pwdError && <p className="mt-1.5 text-xs" style={{ color: "#FF5C5C" }}>{pwdError}</p>}
          </div>
        </div>

        <Divider />

        {(shellCache || shellWin) && (
          <>
            {/* ===== jamony 设置(1205 起常显 Win+Mac;欢哥令列于账号管理之上): 缓存主权两行 + Win 托盘开关 ===== */}
            <SectionTitle>jamony 设置</SectionTitle>
            {shellCache && (
              <>
                {/* 1205 缓存占用+一键清理(欢哥定稿:数字显示+按钮;清理后内容重听走网络重拉) */}
                <div className="flex items-center justify-between rounded-[10px] border border-[#1A1A1A] bg-[#0D0D0D] px-4 py-3.5">
                  <div className="pr-3">
                    <div className="text-sm text-white">缓存占用 {cacheBytes === null ? "…" : `${(cacheBytes / 1024 / 1024).toFixed(0)} MB`}</div>
                    <div className="mt-0.5 text-xs" style={{ color: "#6A6A6A" }}>清理后重听的作品与分轨将从网络重新加载。</div>
                  </div>
                  <button type="button" onClick={handleClearCache} disabled={cacheClearing}
                    className="shrink-0 rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors hover:border-[#3A3A3A] hover:bg-white/5 hover:text-white disabled:opacity-50"
                    style={{ borderColor: "#2A2A2A", color: "#B0B0B0" }}>
                    {cacheClearing ? "清理中…" : cacheCleared ? "已清理" : "清理缓存"}
                  </button>
                </div>
                {/* 1205 缓存池推子(欢哥定稿:11档512MB~10G/槽左→右递增/左起紫色填充/圆推子/右侧当前值/默认1G) */}
                <div className="mt-3 rounded-[10px] border border-[#1A1A1A] bg-[#0D0D0D] px-4 py-3.5">
                  <div className="flex items-center justify-between">
                    <div className="text-sm text-white">设置缓存池</div>
                    <div className="text-sm font-bold" style={{ color: "#9933FF" }}>
                      {capLabel(CACHE_CAPS_MB[cacheCapIdx])}{cacheCapSaved ? " · 已保存" : ""}
                    </div>
                  </div>
                  <input
                    type="range" min={0} max={CACHE_CAPS_MB.length - 1} step={1} value={cacheCapIdx}
                    onChange={(e) => handleCapSlide(Number(e.target.value))}
                    aria-label="设置缓存池"
                    className="jamony-range-thumb mt-3 h-1.5 w-full cursor-pointer appearance-none rounded-full outline-none"
                    style={{ background: `linear-gradient(to right, #9933FF 0%, #9933FF ${(cacheCapIdx / (CACHE_CAPS_MB.length - 1)) * 100}%, #2A2A2A ${(cacheCapIdx / (CACHE_CAPS_MB.length - 1)) * 100}%, #2A2A2A 100%)` }}
                  />
                  <div className="mt-2 flex justify-between text-[10px]" style={{ color: "#6A6A6A" }}>
                    <span>512MB</span><span>10G</span>
                  </div>
                  <div className="mt-1.5 text-xs" style={{ color: "#6A6A6A" }}>调整后重启 jamony 生效；缓存满时自动淘汰最久未访问的内容。</div>
                </div>
              </>
            )}
            {shellWin && (
              <div className={shellCache ? "mt-3" : ""}>
                <div className="flex items-center justify-between rounded-[10px] border border-[#1A1A1A] bg-[#0D0D0D] px-4 py-3.5">
                  <div className="pr-3">
                    <div className="text-sm text-white">关闭jamony窗口时最小化到系统托盘</div>
                    <div className="mt-0.5 text-xs" style={{ color: "#6A6A6A" }}>如不开启，关闭jamony窗口将退出jamony。</div>
                  </div>
                  <button type="button" onClick={toggleTrayClose}
                    className="relative h-6 w-11 shrink-0 rounded-full transition-colors"
                    style={{ background: trayClose ? "#9933FF" : "#2A2A2A" }}
                    aria-pressed={trayClose}>
                    <span className="absolute left-0.5 top-0.5 h-5 w-5 rounded-full bg-white transition-transform"
                      style={{ transform: trayClose ? "translateX(20px)" : "translateX(0)" }} />
                  </button>
                </div>
              </div>
            )}
          </>
        )}

        <Divider />

        {/* ===== 1123 注销账号(危险区) ===== 冷静期中=剩余天数+撤销; 正常=注销入口(1123欢哥: 居退出登录之前,退出压尾) */}
        <SectionTitle>账号管理</SectionTitle>
        {user.deletionRequestedAt ? (
          <div className="flex items-center justify-between rounded-[10px] border px-3 py-2.5" style={{ borderColor: "#FF33AA/40", background: "rgba(255,51,170,0.05)" }}>
            <div className="text-sm">
              <span style={{ color: "#FF33AA" }}>注销冷静期中</span>
              <span className="ml-2 text-xs" style={{ color: "#B0B0B0" }}>
                剩余 {Math.max(0, 15 - Math.floor((Date.now() - new Date(user.deletionRequestedAt).getTime()) / 86400000))} 天 · 登录即自动撤销
              </span>
            </div>
            <button type="button" disabled={cancelLoading}
              onClick={async () => {
                setCancelLoading(true)
                try {
                  const res = await fetch("/api/deletion/cancel", { method: "POST", headers: { "Content-Type": "application/json" } })
                  const data = await res.json()
                  if (data.ok) { updateUser({ deletionRequestedAt: null }) }
                } catch { /* 网络错误静默, 按钮态自恢复 */ }
                setCancelLoading(false)
              }}
              className="shrink-0 rounded-lg border px-3 py-1.5 text-xs transition-colors hover:border-[#3A3A3A] hover:bg-white/5 hover:text-white disabled:opacity-50"
              style={{ borderColor: "#2A2A2A", color: "#B0B0B0" }}>
              {cancelLoading ? "撤销中..." : "撤销注销"}
            </button>
          </div>
        ) : (
          <div className="flex items-center justify-between rounded-[10px] border px-3 py-2.5" style={{ borderColor: "#2A2A2A", background: "#141414" }}>
            <span className="text-sm" style={{ color: "#B0B0B0" }}>注销后账号进入15天冷静期，期内可撤销</span>
            <button type="button" onClick={() => setDeletionOpen(true)}
              className="shrink-0 rounded-lg border px-3 py-1.5 text-xs transition-colors hover:border-[#FF5C5C]/40 hover:bg-[#FF5C5C]/5"
              style={{ borderColor: "#2A2A2A", color: "#FF5C5C" }}>
              注销账号
            </button>
          </div>
        )}

        <Divider />

        <div className="flex justify-center pt-2">
          <button type="button" onClick={handleLogout}
            className="flex items-center gap-2 rounded-[10px] border px-5 py-2.5 text-sm transition-colors hover:border-[#FF5C5C]/40 hover:bg-[#FF5C5C]/5" style={{ borderColor: "#2A2A2A", color: "#FF5C5C" }}>
            <LogOut className="h-4 w-4" />退出登录
          </button>
        </div>

        {/* 1122 换绑手机号(双码流): 成功后 updateUser 即时切脱敏号显示 */}
        <RebindDialog
          open={rebindOpen}
          phoneMasked={user.phoneMasked || ""}
          onClose={() => setRebindOpen(false)}
          onSuccess={(newMasked) => { updateUser({ phoneMasked: newMasked }); setRebindOpen(false) }}
        />

        {/* 1123 注销账号: 提交成功后 updateUser 即时切冷静期态 */}
        <DeletionDialog
          open={deletionOpen}
          phoneMasked={user.phoneMasked || ""}
          onClose={() => setDeletionOpen(false)}
          onSuccess={(requestedAt) => { updateUser({ deletionRequestedAt: requestedAt }); setDeletionOpen(false) }}
        />
      </div>
    </div>
  )
}
