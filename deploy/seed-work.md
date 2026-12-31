# seed-work —— 作品库铺设施工法(0101 定稿)

首件「深夜街头」实弹验收绿(欢哥:可分享/可试听/信息完整)后固化。
以后每插一件 = 填一个 JSON + 跑一条命令。

## 三件套

- `deploy/seed-work.js` —— 施工脚本(配置驱动,dry-run 可预览)
- `deploy/works-seed/*.json` —— 每件作品的配置(留档=可复现可审计)
- 本手册

## 用法

```bash
node deploy/seed-work.js deploy/works-seed/0101-深夜街头.json --dry-run   # 预览 SQL,不写库
node deploy/seed-work.js deploy/works-seed/0101-深夜街头.json             # 实弹:传音频+写库+双侧核对
```

## 施工五步(每件)

1. 选素材(筛选八条见下),放桌面「jamony初始作品库铺设」,欢哥听感过
2. 欢哥点名乐手(或按建议:乐器画像配假号;鼓=user_id 0 的 jamony-looper)
3. 写配置 JSON(命名 `MMDD-作品名.json`),`publishedAt` 选过去某天合理时刻
4. dry-run 看预览(时间轴/署名/目录)→ 实弹
5. 欢哥作品库验收(找到/能播/署名主页乐器对上)

## 配置字段

| 字段 | 说明 |
|---|---|
| mp3 | 本地素材绝对路径 |
| title / style / description | 作品名(<=100)/风格/介绍一句(<=200) |
| publishedAt | 发表时刻,过去时刻,ISO 带时区(雪花 id、时间线、目录名全由它推导) |
| publisher | 发表人 user_id(须在 authors 内) |
| authors | 数组,顺序=分轨顺序;`{"user_id":N}`;0=jamony-looper(system轨);`is_anonymous:true`=匿名乐手行(user_id 仍须真实存在,展示匿名) |
| roomName | 房间名 |
| plays | 播放数(0~15;likes/comments 恒 0=冷启动) |
| copyright_type | 默认「原创」 |
| has_drum_track | 默认按 authors 含 0 号自动判定 |

## 脚本自动处理(勿手改产物)

雪花 id(时间位=publishedAt,排序/追溯自洽)/ afinfo 实测时长 / safeTitle 与落盘目录 /
rooms+recording_sessions 连带行(时间线比例:建房-39min→录音-6min→发表→+6min散场) /
mix_params 快照(tracks+client_audit,looper=system轨豁免)/ 防撞(server_port=max+1、
session id=max+1+setval、room_code 随机查重、track_id=max+1)/ cover_gradient 随机 /
asr_task_id 形状一致(md5)/ 音频 md5 双侧核对 / 回滚语句打印在尾部

## 素材筛选八条(欢哥口径)

1. CC0 / 无署名义务授权
2. ≤5 分钟整曲直用,不裁
3. 无人声(含开场对话/报幕)
4. 无打击乐器(署 jamony-looper 的除外)
5. 不要滑棒吉他
6. 编制限:吉他、贝斯、键盘类
7. 风格限:民谣、布鲁斯、摇滚、金属、流行
8. 音质要"糙":业余自录感,不要录音棚级

素材源:archive.org(CC0 池,`licenseurl:(*zero*)` 高级搜索+metadata API 看编制)。
第一件素材:Grunge Rock Nostalgia Jam(Keith Charles Johnson,CC0)。

## 首件实弹记录(深夜街头)

- work id=127279378432123 / room id=127269888000007 / session id=230(手工插入,脚本由此固化)
- 署名:rust.string(电吉他,发表人)+ 失真洁癖(贝斯)+ jamony-looper(打击)
- 2026-12-26(周六)23:41 发表,plays=5,零互动
- 验收:欢哥 0101 过目——可分享/可试听/信息完整 ✅
- 本件回滚(如需):
  `DELETE FROM works WHERE id=127279378432123; DELETE FROM recording_sessions WHERE id=230; DELETE FROM rooms WHERE id=127269888000007;`
  `ssh root@123.57.33.130 "rm -rf '/var/jamony/works/202612262341_user30_深夜失真即兴_230'"`

## 纪律

- 只插生产库(真数据,轻量不补——与假号翻新同判例)
- 每件配置 JSON 入仓留档;时间轴散布别扎堆(同夜≤2 件)
- 测试作品清场是独立批次(另案),与本流程无关
