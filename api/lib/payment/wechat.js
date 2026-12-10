// 1208 付费·场3: 微信支付 Native v3 渠道实现(纯 node:crypto, 零第三方)
// 密钥来源(1115 全就绪, 明文只进生产 .env): WX_PAY_APPID(服务号, 已关联授权)/WX_PAY_MCH_ID(1004847401)/
//   WX_PAY_APIV3_KEY(32位hex)/WX_PAY_PRIVATE_KEY(apiclient_key.pem 全文)/WX_PAY_SERIAL(商户证书序列号)/
//   WX_PAY_PUB_KEY(pub_key.pem 全文)/WX_PAY_PUB_KEY_ID(回包验签按 Wechatpay-Serial 匹配)
// v3 三件事: ①请求签名=商户私钥 RSA-SHA256 ②回执验签=微信支付公钥(新商户公钥模式) ③回调体=AES-256-GCM(APIv3密钥)
const crypto = require('crypto')

const GATEWAY = 'https://api.mch.weixin.qq.com'

class WechatPayProvider {
  constructor(env) {
    this.name = 'wechat_pay'
    // .env 解析器逐行读, pem 只能单行存(换行→字面 \n): 此处展开回真换行(值已是真换行时零影响)
    const norm = (v) => (v && v.includes('\\n') ? v.replace(/\\n/g, '\n') : v)
    this.appid = env.WX_PAY_APPID
    this.mchid = env.WX_PAY_MCH_ID
    this.apiV3Key = env.WX_PAY_APIV3_KEY
    this.privateKey = norm(env.WX_PAY_PRIVATE_KEY)
    this.serialNo = env.WX_PAY_SERIAL
    this.pubKey = norm(env.WX_PAY_PUB_KEY)
    this.pubKeyId = env.WX_PAY_PUB_KEY_ID
    const missing = ['WX_PAY_APPID','WX_PAY_MCH_ID','WX_PAY_APIV3_KEY','WX_PAY_PRIVATE_KEY','WX_PAY_SERIAL','WX_PAY_PUB_KEY','WX_PAY_PUB_KEY_ID'].filter((k) => !env[k])
    if (missing.length) throw new Error(`wechat_pay 渠道缺密钥: ${missing.join(',')}`)
  }

  // v3 Authorization 头: WECHATPAY2-SHA256-RSA2048
  authorization(method, urlPath, bodyStr) {
    const timestamp = Math.floor(Date.now() / 1000)
    const nonce = crypto.randomBytes(16).toString('hex')
    const message = `${method}\n${urlPath}\n${timestamp}\n${nonce}\n${bodyStr}\n`
    const signature = crypto.createSign('RSA-SHA256').update(message).sign(this.privateKey, 'base64')
    return `WECHATPAY2-SHA256-RSA2048 mchid="${this.mchid}",nonce_str="${nonce}",signature="${signature}",timestamp="${timestamp}",serial_no="${this.serialNo}"`
  }

