// 1208 付费·场3: 支付渠道注册表(总纲领§5 渠道抽象)
// 五铁律之「支付解耦」: 收银台只管钱和喊话, 不认识法院——本层不 import server.js 任何判定逻辑,
// 落账(settleOrder)由 server.js 统一做, 渠道层只返回事实(paid/金额/单号)
// 渠道清单: alipay(电脑网站支付)/wechat_pay(Native v3)/mock(PAYMENT_ALLOW_MOCK=1 时才注册)
function buildProviders(env) {
  const providers = {}
  try {
    const { AlipayProvider } = require('./alipay')
    providers.alipay = new AlipayProvider(env)
  } catch (e) {
    console.warn(`[payment] alipay 渠道未启用: ${e.message}`)
  }
  try {
    const { WechatPayProvider } = require('./wechat')
    providers.wechat_pay = new WechatPayProvider(env)
  } catch (e) {
    console.warn(`[payment] wechat_pay 渠道未启用: ${e.message}`)
  }
  if (env.PAYMENT_ALLOW_MOCK === '1') {
    const { MockProvider } = require('./mock')
    providers.mock = new MockProvider()
    console.log('[payment] mock 渠道已注册(仅限本地/测试)')
  }
  return providers
}

module.exports = { buildProviders }
