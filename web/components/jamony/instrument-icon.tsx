"use client"

// 乐器图标统一字典(1205 自托管 emoji 上线)
// 三层渲染:LOGO → 自有图(public/instruments) → emoji 兜底(未知自由文本)
// AB 验收:html.jamony-emoji-ab 类开启时,自有图旁并排渲染系统 emoji 对照枚(默认隐藏)。
// 开关页:/emoji-ab(localStorage: jamony-emoji-ab=1)。验收定稿后摘除 AB 痕迹。

// —— 键 → 资产 slug(11 现行键 + 2 历史脏值归一)——
export const INSTRUMENT_SLUG: Record<string, string> = {
  原声吉他: "acoustic-guitar",
  电吉他: "electric-guitar",
  贝斯: "bass",
  打击乐器: "drum",
  键盘乐器: "keyboard",
  主唱: "mic",
  弦乐: "violin",
  管乐: "sax",
  民乐: "pipa",
  其他: "note",
  听众: "headphone",
  // 历史脏值(1205 DB 归一前的过渡映射,归一后仅作防御)
  木吉他: "acoustic-guitar",
  "鼓·小打": "drum",
}

// —— 键 → 系统 emoji(兜底层 + AB 对照层共用)——
export const INSTRUMENT_EMOJI: Record<string, string> = {
  原声吉他: "🪕",
  电吉他: "🎸",
  贝斯: "🎸",
  打击乐器: "🥁",
  键盘乐器: "🎹",
  主唱: "🎤",
  弦乐: "🎻",
  管乐: "🎷",
  民乐: "🪕",
  其他: "🎵",
  听众: "🎧",
  木吉他: "🪕",
  "鼓·小打": "🥁",
  // 散表中出现过的非枚举值(发表快照/老数据)
  萨克斯: "🎷",
  电子: "🎛️",
}

// 纯文本场景兜底(tooltip / aria-label 等)
export function getInstrumentEmoji(value: string): string {
  return INSTRUMENT_EMOJI[value] ?? "🎵"
}

// 尺寸 → 源档:≤16 走 32 源(2x=32 满采样);≤24 走 48 源;再大走 128 源
function tierFor(size: number): 32 | 48 | 128 {
  if (size <= 16) return 32
  if (size <= 24) return 48
  return 128
}

export function InstrumentIcon({
  value,
  size,
  className,
}: {
  value: string
  size: number
  className?: string
}) {
  // LOGO 协议(1127 尺寸批 72a152c9 同款,值即渲染并入字典)
  if (value === "LOGO") {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src="/jamony_logo.png"
        alt="jamony"
        width={size}
        height={size}
        draggable={false}
        className={className}
        style={{ width: size, height: size, borderRadius: "9999px", objectFit: "cover" }}
      />
    )
  }

  const slug = INSTRUMENT_SLUG[value]

  // 未知自由文本(如用户自填乐器)→ emoji 兜底,维持现行行为
  if (!slug) {
    return (
      <span
        className={className}
        style={{ fontSize: size, lineHeight: 1 }}
        role="img"
        aria-label={value}
      >
        {getInstrumentEmoji(value)}
      </span>
    )
  }

  const tier = tierFor(size)
  return (
    <span
      className={"inline-flex items-center " + (className ?? "")}
      role="img"
      aria-label={value}
    >
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={`/instruments/${tier}/${slug}.png`}
        alt={value}
        width={size}
        height={size}
        draggable={false}
        style={{ display: "block", width: size, height: size }}
      />
      {/* AB 验收对照枚:默认隐藏,html.jamony-emoji-ab 下显示(见 globals.css)。定稿后删除此 span。 */}
      <span className="jamony-emoji-ab-b" style={{ fontSize: size, lineHeight: 1, display: "none" }}>
        {getInstrumentEmoji(value)}
      </span>
    </span>
  )
}

// AB 开关的跨页保持:任何渲染过乐器图标的页面,加载本模块即应用 localStorage 开关
if (typeof window !== "undefined") {
  try {
    if (localStorage.getItem("jamony-emoji-ab") === "1") {
      document.documentElement.classList.add("jamony-emoji-ab")
    }
  } catch {
    // 无痕模式等场景忽略
  }
}
