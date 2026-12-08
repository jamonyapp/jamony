-- 1209 付费场3补: 支付宝短链落库列
-- 缘由: page.pay 长URL(~911字符)直接渲染二维码密到无法扫描(实弹抓获);
-- 改为长URL存本列, 二维码内容=短链 /pay/<orderId>, 手机扫码 302 跳渠道收银台
ALTER TABLE orders ADD COLUMN IF NOT EXISTS pay_url TEXT;
