# Load-test environment: its own database / Redis DB. Source from the repository root: `source qa/load/env.load.sh`.
source qa/env.sh || return 1
export DATABASE_URL='postgresql://shecare:shecare_local_dev@localhost:5432/shecare_app_load?schema=public'
export REDIS_URL=redis://localhost:6379/9
export LOG_LEVEL=warn
export MAIL_OUTBOX_DIR=$HOME/.shecare/load/mail
export STORAGE_LOCAL_ROOT=$HOME/.shecare/load/storage
