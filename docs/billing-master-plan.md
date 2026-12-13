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

## 4. 执法层(1207 欢哥定稿·三检查点收敛版)

> 原 12 门设计被欢哥一击收敛:「其实就这么简单」——录音/jam魔盒/效果器机架/发表作品**全部同源于合奏者身份**,
> 主闸拦住下游即够不着,不重复设门(原方案的「过期挂房续场拦截」=为小概率边缘加熵,否决;
> 宽厚口径:演完本场、挂房随他,发现滥用靠参数化随时收紧)。录音 5min=防滥用常量不动(全档不变已拍板)。

**权益检查点只有三处**:

| 检查点 | 内容 | 状态 |
|---|---|---|
| **A 门组·合奏者身份链** | 建房(POST /api/rooms)/进房为乐手/房内切乐手/调起 jamsoul——三场景统一弹付费页(「升级付费用户，解锁更多jamony体验。」+VIP 权益详情),API 统一 403 PLAN_REQUIRED | ✅ 场 1 已装(join 双分支);建房判定+付费页组件=场 2 |
| **B 门·公告牌** | 独立计量:免费 1条/月+信誉门槛(`restriction≠normal` 砍额度防接码小号);账本化计数(sms_codes 同款);VIP 不限 | 场 2 |
| **C·作品下载** | **1207 晚终稿(欢哥拍板·前置为当前首位工程,付费场 2 搁置)**:①发表卡片加开关「是否允许其他jamony用户下载该作品」(发表人=集体意志代理,默认关)②**详情页下载按钮常驻显示**(欢哥产品定稿):开关关+非参与者→按钮置灰,文案「该作品发表者未开放下载。」——外宣逻辑=不是 jamony 不允许下载,而是发表者未开放;jamony 平台公正公平公开、不从下载谋利③判定序四层:A 作品处于已发表/审核通过态→B 开关(开=全员可下,不分免费付费)→C 关=匹配点击者雪花ID ∈ 参与者(含匿名乐手,ID 匹配与署名显隐/订阅状态无关)→D 服务端 download 端点全判(前端显隐只是显隐,门在服务端)④下载缩混成品(plays 同款文件+同款防直链);**壳监听 will-download 弹系统保存框**(壳现无下载 UI 处理)。执行五件:works 加列 allow_public_download/发表卡开关(加备注**「下载权限选定后不支持更改」**=一次性决定,发表卡明示)/详情 API 下发开关值+is_participant/GET /api/works/:id/download/壳 will-download。E2E 必验:匿名参与者下载权✓非参与者+开关关 403✓。share 落地页(免登录)不出现下载;分轨下载授权(allow_download 房内分轨)不动;两轴正交=checkEntitlement 不碰下载 | **✅ 1207 晚施工+部署+E2E+欢哥验收绿** |

- A 门组是**物理总闸**:魔盒/录音/机架/发表全依赖乐手身份,免费用户进不了乐手位就全部够不着
- 同源口径的意义:发表端点的 G 态闸(有轨∧在房∧授权)管资格真实性,乐手身份管权益档位——免费用户无轨,G 态天然拦死,无需付费门
- **魔盒内层权限模型(1207 晚欢哥探讨定稿,SVIP 时代用)**:外层同源论不动摇;内层=魔盒工具箱内每件工具各有档位——**两层正交**。实现=工具→action 映射字典,判定仍走 checkEntitlement 单点:基础四件共用 'jam_box'(vip 永享),AI 类挂 'ai_tools'(svip 全量/vip 基础量 N 分钟);细拆=加 action 名+字典一行。UI=AI 工具对 VIP 挂「SVIP」角标+点击弹升级页(尝甜头促生单的落点)。**时机=SVIP 上线批(公测后与 AI 乐手同场),现在零改动**(PLAN_ALLOWED_ACTIONS 两 action 已预埋)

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
- **退款**(1209 定案·admin 工具制):成文**不支持退款**(收银台显著标注,点支付=确认动作),用户侧无任何退款入口;admin 两钮=真退(`provider.refund` 全额,退款单号=订单id 幂等→订单 refunded+refunded_at→订阅立即收权+清缓存,操作者/时间/原因必填留痕)+「标记已退款」(渠道商户台手动退后的补账兜底);误扣/支付故障=微信商户平台/支付宝商家中心后手,30秒级人工;**永不折价、永不做部分退款、永不按天退**
- admin 手动赠:`grant {userId, plan, days}`→source=admin_gift 落订阅行

