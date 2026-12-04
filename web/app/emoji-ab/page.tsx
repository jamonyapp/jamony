"use client"

// 乐器emoji AB验收开关页(1205基建,验收定稿后整页删除)
// 用法:点按钮开/关 → 去任意出现乐器图标的页面,自有图旁会并排出现系统emoji对照枚。

import { useEffect, useState } from "react"
import { InstrumentIcon } from "@/components/jamony/instrument-icon"

const KEYS = [
  "原声吉他", "电吉他", "贝斯", "打击乐器", "键盘乐器", "主唱",
  "弦乐", "管乐", "民乐", "其他", "听众",
]

const SIZES: Array<[number, string]> = [
  [16, "用户卡/乐手榜(原12px位)"],
  [18, "参与乐器(原14px位)"],
  [20, "混音器轨(原16px位)"],
  [22, "looper(原18px位)"],
  [60, "大图"],
]

export default function EmojiABPage() {
  const [on, setOn] = useState(false)

  useEffect(() => {
    try {
      setOn(localStorage.getItem("jamony-emoji-ab") === "1")
    } catch {}
  }, [])

  const toggle = () => {
    const next = !on
    setOn(next)
    try {
      localStorage.setItem("jamony-emoji-ab", next ? "1" : "0")
    } catch {}
    document.documentElement.classList.toggle("jamony-emoji-ab", next)
  }

  return (
    <main className="min-h-screen p-8" style={{ background: "#000", color: "#e5e5e5" }}>
      <div className="mx-auto max-w-3xl">
        <h1 className="text-lg font-semibold" style={{ color: "#fff" }}>
          乐器emoji · AB验收开关
          <span style={{ color: "#FF5C5C" }}> · </span>
          <span style={{ fontSize: 12, color: "#888" }}>定稿后本页删除</span>
        </h1>
        <p className="mt-2 text-xs leading-relaxed" style={{ color: "#888" }}>
          开启后:全站所有乐器图标旁并排显示系统emoji对照枚(同尺寸),逛各页面肉眼比大小,报调整量即可。
          关闭后恢复单枚自有图。
        </p>
        <button
          onClick={toggle}
          className="mt-4 rounded-lg border px-5 py-2.5 text-sm transition-colors"
          style={{
            borderColor: on ? "#FF5C5C" : "#2A2A2A",
            color: on ? "#FF5C5C" : "#e5e5e5",
            background: "#0d0d0d",
          }}
        >
          {on ? "● AB对照:开启中(点击关闭)" : "○ AB对照:已关闭(点击开启)"}
        </button>

        <h2 className="mt-8 text-sm font-semibold" style={{ color: "#ddd" }}>尺寸梯度 · 总览</h2>
        <div className="mt-3 space-y-3 rounded-lg border p-4" style={{ borderColor: "#1c1c1c" }}>
          {SIZES.map(([size, label]) => (
            <div key={size} className="flex items-center gap-3" style={{ fontSize: 12, color: "#bbb" }}>
              <span style={{ width: 150, color: "#888" }}>{size}px · {label}</span>
              <span className="flex items-center" style={{ gap: 12 }}>
                {KEYS.map((k) => (
                  <InstrumentIcon key={k} value={k} size={size} />
                ))}
              </span>
            </div>
          ))}
        </div>
        <p className="mt-3 text-xs" style={{ color: "#666" }}>
          上表每枚 = 自有图;AB 开启时旁边会多一枚系统emoji。历史脏值(木吉他/鼓·小打)与自由文本走兜底层,不在总览。
        </p>
      </div>
    </main>
  )
}
