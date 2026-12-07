-- 1207 付费体系·场1地基: 订阅表+订单表+billing_config 初始键(总纲领 docs/billing-master-plan.md)
-- 判定口径: 无有效订阅行(status='active' AND period_end>NOW())=free; users 主表零改动
-- orders 先建(user_subscriptions.order_id 外键引用); id 全部应用层雪花发号(1025 纪律: 暴露面主实体显式发号)
-- 全部语句幂等,可重复执行; 新建表即 GRANT(0717 判例)
-- prices 空=未定价(1207 拍板): 前端遇空只显示「限时免费」,不显示占位划线价
-- svip.listed=false: SVIP 不上架, AI 乐手首版上线日翻 true 同步开卖

CREATE TABLE IF NOT EXISTS orders (
  id           bigint PRIMARY KEY,             -- 雪花 = 对外单号 out_trade_no
  user_id      bigint NOT NULL REFERENCES users(id),
  plan         text NOT NULL,                  -- 'vip' | 'svip'
  period       text NOT NULL,                  -- 'monthly' | 'yearly'(开放哪些由 plans 配置定)
  amount       int NOT NULL,                   -- 分
  status       text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','paid','refunded','closed')),
  channel      text NOT NULL DEFAULT 'alipay' CHECK (channel IN ('alipay','wechat_pay')),
  trade_no     text,                           -- 支付宝交易号,回调回填
  paid_at      timestamptz,
  refunded_at  timestamptz,
  created_at   timestamptz NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_orders_user_created ON orders(user_id, created_at);
CREATE INDEX IF NOT EXISTS idx_orders_status ON orders(status) WHERE status = 'pending';

CREATE TABLE IF NOT EXISTS user_subscriptions (
  id           bigint PRIMARY KEY,             -- 雪花
  user_id      bigint NOT NULL REFERENCES users(id),
  plan         text NOT NULL CHECK (plan IN ('vip','svip')),
  status       text NOT NULL DEFAULT 'active' CHECK (status IN ('active','expired','refunded','revoked')),
  period_start timestamptz NOT NULL,
  period_end   timestamptz NOT NULL,
  auto_renew   boolean NOT NULL DEFAULT false, -- 第一版恒 false, 2027-11 周期扣款解禁后接
  source       text NOT NULL DEFAULT 'purchase' CHECK (source IN ('purchase','admin_gift','campaign')),
  order_id     bigint REFERENCES orders(id),   -- admin_gift 可空
  created_at   timestamptz NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_user_subs_active ON user_subscriptions (user_id) WHERE status = 'active';

-- api: 全权(下单/回调/订阅 upsert); admin: 查询+手动退款/赠/收(场5 参数页用)
GRANT SELECT, INSERT, UPDATE ON orders TO jamony_api;
GRANT SELECT, INSERT, UPDATE ON user_subscriptions TO jamony_api;
GRANT SELECT, UPDATE ON orders TO jamony_admin;
GRANT SELECT, INSERT, UPDATE ON user_subscriptions TO jamony_admin;

-- billing_config 初始键(总闸=关: 公测限时免费; 60s 读缓存在 api 侧)
-- 1207 勘误: 初判「site_config.key 无唯一约束→ON CONFLICT 报错」为 grep 误诊——pg_dump 的 PK 在文件后部
-- ALTER 段(jamony-schema-snapshot-1207.sql:2179 ADD CONSTRAINT site_config_pkey PRIMARY KEY 一直在)。
-- NOT EXISTS 写法在有 PK 时同样幂等等价, 已实测通过, 保留不改; 教训=查表结构须查 pg_constraint/dump 全文
INSERT INTO site_config (key, value)
SELECT 'billing_config', '{
  "enabled": false,
  "promo_banner": "限时免费",
  "plans": {
    "vip":  { "listed": true,  "name": "VIP会员", "prices": {}, "limits": { "record_max_seconds": 300 } },
    "svip": { "listed": false, "name": "SVIP会员", "prices": {}, "limits": {} }
  },
  "free_limits": { "notice_per_month": 1 }
}'::jsonb
WHERE NOT EXISTS (SELECT 1 FROM site_config WHERE key = 'billing_config');