**沙箱计划(1209 作废)**:staging 机已被「生产+闸关」实践淘汰(1023 起生产即调试环境;场3/3.5 含 0.1 元实弹全走此路);场4 不再部署 staging,验收=本地 mock 剧本+生产闸关部署。

**自动续费**:`auto_renew` 字段留位恒 false;2027-11 周期扣款解禁后接,第一版手动续费。**2027 接入时纪律五条(1209 钉死,源自六家投诉尸检:爱奇艺自动续费被投诉2741次/网易云被媒体点名,雷=扣前不显著提醒+开关藏深+关了还扣)**:①扣费前显著提醒(⚠️协议7.4 定稿点名「**短信、站内通知**等」——实现按此规格,App 推送可作补充;现行网监办法18条=「扣费前」,非传说提前5日)②开关显眼直达,一步进一点关立即生效(落点=**付费弹窗身份行旁**,1209 傍晚修订:原「个人主页会员板块」已撤回)③同步告知系统级关闭路径(微信支付→扣款服务/支付宝→免密扣款)④绝不默认勾选;价格+周期+下次扣费日下单页三同示⑤关闭后剩余权益用到期末,不搞「关了立刻降级」报复性设计。

## 6. admin 三页

1. **billing 参数页**:总闸拨杆+plans 编辑(listed/prices/limits)——13 键参数页同款模式
2. **订单页**:流水/筛选/详情/手动退款两钮(真退+标记已退,原因必填留痕;真退依赖场4 退款端点)
3. **订阅页**:按用户查订阅/手动赠/手动收

## 7. 验收剧本(六套,全部可重复跑)

| 剧本 | 内容 | 通过标准 |
|---|---|---|
| A 地基 | 五态(无行/vip/svip/过期/退款)判定断言 | 逐态符合权益表 |
| B 广播 | me 字段+免费号请求 musician 落 listener | 票面角色正确 |
| C 执法矩阵 | 五态×三检查点(A身份链/B公告牌/C下载,若基建已上)×闸开/关,脚本化 | 零越权零误拦 |
| D 支付链(1209 重定位:本地 mock+生产闸关,沙箱已废) | 下单→付→回调→paid→订阅→me 可见;掉单(扣住回调→补偿任务捞回);退款账目链(mock:refunded→收权→降级) | 全链绿+掉单自愈 |
| E 拨闸演练(1209 口径) | 本地矩阵剧本C 已覆盖闸开/关;生产真演练=落闸前夜凌晨批(场6) | 瞬时切换无残留 |
| F 实弹终审 | 真实小额→到账→退款(欢哥陪跑,唯一需要他的环节) | 账实相符 |

把握度自评(1207):①95% ②92% ③85% ④沙箱88%/实弹首战预期1-2小坑(外部依赖,变量在支付宝侧) ⑤95%。

## 8. 排场(五场)

