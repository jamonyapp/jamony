"use client"

// 1207 下载工程: 页面内容区居中 toast。
// 位置/盒制=share「链接已复制」同款(1110r 欢哥批位: 排除左栏240px=内容区正中
// left=calc(50%+120px) top=50%),3s 后 300ms 淡出,portal 到 body,pointer-events-none。
// 用法: const toast = useCenterToast(); toast.show(); 渲染 {toast.node(<>文案</>)}
import { useCallback, useEffect, useRef, useState } from "react"
import { createPortal } from "react-dom"

export function useCenterToast(zIndex = 70) {
  const [mounted, setMounted] = useState(false)
  const [shown, setShown] = useState(false)
  const timers = useRef<Array<ReturnType<typeof setTimeout>>>([])
  const clear = useCallback(() => {
    timers.current.forEach((t) => clearTimeout(t))
    timers.current = []
  }, [])
  useEffect(() => clear, [clear])

  const show = useCallback(() => {
    clear()
    setMounted(true)
    setShown(false)
    requestAnimationFrame(() => setShown(true)) // 先挂载再亮,保淡入
    timers.current.push(setTimeout(() => setShown(false), 3000)) // share 同款节奏
    timers.current.push(setTimeout(() => setMounted(false), 3300)) // 淡出完卸载
  }, [clear])

  const node = (children: React.ReactNode) =>
    mounted && typeof document !== "undefined"
      ? createPortal(
          <div
            style={{ position: "fixed", top: "50%", left: "calc(50% + 120px)", transform: "translate(-50%, -50%)", zIndex }}
            className={`pointer-events-none flex items-center gap-3 rounded-xl border border-white/10 bg-[#0D0D0D] px-4 py-2.5 text-sm text-white shadow-2xl transition-opacity duration-300 ${shown ? "opacity-100" : "opacity-0"}`}
          >
            {children}
          </div>,
          document.body
        )
      : null

  return { show, node }
}
