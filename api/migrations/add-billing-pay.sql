-- 1208 付费·场3: orders.channel 约束扩展 + 订单/支付链配套(幂等可重跑)
-- 背景: 场1 add-billing.sql 的 orders_channel_check = ('alipay','wechat_pay') 两渠道;
-- 场3 实装渠道层后新增 mock 渠道(本地/测试专用, PAYMENT_ALLOW_MOCK=1 守卫, 生产 .env 不设=路由不存在),
-- 本地全链自测下单即触发该约束拒插 —— 扩列 'mock'(纯测试值, 生产永不可能落行: 生产无 mock 渠道可下单)。
ALTER TABLE orders DROP CONSTRAINT IF EXISTS orders_channel_check;
ALTER TABLE orders ADD CONSTRAINT orders_channel_check
  CHECK (channel IN ('alipay', 'wechat_pay', 'mock'));
