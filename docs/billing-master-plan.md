# jamony 付费体系·完整施工方案(总纲领)

> 定稿日:2026-12-07(办公室Win)
> 状态:纸面蓝本,待动工;本文档=本工程唯一总纲,施工中一切取舍以本文为准,修改需欢哥拍板
> 战略层背景(权益边界/判据/悬置项)见记忆档 project-membership-tiers;本文=施工蓝图

## 0. 总纲

**目标**:公测前完成付费体系全部代码,公测期「限时免费」运转,ICP 经营许可证下来后 admin 拨闸无缝切换,零部署零发版。

**五条铁律**(全部设计的根):

1. **总闸短路**:`billing_enabled=false` 时权益判定一律放行——限时免费不是藏功能,是短路
2. **判定单点**:全站只许问一处法院,禁止任何门自己查户口
3. **边界参数化**:档位/价格/限额全在 `site_config`,挪边界=改配置
4. **支付解耦**:收银台只管钱和喊话,不认识法院;换渠道零波及
5. **物理兜底**:乐手票是 jamsoul 门口的实体闸,API 层漏门漏不掉房门

**已拍板(1207)**:
- 价格临近落闸定(配置留空=只显「限时免费」,不显示占位划线价,防预告价≠实价的信任裂缝)
- 创始会员从零开始,不做 founder 批量落档;落闸前收费预告四通道齐发(官方动态+站内通知+版本弹窗+公告牌)
- 录音时长全档 5min 不变(公测期零新变量;不把产品判断变价格杠杆;SVIP 增量届时单独评估)

**悬置(留公测数据裁决)**:身份制 vs 房主付费制/落闸时点(看乐手密度与留存,不看日历)/免费公告牌额度校准

**权益边界定稿表**:

| 动作 | 免费 | VIP | SVIP |
|---|---|---|---|
| 看/听/评论/点赞/关注/私信/听众进房 | ✅ | ✅ | ✅ |
| 公告牌发布 | 1条/月(挂信誉) | 不限 | 不限 |
| 乐手进房合奏/jam魔盒四件/效果器机架/录音/发表/分轨下载 | ❌ | ✅ 全量永享 | ✅ |
| AI乐手等AI工具 | ❌ | 基础量(尝甜头) | 重度量(不限/高阶/多席位/优先) |
| SVIP 上架时点 | — | — | =AI乐手首版上线日 |

判据(终身复用):**表达免费,受益的发布收费**。

## 1. 数据层

```sql
CREATE TABLE user_subscriptions (
  id           BIGINT PRIMARY KEY,            -- 雪花
  user_id      BIGINT NOT NULL REFERENCES users(id),
  plan         TEXT NOT NULL CHECK (plan IN ('vip','svip')),
  status       TEXT NOT NULL DEFAULT 'active'
               CHECK (status IN ('active','expired','refunded','revoked')),
  period_start TIMESTAMPTZ NOT NULL,
  period_end   TIMESTAMPTZ NOT NULL,
  auto_renew   BOOLEAN NOT NULL DEFAULT false, -- 第一版恒 false,2027-11 周期扣款解禁后接
  source       TEXT NOT NULL DEFAULT 'purchase'
               CHECK (source IN ('purchase','admin_gift','campaign')),  -- campaign=将来活动赠送
  order_id     BIGINT,                         -- 关联订单,admin_gift 可空
  created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX idx_user_subs_active ON user_subscriptions (user_id) WHERE status = 'active';
-- ⚠️ 0717 判例:建表后必须 GRANT jamony_api

CREATE TABLE orders (
  id           BIGINT PRIMARY KEY,            -- 雪花 = 对外单号 out_trade_no
  user_id      BIGINT NOT NULL REFERENCES users(id),
  plan         TEXT NOT NULL,
  period       TEXT NOT NULL,                  -- monthly/yearly,开放哪些由 plans 配置定
  amount       INT NOT NULL,                   -- 分
  status       TEXT NOT NULL DEFAULT 'pending'
               CHECK (status IN ('pending','paid','refunded','closed')),
  channel      TEXT NOT NULL DEFAULT 'alipay' CHECK (channel IN ('alipay','wechat_pay')),
  trade_no     TEXT,                           -- 支付宝交易号,回调回填
  paid_at      TIMESTAMPTZ,
  refunded_at  TIMESTAMPTZ,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
```

