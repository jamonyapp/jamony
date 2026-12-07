// 1207 付费: 会员徽章统一组件(三视图共用防漂移——用户菜单/个人主页/用户卡)
// 三态: promo(限免期,全局闸关)显「🎵 限时免费」; 闸开后按 plan 显 👑VIP/👑SVIP/🎵免费
// 配色初版(金调会员/粉调免费), 欢哥验; level/points 显示已退役(1105 用户卡先例+1207 用户菜单收尾)
export function PlanBadge({ plan, promo, className = "" }: { plan?: string | null; promo?: boolean; className?: string }) {
  const isMemberish = promo || plan === "vip" || plan === "svip"
  return (
    <span
      className={`inline-block rounded-md px-1.5 py-0.5 text-[10px] ${className}`}
      style={
        isMemberish
          ? { color: "#FFB300", backgroundColor: "rgba(255,179,0,0.10)" }
          : { color: "#FF33AA", backgroundColor: "rgba(255,51,170,0.10)" }
      }
    >
      {promo
        ? "限时免费"
        : plan === "svip"
          ? "👑SVIP"
          : plan === "vip"
            ? "👑VIP"
            : "🎵 免费用户"}
    </span>
  )
}
