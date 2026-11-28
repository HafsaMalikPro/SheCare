# Isolated QA environment for real-browser testing (docs/MOCK_TEST_DATA_REPORT.md).
# Dedicated database / Redis DB / ports / folders: development and production data are never touched.
# Development configuration (NODE_ENV=development): real rate limits, CSRF, sessions and validation all apply.
# QA_RUN selects a separate, freshly created run environment (own DB, Redis DB, mail and storage folders) so a
# clean run never needs to reset an existing database. Default: the original QA environment.
QA_RUN=${QA_RUN:-qa}
export NODE_ENV=development
export PORT=4300
export APP_URL=http://localhost:3300
export API_URL=http://localhost:4300
export CORS_ORIGINS=http://localhost:3300
export DATABASE_URL='postgresql://shecare:shecare_local_dev@localhost:5432/shecare_app_'"${QA_RUN}"'?schema=public'
export REDIS_URL=redis://localhost:6379/${QA_REDIS_DB:-8}
export SESSION_SECRET=dev-only-qa-session-secret-0123456789abcdef0123
export DATA_ENCRYPTION_KEY=$(printf 'qa-only-encryption-key-32-bytes!' | base64)
export STORAGE_DRIVER=local
export STORAGE_LOCAL_ROOT=$HOME/.shecare/${QA_RUN}/storage
# Signed file URLs go through the web app's same-origin /api/v1 rewrite.
export STORAGE_LOCAL_URL_BASE=http://localhost:3300
export STORAGE_SIGNING_SECRET=dev-only-qa-storage-secret-0123456789abcdef
export MAIL_DRIVER=outbox
export MAIL_OUTBOX_DIR=$HOME/.shecare/${QA_RUN}/mail
export MALWARE_SCANNER=signature-only
export SWAGGER_ENABLED=true
export AI_PROVIDER=none
export LOG_LEVEL=info
# Web (next dev) settings
export API_INTERNAL_URL=http://localhost:4300
export NEXT_PUBLIC_SITE_URL=http://localhost:3300