**判定口径**:无有效行(`status='active' AND period_end > NOW()`)=free;**users 主表零改动**。

`billing_config` 键骨架(进 site_config):

```json
{
  "enabled": false,
  "promo_banner": "限时免费",
  "plans": {
    "vip":  { "listed": true,  "name": "VIP会员", "prices": {}, "limits": { "record_max_seconds": 300 } },
    "svip": { "listed": false, "name": "SVIP会员", "prices": {}, "limits": {} }
  },
  "free_limits": { "notice_per_month": 1 }
}
```

- `prices:{}` 空=未定价(现行拍板):前端遇空只显示「限时免费」,不显示占位划线价
- `svip.listed:false`=不上架;AI 乐手首版上线日翻 true 同步开卖(发售鞭炮)
- 录音时长=付费感预留位:公测期 vip 配置=300,行为与现状零变化

## 2. 判定层

- `getBillingConfig()`:读 site_config+内存缓存(60s,与 moderation 白名单同款)
- `getActivePlan(userId)`:订阅表判定,**挂进 `ensureUserCache()`**(api/server.js:355 鉴权单点)——SELECT 加 LEFT JOIN 有效订阅,缓存 entry 加 `plan` 字段,五个鉴权入口(HTTP requireAuth/optionalAuth/申诉放行/Socket/流闸)零新增查询自动携带
- `checkEntitlement(userId, action)`:权益判定唯一真身。内部先看总闸:关=一律 `{ok:true, promo:true}`;开=按 plan×action 判
- **设计口径(先立后用)**:订阅变更最迟 60s 生效(缓存 TTL,与封号拦截同款语义);退款后不踢会话(token_version 不动),下一次请求自然降级

## 3. 广播层

- 三处加字段:登录 `userPayload` / `GET /api/me`(server.js:1716)/ 前端 `UserInfo`(web/lib/auth-context.tsx)——`plan`+`promo`,加完全站可达
- 前端徽章:`promo=true` 显「限时免费」;`plan=vip/svip` 显档位徽章
- 1207 已落:`PlanBadge` 统一组件(三视图共用:用户菜单/个人主页/用户卡)——文案终稿=限时免费(无emoji)/👑VIP/👑SVIP/🎵免费用户,金调会员粉调免费;`by-nickname` 端点下发他人 plan(他人视图会员标识);Lv/积分显示全站退役(1105 卡先例+1207 菜单收尾)
- **未来升级位(欢哥 1207 提)**:专属徽章图替换 emoji——同乐器 emoji 自托管模式(recraft 资产→public/badges 三档→组件 img 替换),形态=图标图+文字(文字保持活渲染);最佳时机=SVIP 上线日与发售鞭炮同步
- **票前判定(不碰票面)**:执法点在 join-room 与房内 role 切换两个端点——免费用户请求 musician 一律落 listener。票面格式零改动,1202 GBK 绞碎/票碰撞历史坑全部绕开;jamsoul 侧听众票处理是现成的,零新东西

## 4. 执法层(12 门)

> 1207 欢哥补定门 0:建房=VIP(建房即默认乐手位,要调起 jamsoul,权益上与「上场弹」同轴)。
> 三场景统一交互(1207 欢哥定稿):①建房 ②以合奏者加入已有房间 ③房内听众点击左栏音频链接想出声——
> 全部弹付费界面,一行文案「升级付费用户,解锁更多jamony体验。」+VIP 权益详情。API 侧统一 403 PLAN_REQUIRED,前端一个付费页组件三处触发。

| # | 门 | 位置 | 闸开·免费 | 闸开·VIP |
|---|---|---|---|---|
| 0 | 建立房间 | POST /api/rooms | 403+弹付费页 | 过 |
| 1 | 进房为乐手 | join-room | 403+弹付费页 | 乐手票 |
| 2 | 房内转乐手 | role 切换端点(与 join 同端点) | 403+弹付费页 | 过 |
| 3-6 | 魔盒四件(鼓机/乐谱/program/灵感) | 房内工具入口 | 无权限 | 全量 |
| 7 | 录音启动 | start 端点 | 无权限(=听众) | 5min(读配置) |
| 8 | 公告牌发布 | notice 创建 | 1条/月+信誉门槛 | 不限 |
| 9 | 作品发表 | publish | 无权限 | 过 |
| 10 | 分轨下载 | download | 无权限 | 过 |
| 11 | 效果器机架 | 客户端本地 | 随乐手身份自动(听众无输入轨) | 自动 |