  async request(method, urlPath, body) {
    const bodyStr = body ? JSON.stringify(body) : ''
    const r = await fetch(`${GATEWAY}${urlPath}`, {
      method,
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        'User-Agent': 'jamony-api',
        Authorization: this.authorization(method, urlPath, bodyStr),
      },
      body: bodyStr || undefined,
    })
    const data = await r.json().catch(() => ({}))
    if (!r.ok) throw new Error(`wechat_pay ${method} ${urlPath} HTTP ${r.status}: ${JSON.stringify(data)}`)
    return data
  }

  // Native 下单 → code_url(weixin:// 前缀文本, 前端渲染二维码)
  async createPayment(order) {
    const r = await this.request('POST', '/v3/pay/transactions/native', {
      appid: this.appid,
      mchid: this.mchid,
      description: order.description,
      out_trade_no: String(order.id),
      notify_url: order.notifyUrl,
      amount: { total: order.amount, currency: 'CNY' },
      time_expire: new Date(Date.now() + 15 * 60 * 1000).toISOString(), // 1209: 15分钟过期(扫码未付自动关, 僵尸单源头治理)
    })
    if (!r.code_url) throw new Error(`wechat_pay 下单无 code_url: ${JSON.stringify(r)}`)
    return { type: 'qr', content: r.code_url }
  }

  // 1210 场6·聚合码: JSAPI 下单(微信内 H5 直拉支付, 无码无跳转) → 调起参数五件套
  // payer.openid 必填(服务号网页授权 snsapi_base 静默换); 调起签名=RSA-SHA256, 串=appId\ntimeStamp\nnonceStr\npackage\n
  // ⭐time_expire 锚定订单 created_at+15m(调用方传 order.timeExpire): 同单重入(复用单重扫)参数恒同=微信v3幂等放行;
  //   用 now 锚定则每次重扫时间漂移→「请求重入参数不一致」400(1210 微信枪首弹实弹抓获)
  async createJsapiPayment(order, openid) {
    const r = await this.request('POST', '/v3/pay/transactions/jsapi', {
      appid: this.appid,
      mchid: this.mchid,
      description: order.description,
      out_trade_no: String(order.id),
      notify_url: order.notifyUrl,
      amount: { total: order.amount, currency: 'CNY' },
      payer: { openid },
      time_expire: order.timeExpire || new Date(Date.now() + 15 * 60 * 1000).toISOString(),
    })
    if (!r.prepay_id) throw new Error(`wechat_pay JSAPI 下单无 prepay_id: ${JSON.stringify(r)}`)
    const timeStamp = String(Math.floor(Date.now() / 1000))
    const nonceStr = crypto.randomBytes(16).toString('hex')
    const pkg = `prepay_id=${r.prepay_id}`
    const paySign = crypto.createSign('RSA-SHA256').update(`${this.appid}\n${timeStamp}\n${nonceStr}\n${pkg}\n`).sign(this.privateKey, 'base64')
    return { appId: this.appid, timeStamp, nonceStr, pkg, paySign }
  }

  // 关单(关旧下新/僵尸单清理): 未付单在微信侧作废, 旧码失效防双付
  async closeOrder(outTradeNo) {
    await this.request('POST', `/v3/pay/transactions/out-trade-no/${outTradeNo}/close`, { mchid: this.mchid })
  }

  // 全额退款(1209 场4·admin 工具制): v3 /v3/refund/domestic/refunds
  // out_refund_no=订单id 幂等; 全额 refund=total=订单原额; request() 对非2xx 自动抛(签名走同一基建)
  // 受理即算发起成功(status=SUCCESS/PROCESSING); 到账原路(零钱~20min/银行卡~3工作日), 退款资金出自商户可用余额
  async refundOrder(outTradeNo, amountFen) {
    const r = await this.request('POST', '/v3/refund/domestic/refunds', {
      out_trade_no: String(outTradeNo),
      out_refund_no: String(outTradeNo),
      amount: { refund: amountFen, total: amountFen, currency: 'CNY' },
    })
    return { status: r.status || 'PROCESSING' }
  }

  // 回调: 验签(微信支付公钥) + AES-256-GCM 解密 → 统一结果
  // headers=小写化的请求头; rawBody=原始 body 字符串
  verifyCallback(headers, rawBody) {
    const ts = headers['wechatpay-timestamp']
    const nonce = headers['wechatpay-nonce']
    const sig = headers['wechatpay-signature']
    const serial = headers['wechatpay-serial']
    if (!ts || !nonce || !sig) throw new Error('wechat 回调缺验签头')
    if (this.pubKeyId && serial && serial !== this.pubKeyId) {
      // 证书模式回执(老商户)与公钥模式 ID 不同——留告警不拒收, 以验签结果为准
      console.warn(`[wechat_pay] 回调 serial=${serial} 与配置公钥ID不一致, 继续验签`)
    }
    const message = `${ts}\n${nonce}\n${rawBody}\n`
    const ok = crypto.createVerify('RSA-SHA256').update(message).verify(this.pubKey, sig, 'base64')
    if (!ok) throw new Error('wechat 回调验签失败')
    const envelope = JSON.parse(rawBody)
    const { ciphertext, nonce: resNonce, associated_data: resAd } = envelope.resource || {}
    const ct = Buffer.from(ciphertext, 'base64')
    const tag = ct.subarray(ct.length - 16)
    const decipher = crypto.createDecipheriv('aes-256-gcm', Buffer.from(this.apiV3Key, 'utf8'), Buffer.from(resNonce))
    if (resAd) decipher.setAAD(Buffer.from(resAd)) // ⭐AAD走setAAD(createDecipheriv第四参是options非AAD, 1209实弹四枪抓获; 微信回调associated_data="transaction")
    decipher.setAuthTag(tag) // ⭐GCM必须显式setAuthTag再final(场3误写成final(tag), 1209实弹三枪抓获)
    const plain = Buffer.concat([decipher.update(ct.subarray(0, ct.length - 16)), decipher.final()])
    const p = JSON.parse(plain.toString('utf8'))
    return {
      outTradeNo: p.out_trade_no,
      tradeNo: p.transaction_id || null,
      paid: p.trade_state === 'SUCCESS',
      payerTotal: p.amount ? p.amount.payer_total : null,
      raw: p,
    }
  }

  // 主动查单(掉单补偿用)
  async queryOrder(outTradeNo) {
    const r = await this.request('GET', `/v3/pay/transactions/out-trade-no/${outTradeNo}?mchid=${this.mchid}`)
    return {
      paid: r.trade_state === 'SUCCESS',
      closed: ['CLOSED', 'REVOKED', 'PAYERROR'].includes(r.trade_state),
      tradeState: r.trade_state,
      tradeNo: r.transaction_id || null,
    }
  }

  // 回调应答(v3 规范: 200+SUCCESS / 4xx|5xx+FAIL, 微信将按频率重试)
  static successResponse() { return { code: 'SUCCESS', message: 'OK' } }
  static failResponse(message) { return { code: 'FAIL', message: message || '失败' } }
}

module.exports = { WechatPayProvider }
