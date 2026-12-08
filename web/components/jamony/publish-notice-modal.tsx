"use client"

import { useEffect, useRef, useState } from "react"
import { useRouter } from "next/navigation"
import { X, ImagePlus, Megaphone, Loader2 } from "lucide-react"
import { FilterSelect } from "@/components/jamony/filter-select"
import {
  type Notice,
  type NoticeType,
  NOTICE_TYPES,
  NOTICE_TYPE_LABEL,
  NOTICE_TYPE_COLOR,
  BG_COUNT,
  NOTICE_CATEGORIES,
  STYLE_OPTIONS,
} from "@/lib/jamony-data"
import { useAuth } from "@/lib/auth-context"
import { RegionPicker } from "@/components/jamony/region-picker"
import { splitRegion, isRegionComplete, joinRegion } from "@/lib/regions"
import { useRestrictedDialog } from "@/components/jamony/restricted-dialog"
import { PaywallModal } from "@/components/jamony/paywall-modal"
import { mapNotice } from "@/lib/notice-mappers"

const LEVEL_OPTIONS = ["不限", "新手", "进阶", "熟练", "老炮", "大神"]

type PublishNoticeModalProps = {
  open: boolean
  onClose: () => void
  onPublished: (notice: Notice) => void
  initialNotice?: Notice | null  // 有值=编辑模式
}