- 门 1 是**物理总闸**:3-6 全活在房内,免费用户进不了乐手位就够不着魔盒——API 门漏,房门不漏(最坏情况=个别 API 门漏=体验瑕疵,非权限事故)
- 门 8 计量:数当月已发条数(账本化频控,sms_codes 同款,重启不丢账);**信誉挂钩**=`restriction≠normal` 砍免费额度,防接码小号薅
- 门 7:`RECORDING_MAX_SECONDS` 常量(server.js:3606)改为读 `plans.vip.limits.record_max_seconds`
- 施工法:grep 全部 POST/PUT/DELETE 端点清单化逐个过(1109 三十端点先例),防天窗

## 5. 支付层

**渠道抽象**(微信留口的实现形态):

```js
// PaymentProvider 接口语义
{ name, createPayment(order), verifyCallback(req), queryOrder(outTradeNo), refund(order) }
// alipay = 第一个实现(当面付/PC网站支付,双通道密钥 1115 已就绪)
// wechat_pay = 占位文件,将来加实现零波及全链
```

**端点**:

- `POST /api/billing/orders`(requireAuth):校验 `plans[plan].listed`+价格存在→建 pending 订单→`createPayment`→返回支付参数
- `GET /api/billing/orders/:id`:前端轮询
- `POST /api/billing/callback/alipay`:验签(RSA2,SDK 封装)→订单 paid→upsert 订阅→回 success
- **掉单补偿**:定时任务扫 pending>5min→`queryOrder` 主动查→按实情落账
- **退款**(第一版 admin 手动):`provider.refund`→订单 refunded→订阅 revoked
- admin 手动赠:`grant {userId, plan, days}`→source=admin_gift 落订阅行

**沙箱计划**:支付宝沙箱(假钱真流程)部署在**旧轻量 staging 机**跑全链——回调需公网可达,不碰生产;回调可达性=场 4 首个验证点(沙箱对 http/IP 的宽松度届时实核)。

**自动续费**:`auto_renew` 字段留位恒 false;2027-11 周期扣款解禁后接,第一版手动续费。

## 6. admin 三页

1. **billing 参数页**:总闸拨杆+plans 编辑(listed/prices/limits)——13 键参数页同款模式
2. **订单页**:流水/筛选/详情/手动退款
3. **订阅页**:按用户查订阅/手动赠/手动收

## 7. 验收剧本(六套,全部可重复跑)

| 剧本 | 内容 | 通过标准 |
|---|---|---|
| A 地基 | 五态(无行/vip/svip/过期/退款)判定断言 | 逐态符合权益表 |
| B 广播 | me 字段+免费号请求 musician 落 listener | 票面角色正确 |
| C 执法矩阵 | 五态×11门×闸开/关 ≈110 断言,脚本化 | 零越权零误拦 |
| D 支付沙箱 | 下单→付→回调→paid→订阅→me 可见;掉单(扣住回调→补偿任务捞回);退款→revoked→60s 后降级 | 全链绿+掉单自愈 |
| E 拨闸演练 | staging 翻 `enabled`,全行为翻转+徽章变价格位 | 瞬时切换无残留 |
| F 实弹终审 | 真实小额→到账→退款(欢哥陪跑,唯一需要他的环节) | 账实相符 |

把握度自评(1207):①95% ②92% ③85% ④沙箱88%/实弹首战预期1-2小坑(外部依赖,变量在支付宝侧) ⑤95%。

## 8. 排场(五场)

| 场 | 内容 | 交付 |
|---|---|---|
| 1 | ①地基+②广播+剧本 A/B | 判定层可验 |
| 2 | ③执法 11 门+剧本 C | 矩阵全绿 |
| 3 | ④a 支付接入(SDK/订单链/回调)+沙箱首跑 | 沙箱链路通 |
| 4 | ④b 剧本 D 全套(掉单/退款)+staging 部署 | 沙箱全绿 |
| 5 | ⑤admin 三页+⑥剧本 E+对账入档 | 全工程收口 |

