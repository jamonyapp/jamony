// 1208 付费·场3: 支付宝渠道实现(官方 alipay-sdk@4)
// 产品=电脑网站支付(page.pay, 1115 签约); 形态=pageExecute GET → 支付链接, 壳开系统浏览器直达收银台
// (收银台首屏=大二维码+账密付; 纯内嵌码需「当面付」产品未签约且线上用属场景不匹配有风控风险——1112 调研定稿)
// 密钥: ALIPAY_APP_ID(2021007120635445)/ALIPAY_PRIVATE_KEY(应用私钥, RSA2 公钥模式)/ALIPAY_PUBLIC_KEY(支付宝公钥)
// ⚠️ 开放平台 IP 白名单=仅生产 123.57.33.130(1115 已配): 本地直连生产网关会被拒, 本地链路走 mock 渠道
const { AlipaySdk } = require('alipay-sdk')

class AlipayProvider {
  constructor(env) {
    this.name = 'alipay'
    const missing = ['ALIPAY_APP_ID', 'ALIPAY_PRIVATE_KEY', 'ALIPAY_PUBLIC_KEY'].filter((k) => !env[k])
    if (missing.length) throw new Error(`alipay 渠道缺密钥: ${missing.join(',')}`)
    // .env 解析器逐行读, pem 只能单行存(换行→字面 \n): 此处展开回真换行(不赌 SDK 内部兼容, 与 wechat 侧对称)
    const norm = (v) => (v && v.includes('\\n') ? v.replace(/\\n/g, '\n') : v)
    this.sdk = new AlipaySdk({
      appId: env.ALIPAY_APP_ID,
      privateKey: norm(env.ALIPAY_PRIVATE_KEY),
      alipayPublicKey: norm(env.ALIPAY_PUBLIC_KEY),
    })
  }

  // 电脑网站支付: GET 链接(含签名), 用户浏览器打开=支付宝收银台
  async createPayment(order) {
    const url = this.sdk.pageExecute('alipay.trade.page.pay', 'GET', {
      bizContent: {
        out_trade_no: String(order.id),
        total_amount: (order.amount / 100).toFixed(2), // 分→元(两位)
        subject: order.description,
        product_code: 'FAST_INSTANT_TRADE_PAY', // page.pay 硬必填(缺=收银台INVALID_PARAMETER, 0.1实弹抓获)
        // 1209 终稿: qr_pay_mode=2 加回(收银台前置二维码, 扫码优先)——PC系统浏览器场景正形(欢哥拍板; 手机二维码+短链方案已试验弃用)
        qr_pay_mode: '2',
        timeout_express: '15m', // 1209: 15分钟过期(打开收银台未付自动关, 僵尸单源头治理)
      },
      notifyUrl: order.notifyUrl,
    })
    return { type: 'url', content: url }
  }

  // 异步通知(form-encoded): 验签 + trade_status
  // postData=express urlencoded 解析后的对象(验签需原始键值)
  verifyCallback(postData) {
    if (!this.sdk.checkNotifySignV2(postData)) throw new Error('alipay 回调验签失败')
    return {
      outTradeNo: postData.out_trade_no,
      tradeNo: postData.trade_no || null,
      paid: postData.trade_status === 'TRADE_SUCCESS' || postData.trade_status === 'TRADE_FINISHED',
      payerTotal: postData.total_amount ? Math.round(parseFloat(postData.total_amount) * 100) : null,
      raw: postData,
    }
  }

  // 主动查单(掉单补偿用)
  async queryOrder(outTradeNo) {
    const r = await this.sdk.exec('alipay.trade.query', { bizContent: { out_trade_no: String(outTradeNo) } })
    const st = r.tradeStatus || r.trade_status
    return {
      paid: st === 'TRADE_SUCCESS' || st === 'TRADE_FINISHED',
      closed: st === 'TRADE_CLOSED',
      tradeState: st,
      tradeNo: r.tradeNo || r.trade_no || null,
    }
  }

  // 关单(关旧下新/僵尸单清理): 未付单在支付宝侧作废, 旧收银台/码失效防双付
  async closeOrder(outTradeNo) {
    await this.sdk.exec('alipay.trade.close', { bizContent: { out_trade_no: String(outTradeNo) } })
  }

  // 全额退款(1209 场4·admin 工具制): 同步接口; out_request_no=订单id 幂等(同号重放不产生新退款)
  // 只做全额(refund=订单原额), 永不做部分退款——1209 欢哥定案
  async refundOrder(outTradeNo, amountFen) {
    const r = await this.sdk.exec('alipay.trade.refund', {
      bizContent: {
        out_trade_no: String(outTradeNo),
        refund_amount: (amountFen / 100).toFixed(2),
        out_request_no: String(outTradeNo),
      },
    })
    const code = String(r.code || '')
    if (code !== '10000') throw new Error(`alipay refund code=${code} msg=${r.msg || r.sub_msg || ''}`)
    // fund_change=Y=本次真实退款; N=同号重放(已退过)=幂等成功
    return { idempotentReplay: r.fund_change === 'N' }
  }

  // 支付宝回调应答: 纯文本 "success"(否则支付宝按频率重发最长 24h)
  static successText() { return 'success' }
}

module.exports = { AlipayProvider }