export function PublishNoticeModal({ open, onClose, onPublished, initialNotice }: PublishNoticeModalProps) {
  const { user } = useAuth()
  const router = useRouter()
  const { openRestricted } = useRestrictedDialog()
  const isEdit = !!initialNotice

  const [type, setType] = useState<NoticeType | null>(null)
  const [category, setCategory] = useState<string>("")
  const [title, setTitle] = useState("")
  const [body, setBody] = useState("")
  const [regionL1, setRegionL1] = useState("") // 1105 地区改造: 两级(与设置页同一套)
  const [regionL2, setRegionL2] = useState("")
  const [style, setStyle] = useState("")
  const [jamTime, setJamTime] = useState("")
  const [level, setLevel] = useState("不限")
  const [neededCount, setNeededCount] = useState("")
  const [imageFile, setImageFile] = useState<File | null>(null)
  const [imagePreview, setImagePreview] = useState<string | null>(null)
  const [imageRemoved, setImageRemoved] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)
  const [limitTip, setLimitTip] = useState<string | null>(null)
  // 1208 付费·场2: 月额度用尽被拦 → 付费页(reason=⑤文案显示在标题下)
  const [paywallOpen, setPaywallOpen] = useState(false)
  const [paywallReason, setPaywallReason] = useState("")
  const fileInputRef = useRef<HTMLInputElement>(null)
  // 1023 遮罩拖出误关判例（notice-detail-modal 同款范式）：按下+松开都在遮罩上才关。
  // ⚠️ useRef 必须在下方 if(!open) return null 之前——hook 放早退后=open 翻转时
  // hook 数量突变 → React 卸载整树（#310，1031 晚本人刚在 publish-work-modal 犯过同款）
  const downOnOverlay = useRef(false)

  // 打开时：编辑模式预填，否则重置
  useEffect(() => {
    if (!open) return
    document.body.style.overflow = "hidden"
    if (initialNotice) {
      setType(initialNotice.type)
      setCategory(initialNotice.category || "")
      setTitle(initialNotice.title)
      setBody(initialNotice.body)
      // 1105 地区改造: 编辑回填拆两级; 旧格式(「北京」/「线上」无空格)拆不了=置空重选(欢哥定稿不做兼容)
      const [el1, el2] = splitRegion(initialNotice.city === "其他" ? "" : initialNotice.city) ?? ["", ""]
      setRegionL1(el1)
      setRegionL2(el2)
      setStyle(initialNotice.style === "未分类" ? "" : initialNotice.style)
      setJamTime(initialNotice.jamTime || "")
      setLevel(initialNotice.level || "不限")
      setNeededCount(initialNotice.neededCount ? String(initialNotice.neededCount) : "")
      setImageFile(null)
      setImagePreview(initialNotice.imageUrl || null)
      setImageRemoved(false)
    } else {
      reset()
    }
    setError(null)
    return () => { document.body.style.overflow = "" }
  }, [open, initialNotice])

  if (!open) return null

  const reset = () => {
    setType(null); setCategory(""); setTitle(""); setBody(""); setRegionL1(""); setRegionL2(""); setStyle("")
    setJamTime(""); setLevel("不限"); setNeededCount("")
    setImageFile(null); setImagePreview(null); setImageRemoved(false); setError(null)
  }

  const handleClose = () => { reset(); onClose() }

  const handleFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return
    setImageFile(file)
    setImagePreview(URL.createObjectURL(file))
    setImageRemoved(false)
  }

  const removeImage = () => {
    setImageFile(null)
    setImagePreview(null)
    setImageRemoved(true)
    if (fileInputRef.current) fileInputRef.current.value = ""
  }

  const handleSubmit = async () => {
    if (!type) { setError("请选择公告类型"); return }
    if (!title.trim()) { setError("请填写标题"); return }
    if (!body.trim()) { setError("请填写正文"); return }
    if (type === "offline" && !category) { setError("请选择公告分类"); return }
    if (!user) { setError("请先登录"); return }

    setSubmitting(true)
    setError(null)
    try {
      // 1) 上传图片（若有新选）
      let imageUrl = isEdit ? (imageRemoved ? null : (initialNotice?.imageUrl || null)) : null
      if (imageFile) {
        const fd = new FormData()
        fd.append("image", imageFile, imageFile.name)
        const upRes = await fetch("/api/notices/upload-image", { method: "POST", body: fd, credentials: "include" })
        const upData = await upRes.json()
        if (!upData.ok) { setError(upData.msg || "图片上传失败"); setSubmitting(false); return }
        imageUrl = upData.imageUrl
      }

      // 2) POST 新建 / PATCH 编辑
      // 1105 地区改造: 一级有二级时必须选到二级(直辖市一级即完成); 存储串与白名单同一套, 空落「其他」
      if (!isRegionComplete(regionL1, regionL2)) {
        setSubmitting(false)
        setError("地区请选择完整的省/地区 + 城市")
        return
      }
      const payload: any = {
        type,
        title: title.trim(),
        body: body.trim(),
        city: joinRegion(regionL1, regionL2) || "其他",
        style: style.trim() || "未分类",
        image_url: imageUrl,
      }
      if (type === "offline") payload.category = category
      if (type === "online") {
        payload.jam_time = jamTime.trim() || null
        payload.level = level
        payload.needed_count = neededCount ? parseInt(neededCount) : null
      }
      const url = isEdit ? `/api/notices/${initialNotice!.id}` : "/api/notices"
      const method = isEdit ? "PATCH" : "POST"
      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
        credentials: "include",
      })
      const data = await res.json()
      if (!data.ok) {
        // 1023 七件套②: 限发 403 → 受限专用 Dialog（文案+申诉入口），不走普通红字
        if (data.code === "RESTRICTED") {
          setSubmitting(false)
          openRestricted(data.msg)
          return
        }
        // 1208 付费·场2 B门: 免费月额度用尽 → 付费页(reason=服务端⑤文案)
        if (data.code === "PLAN_REQUIRED") {
          setSubmitting(false)
          setPaywallReason(data.msg || "")
          setPaywallOpen(true)
          return
        }
        // 限频（msg 含"活跃"）→ 弹窗提醒引导去公告牌；其他错误 → 红字
        if (data.msg && data.msg.includes("活跃")) setLimitTip(data.msg)
        else setError(data.msg || "发布失败")
        setSubmitting(false); return
      }

      onPublished(mapNotice(data.notice))
      reset()
      onClose()
    } catch {
      setError("网络错误")
    } finally {
      setSubmitting(false)
    }
  }

  // （downOnOverlay 声明已上移至全部 hook 区——见文件上方 ⚠️ 注释）

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
      style={{ backgroundColor: "rgba(0,0,0,0.6)" }}
      onMouseDown={(e) => { downOnOverlay.current = e.target === e.currentTarget }}
      onClick={(e) => { if (e.target === e.currentTarget && downOnOverlay.current) handleClose() }}
    >
      <div
        className="jamony-modal-enter w-full max-w-lg max-h-[90vh] overflow-y-auto rounded-2xl border p-6"
        style={{ backgroundColor: "#0D0D0D", borderColor: "#1A1A1A" }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-6 flex items-center justify-between">
          <h2 className="flex items-center gap-2 text-lg font-bold text-white">
            <Megaphone className="h-5 w-5" style={{ color: "#9933FF" }} />
            {isEdit ? "编辑公告" : "发布公告"}
          </h2>
          <button onClick={handleClose} className="rounded-md p-1 text-[#8A8A8A] transition-colors hover:bg-[#1A1A1A] hover:text-white" aria-label="关闭">
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="flex flex-col gap-5">
          {/* 公告类型 */}
          <div>
            <label className="mb-2 block text-sm font-medium text-white">公告类型 <span style={{ color: "#FF33AA" }}>*</span></label>
            <div className="grid grid-cols-2 gap-2">
              {NOTICE_TYPES.map((t) => {
                const active = type === t
                return (
                  <button
                    key={t} type="button" onClick={() => !isEdit && setType(t)} disabled={isEdit}
                    className="flex items-center gap-2 rounded-lg border px-3 py-2 text-sm transition-colors disabled:cursor-not-allowed"
                    style={{ borderColor: active ? NOTICE_TYPE_COLOR[t] : "#2A2A2A", backgroundColor: active ? `${NOTICE_TYPE_COLOR[t]}1A` : "transparent", color: active ? "#fff" : "#8A8A8A", opacity: isEdit && !active ? 0.4 : 1 }}
                  >
                    <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: NOTICE_TYPE_COLOR[t] }} />
                    {NOTICE_TYPE_LABEL[t]}
                  </button>
                )
              })}
            </div>
          </div>

          {/* 线下：分类菜单 */}
          {type === "offline" && (
            <div>
              <label className="mb-2 block text-sm font-medium text-white">分类 <span style={{ color: "#FF33AA" }}>*</span></label>
              <div className="grid grid-cols-4 gap-2">
                {NOTICE_CATEGORIES.map((c) => {
                  const active = category === c
                  return (
                    <button key={c} type="button" onClick={() => setCategory(c)}
                      className="rounded-lg border px-2 py-2 text-xs transition-colors"
                      style={{ borderColor: active ? "#9933FF" : "#2A2A2A", backgroundColor: active ? "rgba(153,51,255,0.15)" : "transparent", color: active ? "#fff" : "#8A8A8A" }}
                    >{c}</button>
                  )
                })}
              </div>
            </div>
          )}

          {/* 线上：模板字段 */}
          {type === "online" && (
            <div className="flex flex-col gap-3 rounded-lg border p-3" style={{ borderColor: "#2A2A2A", backgroundColor: "#141414" }}>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1.5 block text-xs font-medium" style={{ color: "#8A8A8A" }}>时间</label>
                  <input type="datetime-local" value={jamTime} onChange={(e) => setJamTime(e.target.value)}
                    className="jamony-input w-full rounded-lg border px-3 py-2 text-sm text-white outline-none"
                    style={{ backgroundColor: "#0D0D0D", borderColor: "#2A2A2A", colorScheme: "dark" }} />
                </div>
                <div>
                  <label className="mb-1.5 block text-xs font-medium" style={{ color: "#8A8A8A" }}>房间人数</label>
                  <FilterSelect variant="field" label="选择人数" value={neededCount} onChange={setNeededCount}
                    options={[1, 2, 3, 4, 5, 6, 7, 8].map((n) => ({ value: String(n), label: `${n} 人${n === 1 ? "（独奏）" : ""}` }))} />
                </div>
              </div>
              <div>
                <label className="mb-1.5 block text-xs font-medium" style={{ color: "#8A8A8A" }}>水平</label>
                <FilterSelect variant="field" label="水平" value={level} onChange={setLevel}
                  options={LEVEL_OPTIONS.map((o) => ({ value: o, label: o }))} />
              </div>
            </div>
          )}

          {/* 标题 */}
          <div>
            <label className="mb-2 block text-sm font-medium text-white">标题 <span style={{ color: "#FF33AA" }}>*</span></label>
            <input type="text" value={title} maxLength={20} onChange={(e) => setTitle(e.target.value)} placeholder="给你的公告起个名字"
              className="jamony-input w-full rounded-lg border px-3 py-2 text-sm text-white outline-none placeholder:text-[#5A5A5A]"
              style={{ backgroundColor: "#141414", borderColor: "#2A2A2A" }} />
            {title.length >= 20 && <p className="mt-1 text-[11px]" style={{ color: "#FF9A9A" }}>公告标题最多 20 字（已到上限）</p>}
          </div>

          {/* 正文 */}
          <div>
            <label className="mb-2 block text-sm font-medium text-white">
              {type === "online" ? "简短说明" : "正文"} <span style={{ color: "#FF33AA" }}>*</span>
            </label>
            <textarea value={body} rows={4} maxLength={400} onChange={(e) => setBody(e.target.value)}
              placeholder={type === "online" ? "简单说说想玩什么、氛围如何..." : "详细描述你的公告内容..."}
              className="jamony-input w-full resize-none rounded-lg border px-3 py-2 text-sm text-white outline-none placeholder:text-[#5A5A5A]"
              style={{ backgroundColor: "#141414", borderColor: "#2A2A2A" }} />
            {body.length >= 400 && <p className="mt-1 text-[11px]" style={{ color: "#FF9A9A" }}>公告正文最多 400 字（已到上限）</p>}
          </div>

          {/* 地区 + 风格 (1105 地区改造: 两级选择器一行两级, 风格独占一行) */}
          <div>
            <label className="mb-2 block text-sm font-medium text-white">地区</label>
            <RegionPicker l1={regionL1} l2={regionL2} onL1={setRegionL1} onL2={setRegionL2} />
          </div>
          <div>
            <label className="mb-2 block text-sm font-medium text-white">风格</label>
            <FilterSelect variant="field" label="选择风格" value={style} onChange={setStyle}
              options={STYLE_OPTIONS.map((s) => ({ value: s, label: s }))} />
          </div>

          {/* 上传图片 */}
          <div>
            <label className="mb-2 block text-sm font-medium text-white">上传图片（选填）</label>
            <input ref={fileInputRef} type="file" accept="image/*" className="hidden" onChange={handleFile} />
            {imagePreview ? (
              <div className="flex items-center gap-3">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={imagePreview} alt="预览" className="h-16 w-16 rounded-lg object-cover" />
                <div className="flex flex-col gap-1">
                  <span className="max-w-[200px] truncate text-xs text-[#8A8A8A]">{imageFile ? imageFile.name : "已有图片"}</span>
                  <button type="button" onClick={removeImage} className="self-start text-xs text-[#FF33AA] hover:underline">移除</button>
                </div>
              </div>
            ) : (
              <button type="button" onClick={() => fileInputRef.current?.click()}
                className="flex items-center gap-2 rounded-lg border px-4 py-2 text-sm text-[#8A8A8A] transition-colors hover:text-white"
                style={{ borderColor: "#2A2A2A", backgroundColor: "#141414" }}>
                <ImagePlus className="h-4 w-4" />选择图片
              </button>
            )}
          </div>

          {error && <p className="text-sm" style={{ color: "#FF33AA" }}>{error}</p>}

          {/* 按钮 */}
          <div className="mt-2 flex items-center justify-end gap-3">
            <button type="button" onClick={handleClose} disabled={submitting}
              className="rounded-lg border px-5 py-2 text-sm text-[#8A8A8A] transition-colors hover:text-white disabled:opacity-50"
              style={{ borderColor: "#2A2A2A" }}>取消</button>
            <button type="button" onClick={handleSubmit} disabled={submitting}
              className="flex items-center gap-2 rounded-lg px-5 py-2 text-sm font-semibold text-white transition-opacity hover:opacity-90 disabled:opacity-60"
              style={{ background: "linear-gradient(90deg, #9933FF, #FF33AA)" }}>
              {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
              {isEdit ? "保存修改" : "发布公告"}
            </button>
          </div>
        </div>
      </div>

      {/* 限频提醒弹窗 */}
      {limitTip && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center p-6" style={{ background: "rgba(0,0,0,0.6)" }} onClick={() => setLimitTip(null)}>
          <div className="w-full max-w-sm rounded-2xl border p-5" style={{ background: "#0D0D0D", borderColor: "#1A1A1A" }} onClick={(e) => e.stopPropagation()}>
            <p className="text-sm leading-relaxed text-white">{limitTip}</p>
            <div className="mt-4 flex justify-end gap-2">
              <button type="button" onClick={() => setLimitTip(null)} className="px-4 py-1.5 text-xs text-[#9A9A9A] transition-colors hover:text-white">知道了</button>
              <button type="button" onClick={() => { setLimitTip(null); onClose(); router.push("/board") }} className="rounded-full px-4 py-1.5 text-xs font-medium text-white" style={{ background: "linear-gradient(135deg, #9933FF, #FF33AA)" }}>去公告牌</button>
            </div>
          </div>
        </div>
      )}

      {/* 1208 付费·场2: 公告牌月额度付费页(z-400 盖本窗) */}
      <PaywallModal open={paywallOpen} onClose={() => setPaywallOpen(false)} reason={paywallReason || undefined} />
    </div>
  )
}