每场:自测绿→报欢哥终验→改动入仓;**推送统一等「三端同步」口令**。

## 9. 纪律对齐

- **不碰**:jamsoul 音频传输核心(只判票前身份)/房间隔离宪法红线(判定全在 API 层,不进房间进程)/users 主表
- migrations 入档(39→41)+**建表 GRANT jamony_api**(0717 判例)
- 服务器操作走 staging 先验;生产只在 E2E 内网直打验证(302 骗局判例)
- 协议文本升版=落闸前另起一批,不在本工程内
- 弗兰肯斯坦判例常青:web 改动=rm .next 全量 build+BUILD_ID 验 chunk

## 10. 风险登记册

| 风险 | 等级 | 兜底 |
|---|---|---|
| 支付实弹首战 1-2 小坑 | 中(预期内) | 场 3/4 预留轮次;终审剧本 F |
| API 漏门 | 中 | 端点清单化+门 1 物理总闸 |
| 沙箱≠生产脾气 | 中 | 剧本 F 实弹终审兜底 |
| 回调可达性 | 低-中 | staging 首验点,早暴露 |
| 60s 生效延迟 | 无 | 设计口径,与封号同款 |

---

## 施工进度表(跨设备接力看板·每场收口即回写)

| 场 | 机器/日期 | 状态 | 内容与锚点 |
|---|---|---|---|
| 1 地基+广播 | 办公室Win / 1207 | **✅ 代码+集成自测完成(剧本A/B 15绿0红),待欢哥终验+commit** | ①`api/migrations/add-billing.sql`(两表+GRANT+billing_config 初始键,幂等;⚠️实测判例:site_config.key 无唯一约束,ON CONFLICT 改 NOT EXISTS)②判定层区块(BILLING_DEFAULTS/getBillingConfig 60s 缓存 fail-open/PLAN_ALLOWED_ACTIONS/checkEntitlement 唯一真身)③ensureUserCache 子查询携带 plan(五鉴权入口零新查询)④登录双分支+`/api/me` 下发 plan/promo ⑤join 端点票前判定(门1/2,403 PLAN_REQUIRED,闸关零变化)⑥UserInfo 加 plan/promo ⑦用户菜单徽章接真实档位(原硬编码「免费用户」退役,金色调初版待欢哥验)⑧`api/test-billing.js`=剧本A/B 可重跑(五态×闸开闭,幕间等 61s 缓存过期) |
| 环境装备 | 办公室Win / 1207 | **✅ 完成** | 本地 PG16.9 绿色版 `C:\Users\TOJOY\pg16`(898MB,zip 已删);pg_ctl 起停在 5432;角色 jamony_api/jamony_admin+库 jamony 已建;生产 schema-only dump 导入(47 表零报错);**shim 判例:server.js:7446 spawn('jackd') 在无 JACK 环境启动即崩(ENOENT 无人监听)——本地用 `C:\Users\TOJOY\jamony-dev-bin\jack_lsp.exe`(=git true.exe 改名)放 PATH 首位骗过探测,零改生产代码;生产侧该行为潜在 bug 已挂账报批**;起法=`cd api && PATH="/c/Users/TOJOY/jamony-dev-bin:$PATH" node server.js`(3001) |
| 地基 DDL 缺环 | 办公室Win / 1207 | **✅ 已补** | `docs/jamony-schema-snapshot-1207.sql`(3781 行快照入仓,补对账第③面) |
| — 挂账处理 | 1207 | **①已修✅ ②误诊勘误** | ①spawn('jackd') 无 error 监听(server.js:7446)——**已修**(欢哥批):挂接盘侠+日志,本地无 shim 实测崩点变日志点,进程存活;②「site_config.key 无唯一约束」=**grep 误诊**(pg_dump 后置 ALTER 段的 PK 没被模式匹配到,dump:2179 一直在),雷不存在,生产零改动(重复 PK 被库正确拒绝);add-billing.sql 注释已勘误,NOT EXISTS 保留(有 PK 时等价幂等) |
