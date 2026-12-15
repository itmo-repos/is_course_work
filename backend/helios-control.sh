#!/bin/sh
set -eu

APP_DIR=/home/studs/s467669/seedbank-backend
ACTION=${1:?Usage: helios-control.sh deploy|restart|status|stop|clean-db|reset-db}
ENV_FILE="$HOME/.config/seedbank/backend.env"
FRONTEND_DIR="$HOME/seedbank-frontend"
NODE_RUNTIME="$HOME/seedbank-frontend-runtime/root/usr/local"
BACKEND_URL="http://127.0.0.1:46701"
FRONTEND_URL="http://127.0.0.1:46702"
HEALTH_PATH="/api/samples?species=__seedbank_health__"

running() {
    [ -s "$APP_DIR/backend.pid" ] && kill -0 "$(cat "$APP_DIR/backend.pid")" 2>/dev/null
}

stop() {
    if running; then
        kill "$(cat "$APP_DIR/backend.pid")"
        while running; do sleep 1; done
    fi
    rm -f "$APP_DIR/backend.pid"
}

frontend_pid() {
    sockstat -l -4 | awk -v user="$(id -un)" '
        $1 == user && $6 == "127.0.0.1:46702" { print $3; exit }
    '
}

stop_frontend() {
    pid=$(frontend_pid)
    [ -n "$pid" ] || return 0

    # Останавливаем Next.js только из каталога развёртываний Seedbank.
    cwd=$(procstat -f "$pid" | awk '$3 == "cwd" { print $NF; exit }')
    case "$cwd" in
        "$FRONTEND_DIR"/*) ;;
        *) echo "Port 46702 is used outside $FRONTEND_DIR" >&2; return 1 ;;
    esac

    kill "$pid"
    for attempt in 1 2 3 4 5; do
        if ! kill -0 "$pid" 2>/dev/null; then
            echo "Frontend stopped"
            return 0
        fi
        sleep 1
    done
    echo "Frontend did not stop (PID $pid)" >&2
    return 1
}

wait_for_http() {
    url=$1
    service_pid=$2
    for attempt in $(seq 1 30); do
        kill -0 "$service_pid" 2>/dev/null || return 1
        if curl -fs --max-time 2 -o /dev/null "$url"; then
            return 0
        fi
        sleep 1
    done
    return 1
}

start_frontend() {
    release_dir=$1
    stop_frontend
    cd "$release_dir"
    LD_LIBRARY_PATH="$NODE_RUNTIME/lib" HOSTNAME=127.0.0.1 PORT=46702 \
        nohup "$NODE_RUNTIME/bin/node" server.js >> frontend.log 2>&1 </dev/null &
    new_pid=$!
    if wait_for_http "$FRONTEND_URL$HEALTH_PATH" "$new_pid"; then
        echo "Frontend started (PID $new_pid), HTTP: $FRONTEND_URL. Log: $release_dir/frontend.log"
    else
        kill "$new_pid" 2>/dev/null || true
        echo "Frontend failed to start. Log: $release_dir/frontend.log" >&2
        return 1
    fi
}

case "$ACTION" in
    deploy)
        release=${2:?Missing release ID}
        case "$release" in
            release-*) ;;
            *) echo "Invalid release ID" >&2; exit 1 ;;
        esac
        case "$release" in
            *[!a-z0-9-]*) echo "Invalid release ID" >&2; exit 1 ;;
        esac
        release_dir="$FRONTEND_DIR/$release"
        [ -r "$release_dir/server.js" ] && [ -r "$APP_DIR/$release.jar" ] || {
            echo "Incomplete release: $release" >&2; exit 1;
        }
        LD_LIBRARY_PATH="$NODE_RUNTIME/lib" "$NODE_RUNTIME/bin/node" --version
        [ -r "$ENV_FILE" ] || { echo "Missing backend settings: $ENV_FILE" >&2; exit 1; }
        stop
        mv -f "$APP_DIR/$release.jar" "$APP_DIR/backend.jar"
        sh "$APP_DIR/helios-control.sh" restart
        start_frontend "$release_dir"
        ;;
    clean-db|reset-db)
        set -a
        . "$ENV_FILE"
        set +a
        export PGPASSWORD="$SPRING_DATASOURCE_PASSWORD"
        stop
        cd "$APP_DIR/sql"
        echo 'Пересоздаём таблицы проекта в studs, схема s467669 (старые данные удаляются)'
        psql -X -w -h 127.0.0.1 -U s467669 -d studs -v ON_ERROR_STOP=1 \
            -c 'SET search_path TO s467669' \
            -f 06_drop.sql -f 01_create.sql -f 02_triggers.sql \
            -f 03_functions.sql -f 04_indexes.sql
        if [ "$ACTION" = reset-db ]; then
            echo 'Загружаем тестовые данные'
            psql -X -w -h 127.0.0.1 -U s467669 -d studs -v ON_ERROR_STOP=1 \
                -c 'SET search_path TO s467669' -f 05_fill.sql
        fi
        sh "$APP_DIR/helios-control.sh" restart
        ;;
    status)
        exit_status=0
        if running && curl -fs --max-time 2 -o /dev/null "$BACKEND_URL$HEALTH_PATH"; then
            echo "Backend is ready on $BACKEND_URL"
        else
            echo "Backend is not ready"
            exit_status=1
        fi
        if [ -n "$(frontend_pid)" ] && curl -fs --max-time 2 -o /dev/null "$FRONTEND_URL$HEALTH_PATH"; then
            echo "Frontend is ready on $FRONTEND_URL"
        else
            echo "Frontend is not ready"
            exit_status=1
        fi
        exit "$exit_status"
        ;;
    stop)
        stop
        echo "Backend stopped"
        stop_frontend
        ;;
    restart)
        [ -r "$ENV_FILE" ] || { echo "Create $ENV_FILE with the backend settings first" >&2; exit 1; }
        [ -r "$APP_DIR/backend.jar" ] || { echo "Missing $APP_DIR/backend.jar; run publishHelios first" >&2; exit 1; }
        stop
        cd "$APP_DIR"
        set -a
        . "$ENV_FILE"
        set +a
        nohup java -Xms64m -Xmx512m -jar backend.jar --server.address=127.0.0.1 --server.port=46701 >> backend.log 2>&1 </dev/null &
        echo "$!" > "$APP_DIR/backend.pid"
        if wait_for_http "$BACKEND_URL$HEALTH_PATH" "$(cat "$APP_DIR/backend.pid")"; then
            echo "Backend started (PID $(cat "$APP_DIR/backend.pid")), HTTP: 127.0.0.1:46701. Log: $APP_DIR/backend.log"
        else
            stop
            echo "Backend failed to start; check $APP_DIR/backend.log" >&2
            exit 1
        fi
        ;;
    *)
        echo "Unknown action: $ACTION" >&2
        exit 2
        ;;
esac
