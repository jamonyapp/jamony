"use client"

// 1207 深夜·歌词工程: 歌词展示盒(详情页「参与乐手」下/「评论区」上;落地页「参与乐手」下)
// 默认显示约10行(max-h-224px),超出出折叠按钮「展开完整歌词/收起」可开可回;pre-wrap 所见即所得。
// 两页共用一盒(落地页是 server component,折叠态须在客户端叶子件里)。
import { useState } from "react"

export function WorkLyrics({ lyrics }: { lyrics: string }) {
  const [open, setOpen] = useState(false)
  const needsCollapse = lyrics.split("\n").length > 10 || lyrics.length > 420
  return (
    <div className="overflow-hidden rounded-xl border border-white/10">
      <div
        className={`whitespace-pre-wrap px-4 py-3 text-sm leading-relaxed text-[#C9C9C9] ${open ? "" : "max-h-[224px] overflow-hidden"}`}
      >
        {lyrics}
      </div>
      {needsCollapse && (
        <div className="px-4 pb-1 pt-0 text-center">
          <button
            type="button"
            onClick={() => setOpen((v) => !v)}
            className="text-xs font-medium transition-all duration-200 hover:opacity-80 active:scale-[0.97]"
            style={{ color: "#00AAFF" }}
          >
            {open ? "收起" : "展开完整歌词"}
          </button>
        </div>
      )}
    </div>
  )
}