| 场 | 内容 | 交付 |
|---|---|---|
| 1 | ①地基+②广播+剧本 A/B | 判定层可验 |
| **下载工程(前置·1207 晚拍板)** | Mac / 1207 晚 | **当晚施工** | C 检查点五件套+两个 E2E 必验;完成后付费场 2 才续 |
| 2 | ③执法收敛版:建房判定+付费页组件三场景触发+公告牌计量(B门)+剧本 C | 矩阵全绿 |
| 3 | ④a 支付接入(SDK/订单链/回调)+沙箱首跑 | 沙箱链路通 |
| 4(**1209 重排·支付收尾批**) | 收银台不退文案+协议升版1.1.0(付费/不退/自动续费条款**预先写**)+个人主页会员板块(限时免费态)+admin 退款工具+剧本D(掉单段+mock 退款账目链) | 基建同批部署 |
| 5 | admin 三页(参数/订单含退款两钮/订阅 grant+收)+对账入档 | 全工具面收口 |
| 6(**落闸前批**) | 付费页主动入口+收银台视觉终稿+定价拍板+价格徽章图+聚合单码(微信网页授权+支付宝wap签约两个外置前置)+升级差价+生产拨闸真演练 | 落闸就绪 |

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
| **下载工程(前置)** | 家Mac / 1207 晚 | **✅ 施工+部署+E2E 三枪+欢哥验收绿(点击弹保存框·文件名=作品名)** | 八处:①`add-work-download.sql`(allow_public_download 默认关·一次性=全库无 update 路径)②发表端点+发表卡开关(字段重排 名称→简介→风格→版权·开关下「下载权限设定后不支持更改。」·声明改弹窗)③详情+列表端点下发 allowDownload/isParticipant(**C 层=严格 work_authors 匹配,无 publisher 兜底——发表零加权,欢哥拍板**;匿名=身份层雪花恒在;looper user_id=0 永不匹配)④`GET /api/works/:id/download` 判定序 A 审核态(审核中=403 AUDIO_REVIEWING 同 play 原句)/B 开关/C 参与者全在服务端,403 DOWNLOAD_NOT_OPEN「该作品发表者未开放下载。」·文件名=作品发表名逐字(仅 `/\` 替换)⑤详情页操作行(分享右邻)+高光精选卡(分享举报中间)按钮常驻,灰态可点击→内容区居中 toast(`center-toast.tsx`=share「链接已复制」同款盒)⑥壳 will-download 监听(**实测旧壳 3.2.17 默认已弹保存框,新壳=显式加固,随 3.2.18 出包**)。生产已部署: migration+api(md5 59a7c047 两侧等)+web 原子换代 BUILD_ID bUTdb85LnSLH1d5sAkM-G;E2E(靶=rainbowtube 测试作品):匿名参与者 200 字节等长·Content-Disposition UTF-8 正确/非参与者+关 403 文案逐字/开关开 200/布景还原零残留/token 1h 自灭 |
| **2 执法收敛版** | 办公室Win / 1208 | **✅ 施工+剧本C 18绿+生产部署(闸未动)+欢哥弹窗验收绿(「简陋=兜底正常,视觉终稿=落闸批与价格/徽章图同做」)** | 八件:①建房判定(create_room,guardCanPublish 后,处罚类闸先判权益后判)②switch-role 补门(join 两分支外直打可绕——A 门组端点清单收口 rooms/join/switch-role+票端点 role 闸天然拦)③B 门公告牌月额度(checkEntitlement('notice_unlimited')→免费 COUNT notices created_at 自然月·线上线下合并·软删过期全算防「发1删1再发」;**信誉门槛零落码=guardCanPublish 已拦 restricted/demoted/banned 天然兑现,不重复设卡**;⑤拦截文案欢哥定稿「本月免费公告额度(1条)已用完，请升级付费会员。」)④`paywall-modal.tsx` 付费页组件(dialog 同款制式 z-400;文案六件套欢哥逐项批复;变身位已留:横幅→价格,知道了→开通VIP会员,去向=场3)⑤四场景接线(建房/进房乐手/房内切乐手 launchJamsoul/公告牌⑤ reason 行)⑥⑦⑧剧本C `api/test-billing-c.js`(五态×三检查点×闸开关,每幕自清;本地 PG+3001 实跑 18 绿 0 红;⑤文案逐字断言+切乐手被拦后 role 仍 listener 断言)。生产部署:api tar 管道 md5 `2be69a3f` 两侧等+web `FijBf0osQTRWirULhAqTj` 原子换代 login 200;验收法=⭐devtools fetch-patch 伪造 403(真组件真渲染零拨闸)。已入仓 `70280d2a` |
| **3 支付接入** | 办公室Win / 1208 | **✅ 代码全链+mock 剧本 13绿+文案 11 条批+生产部署(闸未动);🌙待欢哥 Mac 三步:UI 验收(patch 剧场)/密钥 8 键落位/0.1 元实弹双通道** | ①渠道层 `api/lib/payment/`(index 环境守卫·密钥缺失警告跳过+mock 仅 PAYMENT_ALLOW_MOCK=1;alipay=官方 SDK pageExecute GET 出支付链接壳开浏览器收银台;wechat=**v3 纯 crypto 自实现**(RSA-SHA256 签名/微信支付公钥验签/AES-256-GCM 回调解密,零第三方);mock=本地全链)②settleOrder 落账唯一真身:幂等(already-*)+金额不符拒落账+**同 plan 续费顺延 period_end 单行不增**(1208 拍板)+跨 plan 新行+**付费即时生效=清 restrictionCache 双键型**(node-pg bigint string+number)③六端点:plans 公开下发(promo/plans/channels 渠道自适应)/orders 下单(listed+价格校验+pending 拒新单)/orders/:id 轮询/callback/alipay(checkNotifySignV2+文本 success)/callback/wechat(rawBody 验签+JSON SUCCESS)/**notify_url=app 域直达生产**(1208 拍板 A 案)/mock-pay(latest 捷径)④掉单补偿 5min 扫 pending>5min→queryOrder⑤前端 paywall-modal v2 收银台态(月/年选择+通道按钮按 channels+QRCode.toDataURL+3s 轮询+5min 超时+done 态;promo=true 公测期零变化)⑥migration `add-billing-pay.sql`(orders_channel_check +mock,生产已执行)⑦剧本 `test-billing-pay.js` 13 绿 0 红。生产:api(alipay-sdk 生产 npm ci 装好)+web `MMSOwKJ0r9z5lHKx-SQWm`。**四拍板**:A 回调直达生产/B 顺延+VIP→SVIP 重新算(升级差价=爱奇艺式挂账拨闸前)/C 双按钮先通(聚合单码=落闸前批,需微信网页授权+支付宝 wap 签约)/D 0.1 元实弹。⭐判例:生产新依赖先传两清单 npm ci 再 restart/剧本清场 FK 先订阅后订单 |
| **3 支付接入·实弹收官** | 家Mac / 1209 | **✅ 三步全绿:UI 验收(patch 剧场)/密钥 10 键落位/0.1 元实弹双通道八枪全链;闸已回关** | **密钥**:norm 层(commit 5c79adc,.env 解析器逐行读→pem 单行存 `\n` 字面量+构造器展开;本地真钥自测 4 绿)+生产 .env 10 键(600,备份 .env.bak-1208pay)。**实弹抓获四 bug 全闭环**:①回调路由 404(notify_url 拼渠道名 `wechat_pay` vs 路由硬编码 `wechat`,一字之差)②verify 签名错位(`(req,buf)`→rawBody 收到 res 对象=验签串拼成 `[object Object]`)③GCM setAuthTag 缺失(final(tag)错误用法)④GCM setAAD 缺失(误传 createDecipheriv 第四参;微信回调 associated_data="transaction" 非空必挂)——⭐判例:Node GCM「Unsupported state or unable to authenticate data」是没设 tag **与** tag 校验失败(密钥错)的合写报错;⭐判例:每段都只在实弹走到那一步才现形,mock/patch 测不出回调链。**支付宝侧**:product_code=FAST_INSTANT_TRADE_PAY 硬必填缺失(收银台 INVALID_PARAMETER);invalid-signature 冤案=聊天复制长 URL 转录损坏(html 跳转文件零转录即过)。**终态形态**(1209 欢哥拍板三摆):支付宝=PC 系统浏览器收银台(qr_pay_mode=2 首屏二维码正形;壳内 Electron 子窗实测白屏=支付宝拒 WebView,UA 伪装也拦,死路;手机二维码+短链方案试验后弃用);微信=弹窗二维码 Native。**壳 3.2.19**:main.js setWindowOpenHandler→shell.openExternal(window.open 一律系统浏览器;Mac dmg c9b18fb3 已装机绿,Win exe 待出)。**双通道实证**:回调主路首航(验签→解密→落账→SUCCESS)/幂等(already-paid)/掉单补偿/订阅落行/plan 即时生效(刷新即 VIP)/弹窗自动「开通成功」 | 
| **3.5 订单生命周期+卡口前移** | 家Mac / 1209 | **✅ 施工+部署+欢哥实测全绿** | **订单生命周期三件套+业界模型**(欢哥令):①同通道同档位 pending 单**复用**(渠道侧同 out_trade_no=同一笔交易:支付宝任意链接同笔任意页可付/微信 v3 同参数同一 code_url;反复点不产生多单——实测连点 3 次零新单)②跨通道/异档位**关旧下新**(渠道 closeOrder 防双付+DB closed;实测支付宝↔微信来回切秒级零拦截)③下单带 15min 过期(微信 time_expire/支付宝 timeout_express)+掉单补偿僵尸清理(pending>15min 查单未付→渠道关单+closed;实测扫码未付单 15min 自动收)④临期补丁(余命<3min 不复用,给完整窗口)。⭐弃「pending 拒新单」(锁死换通道=实弹抓获的产品 bug)。**卡口前移**(欢哥令,体验批):意图起点拦不让用户白劳动——身份类(建房×3 入口:左栏+大厅门牌码右+空态中央/选乐手 doJoin 三路唯一入口)免费+闸开→直接弹收银台;额度类(公告×2 入口:左栏+公告牌页)新端点 GET /api/billing/notice-quota 预查(口径与场2逐字一致);useBillingGate hook(plans 拉取失败=不拦保守方向,服务端 403 权威不动);profile 页入口=纯编辑不占额度不拦;playing 切乐手本就意图起点零改动。**测试数据**:阿郑爷(id2)admin_gift VIP 一行(建房用,已清)+房 ZM6XPTXM 已散(archived);orders 留档 paid×7/closed×13/pending×0;闸回关 enabled=false+prices 空。**未 push**(等三端同步口令);Win 3.2.19 exe 待出 |
| **退款政策定案+场4重排** | 办公室Win / 1209 | **✅ 定案(欢哥七点)** | 成文不退=收银台文案定稿「付费服务为虚拟服务，不支持退款。请确认后再支付。」(支付钮上方显著位,点支付=确认)/无用户侧退款入口/admin 退款两钮工具制(真退+标记已退,留痕必填)/渠道商户台后手(误扣·故障 30 秒级)/账目=立即收权**永不折价**/**不做部分退款**/协议1.1.0+个人主页会员板块前移场4(限时免费态)/自动续费纪律五条钉 2027 条目/剧本E 生产段移落闸前夜/staging 作废。调研底账:六家(网易云/QQ/酷狗/B站/爱奇艺/腾讯视频)成文全不退、实际全被投诉逼着退;最大投诉源=自动续费(2741次)非会员本身;Steam 离散商品模型不可移植;「消耗可查」非本质差异(欢哥纠偏:他们也能查,规模才是不退的真因;我们人工可行=人少) |
| **4 支付收尾批·施工批一** | 办公室Win / 1209 | **✅ 施工+剧本D 21绿+生产部署(闸未动);⏳欢哥验收中** | ①渠道退款三法:alipay trade.refund(同步+fund_change)/wechat v3 refunds(out_refund_no=订单id幂等全额)/mock 真值本重构(markPaid+queryOrder读Map=掉单模拟设施)②admin 两端点(refund=渠道先行→订单refunded+订阅全终止A案立即降free+清缓存;mark-refunded=商户台补账;原因必填留痕;admin-internal钥+本地IP)③reaper 抽 scanPendingOrders 具名函数(行为零变化)④me+planExpiresAt(先算后发)⑤个人主页会员板块(仅本人;2027自动续费开关预留位)⑥收银台不退文案(text-sm 显著位)⑦剧本D test-billing-d.js 五幕 21绿(全链/掉单捞回+僵尸清理/幂等/金额不符拒落账/退款账目链)+pay 回归 13绿(复用断言修正跟进3.5)+me 五步活体(vip 2027-01-08→退款回落)。**生产部署**:api 四件管道+md5等+restart 绿;web 全量 build+tar管道原子换代 BUILD_ID IaciZJwbCyaeJaRWiDqFI+指纹chunk 200;**协议 1.1.1 落库**(新章七·付费服务五条,欢哥改四处:章名精简/7.2「相关支付页面完成付款」/7.4 现行承诺式含短信提醒——2027实现时纪律五条对齐)哈希比特级等。⭐判例:agreements 単 INSERT 走脚本文件生成 SQL(bash 内联 \$body\$ 转义绞碎)/publish=type+version 唯一索引幂等。锚=99272bf5(未push等三端同步) |
| **5 admin 三页** | 家Mac / 1209 晚 | **✅ 施工+本地试验场全链验收+欢哥UI走查三组绿+生产部署+三端同步(闸未动);⏳欢哥生产终验(可选真退款实弹)** | ①api 三 internal 端点:订阅赠(admin_gift 行,同 plan 顺延/异 plan 新行=settleOrder 同款)+订阅收(全 active→revoked+双键型清缓存=退款 A 案口径)+billing config 缓存失效(⭐判例:**site_config 写权只属 BFF/jamony_admin,api 角色仅 SELECT——config 落库在 admin 侧直写(app-version 同款),api 只留 invalidate 清 60s 缓存=拨杆零延迟**)②BFF 七路由(config 读写/orders 列表直连+JOIN 昵称/refund+mark-refunded/grant+revoke 转发+audit 留痕)③前端三页+侧栏三入口(付费参数 superOnly;订单/订阅普通可见;退款/标记/赠/收=super——赠/收权限欢哥未明示,按「动权益与退款同款」归 super)④**权限口径(欢哥拍板):总闸+退款钮=super;订单/订阅页=普通 admin**。**本地验收**(Mac 试验场首战,[[reference-mac-local-dev-env]]):config 写读+缓存零延迟/赠新行+顺延 30+15 天精确/收全终止/mock 渠道退款全链(订单 refunded+订阅终止)全绿;欢哥 UI 走查=订单退款+赠+收+参数保存+拨闸体验三组绿。**生产部署**:api md5 `c41e4909` 双侧等+restart 绿;admin BFF md5 `6ce52469` 等+dist 整体换代(144→102 清死文件,弗兰肯斯坦轻量版拦截)+域名 200;internal 新端点无钥 403(存在+受保护)。三端同步毕:主仓 `4be940eb`/admin `6769287`;对账三面绿(零 migration 零 .env 变化)。文案欢哥预批(弹窗/toast 全清单) |
| **6·定价拍板** | 家Mac / 1209 深夜 | **✅ 定稿(欢哥拍板):VIP 59元/月 · 459元/年(6.5折);SVIP 99/月=期货随AI乐手批** | 论证链:①对标锚=**线下排练房时价30-80元/h**(59/月≈一小时线下价换整月),非K歌app②用户筛选=乐器+声卡物理门槛(设备沉没3k-3w,课时费200-500/节心智)③成本结构:重度(5h/天)全成本~18元/月→毛利69%,年费铁杆(成本216/年)→459毛利53%④年费功能=留存锁人非利润,499(7折)跌破年付激励甜点,459(6.5折)=最后一格⑤**定价在参数页是可逆实验**(一分钟生效),先立高锚后按数据调,降价易涨价难。风险三条=冷启动密度(限免期+免费听众对冲)/Jamulus免费自建替代(壁垒=零配置+公网房+作品链+社区)/学生档留白不首发(未来可出认证优惠,网易云5元先例)。落闸后盯:转化率+上场时长分布。**解锁场6 #3视觉终稿+#4徽章图(数字进收银台/对比表)** |
| **6·升级差价方案定稿(期货)** | 家Mac / 1209 深夜 | **✅ 方案定(欢哥拍板,SVIP上线批施工):VIP→SVIP=剩余时限保留+到期未续自动落回VIP剩余** | 原VIP剩余时限保留;SVIP到期且未续费→自动落回VIP剩余时限;不做折价/退款/按天算——比爱奇艺式干净,不动钱只动订阅状态。落闸时点=随经营性ICP证随机应变(可能先开后等证,合规评估另议) |

## 11. 生产配置对账·1209 补录(③面当场回写)

- **api .env 支付键 10 枚**(值永不进仓):`ALIPAY_APP_ID/ALIPAY_PRIVATE_KEY/ALIPAY_PUBLIC_KEY/WX_PAY_APPID/WX_PAY_MCH_ID/WX_PAY_APIV3_KEY/WX_PAY_PRIVATE_KEY/WX_PAY_SERIAL/WX_PAY_PUB_KEY/WX_PAY_PUB_KEY_ID`;pem 类单行存(换行→字面 `\n`,代码 norm 展开);备份 `.env.bak-1208pay`
- **nginx**:jamony 站(https 块 :103)新增 `location /pay/ { proxy_pass http://127.0.0.1:3001; }`(支付宝支付短链直通 api,绕开 web 层 UA 边墙;手机扫码场景备用);备份 `/root/nginx-bak/jamony.bak-1209pay`
- **migration**:`order-pay-url-1209.sql`(orders 加 pay_url 列)生产已执行,已在仓

## 12. 落闸前挂账·追加(1209 欢哥补点)

- **付费页主动入口**(1209 傍晚定案·落点=**个人主页本人徽章可点击**):徽章即身份明文,点击弹 paywall(与被动触发共用组件:promo=告知页/落闸=收银台,一零件两扇门);弹窗头行=当前身份+有效期(me.planExpiresAt 已就位);V1 仅 isSelf 可点,hover 变亮+「›」affordance;他人徽章不动(简后繁)。**配套撤回**:场4批一所加「个人主页会员板块」撤(欢哥裁定:两字段撑不起独立板块=熵增,徽章已是身份明文)——板块现仍在生产,待徽章方案施工时一并撤;权益详介深化/价格对比表/视觉终稿仍留本批。
- ~~**收银台视觉重设计**(1209 欢哥令:现形态「太简陋」,届时重新设计一番):权益六行/价格档/通道按钮/二维码态/开通成功态全套视觉升级;与主动入口+价格徽章图同批(落闸前视觉终稿批)~~ — **✅1213 欢哥销账:视觉终稿已定(含付款窗口在内)优化完毕**。
- ~~协议升版~~(**1209 已兑现**:1.1.0→1.1.1 落库生效,新章七·付费服务;欢哥四处修改含 7.4 现行承诺式点名「短信、站内通知」——2027 实现时纪律五条提醒方式对齐此规格)。
- ~~个人主页会员板块~~(**1209 傍晚撤回决策**):已随场4批一部署上生产,欢哥复盘=熵增(徽章已承担身份展示),待徽章主动入口施工时撤除;api me.planExpiresAt 保留(喂弹窗头行);**2027 自动续费开关新家=付费弹窗身份行旁**(原「会员板块」口径作废)。

## 13. 聚合码+付费协议终局·1210 补录(③面当场回写)

- **billing_config 生产现态**:enabled=false(闸关,1210 深夜欢哥终关)/vip **monthly=5900·yearly=45900=真实价 59/459 落位**(欢哥经 admin 参数页亲手填+保存,参数编辑路径生产首验绿;开闸即用)/svip listed=false(期货)
- **agreements 新 type**:`membership_agreement` v1.0.0《jamony 付费会员服务协议》(1210 落库欢哥一稿过;30/365 天与 PERIOD_DAYS 同真值/不退留法定+申诉裁量口子/不提自动续费 2027 随《自动续费协议》子文档;/api/agreements 扩 membershipAgreement 字段;收银台码下协议行非必选纯提醒+全文弹窗)
- **api .env**:零新增——OAuth 复用历史键 WX_APPID/WX_APPSECRET(JS-SDK 时代,第 11 节支付键 10 枚之外)
- **聚合码架构判例(全实弹+欢哥虐测)**:①渠道下单**延迟到扫码时**(客户端下单只建 DB 单返 payPage;微信同 out_trade_no 先 Native 后 JSAPI 参数漂移=400)②渠道改绑=同单同号(orderId 恒定)③JSAPI time_expire 锚定订单 created_at+15m(重入幂等)④蒙版信标 BILLING_SCANNED 内存 Map(重新出码必清)⑤通知=退款身份回翻信号弹(unread-count 带标志+上升沿 refreshUser)
- **web 真身判例**:`/root/jamony/web`(pm2 exec cwd);部署验证必带新代码内容特征(grep 特有串),自传自验=闭环假绿
- **wap 终局(1210 深夜欢哥拍板路C)**:不申请(聚合码对 wap 零依赖);官网商品页=条件触发档(支付宝网关变脸才做,料现成)
- **全日战档**:[[session-1210-mac-aggregate-code]]
