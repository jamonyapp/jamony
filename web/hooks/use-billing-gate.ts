// 1209 付费卡口前移(欢哥令): 身份类卡点的客户端预判——在意图起点拦, 不让用户白劳动(填完表/写完全文才被拦=最差体验)
// 服务端 403 守卫仍是权威不动; 此处仅体验层提前。
// 保守方向: plans 拉取失败/未加载完成 = 不拦(promo 默认 true), 由服务端兜底。
import { useEffect, useState } from "react"
import { useAuth } from "@/lib/auth-context"

export function useBillingGate() {
  const { user } = useAuth()
  const [promo, setPromo] = useState(true) // 默认限免期=不拦, 拉到 plans 后修正
  useEffect(() => {
    let dead = false
    fetch("/api/billing/plans")
      .then((r) => r.json())
      .then((d) => { if (!dead && d && d.ok) setPromo(!!d.promo) })
      .catch(() => {})
    return () => { dead = true }
  }, [])
  // 闸开(promo=false) + 免费档 → 身份类卡点(建房/选乐手)拦
  const shouldGate = !promo && (user?.plan ?? "free") === "free"
  return { promo, shouldGate }
}
