// 1201 欢哥令: ASIO 前置闸(共用)——建房/以合奏者加入前问壳有无 ASIO 驱动
// 时序=点击第0步:房不建、不加、票不领,弹窗关闭后页面停留原地
// 文案 1201 欢哥定稿(逐字);浏览器/旧壳无 checkAsio IPC → 放行(向后兼容)
import type { useJamonyDialog } from "@/components/jamony/dialog"

export const ASIO_GATE_COPY = {
  title: "无法建立/进入房间",
  message: "未检测到 ASIO 音频驱动,无法开始合奏。\n请先免费下载安装 ASIO4ALL",
  link: { text: "官网:https://www.asio4all.org", href: "https://www.asio4all.org" },
  note: "独立声卡/音频接口用户请确保已安装厂商官方驱动",
  footer: "安装完成后请重试",
}

// 返回 true=放行(有 ASIO / 非 Win 环境 / 浏览器);false=无 ASIO,已弹窗拦下
export async function guardAsio(dialog: ReturnType<typeof useJamonyDialog>): Promise<boolean> {
  let hasAsio: boolean | undefined
  try {
    hasAsio = await (window as unknown as { jamonyAPI?: { checkAsio?: () => Promise<boolean> } })
      .jamonyAPI?.checkAsio?.()
  } catch { /* 浏览器环境无此 API */ }
  if (hasAsio === undefined || hasAsio) return true
  const { title, message, link, note, footer } = ASIO_GATE_COPY
  await dialog.alert(message, { title, link, note, footer })
  return false
}
