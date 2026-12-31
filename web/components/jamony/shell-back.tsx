"use client"

import { ChevronLeft } from "lucide-react"
import { usePathname, useRouter, useSearchParams } from "next/navigation"
import { useAuth } from "@/lib/auth-context"

// 返回父级表：每条路由的上一级；首页 → null（按钮视觉隐去但保留 w-8 占位，
// 否则顶行 justify-between 只剩右簇会塌到左侧——10-07 踩坑）
// 09-27 左栏常驻改造：全站统一的返回按钮（纯符号无文字）
// 0101：/profile 是上下文依赖页（作品详情→乐手主页→应回详情），静态表只当冷启深链兜底，
// 常规返回走 router.back()（见 onBack），静态硬编码回首页=断栈（欢哥 0101 报）
function getParent(
  pathname: string,
  nicknameParam: string | null,
  selfNickname?: string
): string | null {
  if (pathname === "/") return null
  // /lobby 09-30 Tab 化后 ?tab= 是页内状态（replace 不入历史），父级一律首页（同 /library）
  if (pathname === "/lobby" || pathname === "/board" || pathname === "/library" || pathname === "/profile") return "/"
  // 作品详情 → 作品库（09-28 改版后筛选页即一级页，libFrom 双态区分退役）
  if (pathname.startsWith("/library/")) return "/library"
  if (pathname === "/profile/works")
    return nicknameParam ? `/profile?nickname=${encodeURIComponent(nicknameParam)}` : "/profile"
  if (pathname === "/settings")
    return selfNickname ? `/profile?nickname=${encodeURIComponent(selfNickname)}` : "/"
  if (pathname.startsWith("/room/")) return "/lobby" // 房间准备页（playing 不在壳内，不走这里）
  return "/"
}

export function ShellBack() {
  const pathname = usePathname()
  const router = useRouter()
  const searchParams = useSearchParams()
  const { user } = useAuth()
  const parent = getParent(
    pathname,
    searchParams.get("nickname"),
    user?.nickname
  )

  // 首页无父级 → 视觉隐去，保留等尺寸占位（顶行布局不塌）
  if (parent === null) return <div className="h-8 w-8" aria-hidden />

  // 0101：乐手/个人主页的返回=回到「来的地方」——router.back() 走历史栈；
  // 冷启无历史（history.length===1）兜底走静态父级（首页），保持原行为。
  // ⚠判据用 length：这版 Next 的 history.state 无 idx 键（app-router.js 只写 __NA/__PRIVATE_*，
  // idx 判据恒假=首次修复未生效的根因，0101 实证）
  const onBack = () => {
    if (pathname === "/profile" && window.history.length > 1) {
      router.back()
      return
    }
    router.push(parent)
  }

  return (
    <button
      aria-label="返回上一级"
      onClick={onBack}
      className="flex h-8 w-8 items-center justify-center rounded-lg text-white transition-colors hover:bg-white/5 active:scale-[0.97]"
    >
      <ChevronLeft className="h-5 w-5" />
    </button>
  )
}
