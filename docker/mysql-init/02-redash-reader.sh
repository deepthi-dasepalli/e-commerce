#!/bin/sh
set -eu

case "$REDASH_MYSQL_PASSWORD" in
  *[!A-Za-z0-9_-]*|'')
    echo "REDASH_MYSQL_PASSWORD may contain only letters, numbers, underscores, and hyphens."
    exit 1
    ;;
esac

mysql --protocol=socket -uroot -p"$MYSQL_ROOT_PASSWORD" <<EOSQL
CREATE USER IF NOT EXISTS 'redash_reader'@'%' IDENTIFIED BY '${REDASH_MYSQL_PASSWORD}';
GRANT SELECT, SHOW VIEW ON beginner_ecommerce.* TO 'redash_reader'@'%';
FLUSH PRIVILEGES;
EOSQL
