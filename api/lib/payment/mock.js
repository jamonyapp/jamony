// 1208 付费·场3: mock 渠道(本地/测试专用, 生产禁用)
// 用途: 零外部依赖验全链(下单→二维码渲染→「支付」→订单 paid→订阅 upsert→轮询→me.plan 变化→UI 成功态)
// 「支付」动作=测试端点 POST /api/billing/mock-pay/:orderId(守卫: PAYMENT_ALLOW_MOCK=1 才注册)
// 注册守卫在 index.js: 生产 .env 不设此键 → mock 渠道不存在, 双通道只有 alipay/wechat_pay
class MockProvider {
  constructor() {
    this.name = 'mock'
  }
  async createPayment(order) {
    // 内容=可渲染的伪码文本(qrcode 库对任意字符串都能出图)
    return { type: 'qr', content: `mock://jamony-pay/${order.id}` }
  }
  async queryOrder() {
    return { paid: false, closed: false, tradeState: 'NOTPAY', tradeNo: null } // 真值由 mock-pay 端点直写, 查单不走这里
  }
}

module.exports = { MockProvider }
