#!/bin/bash
# jamony api 部署(1225 阶段2 新立:api 历来手打 rsync,正法化+双轨)
# 双轨(欢哥1224拍板):默认=staging 轻量机(验收岗);--prod=生产 ECS(小改直上,或轻量验收毕的转正)
# 流程:rsync server.js → 语法守卫(node --check) → pm2 restart → 活体探针(feed 200)
# 铁律:真身树=pm2 cwd 对表(/var/www/jamony/api——1121/1214/1215 三犯教训);不 --delete
# 用法: deploy/deploy-api.sh [--prod] [同批附带源码路径...]  # lib/ 等附属件按需带
#   例: deploy/deploy-api.sh                          # 部署轻量
#       deploy/deploy-api.sh --prod                   # 部署生产
#       deploy/deploy-api.sh --prod lib/foo.js         # 生产+附带件
set -e
REPO="$(cd "$(dirname "$0")/.." && pwd)"
TARGET=staging
[ "$1" = "--prod" ] && { TARGET=prod; shift; }

if [ "$TARGET" = "prod" ]; then
  SRV=root@123.57.33.130
  TAG="生产ECS"
else
  SRV=root@39.96.30.128
  TAG="轻量staging"
fi

# 0) 本地守卫:语法必须先过,不带上不了车
node --check "$REPO/api/server.js" || { echo "FATAL: 本地 server.js 语法错误,禁止部署"; exit 9; }

# 1) server.js 上车
rsync -a "$REPO/api/server.js" "$SRV:/var/www/jamony/api/server.js"

# 2) 附带件(参数=仓库相对路径,自动剥 api/ 前缀)
for f in "$@"; do
  [ -f "$REPO/$f" ] || { echo "FATAL: 附带件不存在 $f"; exit 9; }
  rsync -a "$REPO/$f" "$SRV:/var/www/jamony/api/${f#api/}"
done

# 3) 服务器侧:语法守卫→真身核→重启→活体探针
ssh "$SRV" "
set -e
cd /var/www/jamony/api
node --check server.js || { echo 'FATAL: 服务器侧语法错误(疑似传输损)'; exit 9; }
REAL=\$(readlink /proc/\$(pm2 pid jamony-api)/cwd 2>/dev/null)
[ \"\$REAL\" = \"/var/www/jamony/api\" ] || { echo \"FATAL: pm2真身不在期望树: \$REAL——1121/1214/1215 三犯,停\"; exit 9; }
export PATH=\$PATH:/usr/local/bin
pm2 restart jamony-api >/dev/null
sleep 2
CODE=\$(curl -s -o /dev/null -w '%{http_code}' http://127.0.0.1:3001/api/version/latest)
[ \"\$CODE\" = \"200\" ] || { echo \"FATAL: 活体探针失败(HTTP \$CODE)\"; exit 9; }
md5sum server.js | awk '{print \"已上线: \" \$1}'
echo 'api 部署毕'
"
