import type { Metadata } from 'next'
import '../globals.css'

// emoji-ab 验收开关页根布局(1205基建,定稿后整目录删除)
// 多根布局架构(1110 终版): 顶层目录需自带完整 html/body,极简为上(工程验收页,不带壳不带字体包)
export const metadata: Metadata = {
  title: '乐器emoji AB验收',
  robots: { index: false, follow: false },
}

export default function EmojiABLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="zh-CN">
      <body>{children}</body>
    </html>
  )
}
