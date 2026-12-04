"use client"

// 乐器图标统一字典(1205 自托管 emoji 上线,验收定稿)
// 三层渲染:LOGO → 自有图(public/instruments) → 音符图兜底(未设置/未知)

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
        style={{ display: "inline-block", width: size, height: size, borderRadius: "9999px", objectFit: "cover" }}
      />
    )
  }

  // 1205 验收拍板:乐器位全出自有图——未设置/未知值落音符图(与「其他」键同款),
  // 系统 emoji 只作 AB 对照枚,不再作为正式渲染兜底
  const slug = INSTRUMENT_SLUG[value] || "note"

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
    </span>
  )
}
