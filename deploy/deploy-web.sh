#!/bin/bash
# jamony web 部署(Mac 部署路径;Win 侧无 rsync,走 tar 管道另案)
# 铁律:绝不 rsync --delete(deploy-workflow 判例,曾删 web 源码)
# 守卫:本地+服务器双侧验 BUILD_ID(1205 deploy 事故判例:TS 挂的坏 build 被无守卫脚本照常切换,清空生产 .next)
# 换代:产物传 .next.staging → 原子切换 → 验证;失败自动回滚,成功自清回滚位(不留座——1205 欢哥令:换代残留即清)
# 双轨(欢哥1224拍板,1225阶段2):默认=staging 轻量机(验收岗);--prod=生产 ECS
# 用法: deploy/deploy-web.sh [--prod] [仓库相对源码路径...]   # 先跑 deploy/build-web.sh 出产物
#   例: deploy/deploy-web.sh web/components/jamony/board-page.tsx
#       deploy/deploy-web.sh --prod web/components/jamony/board-page.tsx
set -e
REPO="$(cd "$(dirname "$0")/.." && pwd)"
TARGET=staging
[ "$1" = "--prod" ] && { TARGET=prod; shift; }
if [ "$TARGET" = "prod" ]; then
  SRV=root@123.57.33.130
else
  SRV=root@39.96.30.128
fi
STAGE=.next.staging

# 0) 本地守卫
[ -f "$REPO/web/.next/BUILD_ID" ] || { echo "FATAL: 本地 BUILD_ID 缺失,先跑 deploy/build-web.sh"; exit 9; }

# 1) 源码同步(参数=仓库相对路径,自动剥 web/ 前缀落服务器真身)
for f in "$@"; do
  [ -f "$REPO/$f" ] || { echo "FATAL: 源码件不存在 $f"; exit 9; }
  rsync -a "$REPO/$f" "$SRV:/root/jamony/web/${f#web/}"
done

# 2) 产物传换代目录(全新目录,不碰现役)
ssh "$SRV" "cd /root/jamony/web && rm -rf $STAGE && mkdir -p $STAGE"
rsync -a "$REPO/web/.next/" "$SRV:/root/jamony/web/$STAGE/"

# 3) 服务器守卫+原子切换+验证+自清/自动回滚
ssh "$SRV" "
set -e
cd /root/jamony/web
[ -f $STAGE/BUILD_ID ] || { echo 'FATAL: 服务器侧 BUILD_ID 缺失'; exit 9; }
echo \"上线 BUILD_ID: \$(cat $STAGE/BUILD_ID)\"
mv .next .next.rollback
mv $STAGE .next
pm2 restart jamony-web >/dev/null
sleep 2
CODE=\$(curl -s -o /dev/null -w '%{http_code}' http://127.0.0.1:3000/login)
if [ \"\$CODE\" = \"200\" ]; then
  rm -rf .next.rollback
  echo '验证绿(login 200),回滚位已自清'
else
  mv .next ${STAGE}.bad && mv .next.rollback .next
  pm2 restart jamony-web >/dev/null
  echo \"FATAL: 验证失败(HTTP \$CODE),已自动回滚,坏产物留 ${STAGE}.bad 待查\"
  exit 9
fi
curl -s -o /dev/null -w 'home:%{http_code} (302=强登录正常)\n' http://127.0.0.1:3000/
"
echo "DEPLOY DONE($TARGET)"
