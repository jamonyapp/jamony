// 1208 付费·场3: mock 渠道(本地/测试专用, 生产禁用)
// 用途: 零外部依赖验全链(下单→二维码渲染→「支付」→订单 paid→订阅 upsert→轮询→me.plan 变化→UI 成功态)
// 「支付」动作=测试端点 POST /api/billing/mock-pay/:orderId(守卫: PAYMENT_ALLOW_MOCK=1 才注册)
// 注册守卫在 index.js: 生产 .env 不设此键 → mock 渠道不存在, 双通道只有 alipay/wechat_pay
// 1209 场4: 渠道侧真值本(model 体内 Map)——queryOrder 不再恒 NOTPAY, 支持剧本D 掉单幕
//   (markPaid 只标渠道收钱不落账=模拟回调丢失; reaper scanPendingOrders 查单发现→捞回落账)
class MockProvider {
  constructor() {
    this.name = 'mock'
    this.paid = new Map() // orderId → { payerTotal: number|null }  存在即已付
    this.scanned = new Set() // 1210 场6: 已扫码模拟(USERPAYING→前端「支付中」蒙版的测试设施)
  }

  // 测试设施: 渠道侧标付(不动订单/订阅——钱到了但服务端不知情, 掉单补偿的靶子)
  markPaid(outTradeNo, payerTotal) {
    this.paid.set(String(outTradeNo), { payerTotal: payerTotal ?? null })
  }

  // 测试设施: 渠道侧标已扫码(未付)——模拟用户扫了码停在支付确认页
  markScanned(outTradeNo) {
    this.scanned.add(String(outTradeNo))
  }

  async createPayment(order) {
    // 内容=可渲染的伪码文本(qrcode 库对任意字符串都能出图)
    return { type: 'qr', content: `mock://jamony-pay/${order.id}` }
  }
  async queryOrder(outTradeNo) {
    const hit = this.paid.get(String(outTradeNo))
    if (hit) return { paid: true, closed: false, tradeState: 'SUCCESS', tradeNo: `mock-${outTradeNo}`, payerTotal: hit.payerTotal }
    if (this.scanned.has(String(outTradeNo))) return { paid: false, closed: false, tradeState: 'USERPAYING', tradeNo: null }
    return { paid: false, closed: false, tradeState: 'NOTPAY', tradeNo: null }
  }
  async closeOrder() { /* 渠道侧关单=无操作(内存渠道无外部状态) */ }
  async refundOrder() {
    return { status: 'SUCCESS' } // 1209 场4: mock 退款恒成功(账目链由端点+剧本D 验)
  }
}

module.exports = { MockProvider }
