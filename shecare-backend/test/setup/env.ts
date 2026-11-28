/** Integration tests run against a real PostgreSQL database and Redis (§22.1), isolated from development data. */
process.env.NODE_ENV = 'test';
process.env.DATABASE_URL = process.env.TEST_DATABASE_URL ?? 'postgresql://shecare:shecare_local_dev@localhost:5432/shecare_app_test?schema=public';
process.env.REDIS_URL = process.env.TEST_REDIS_URL ?? 'redis://localhost:6379/6';
process.env.APP_URL = 'http://localhost:3000';
process.env.API_URL = 'http://localhost:4000';
process.env.CORS_ORIGINS = 'http://localhost:3000';
process.env.SESSION_SECRET = 'test-only-session-secret-0123456789abcdef0123';
process.env.DATA_ENCRYPTION_KEY = Buffer.alloc(32, 7).toString('base64');
process.env.STORAGE_DRIVER = 'local';
process.env.STORAGE_SIGNING_SECRET = 'test-only-storage-secret-0123456789abcdef';
process.env.MAIL_DRIVER = 'memory';
process.env.MALWARE_SCANNER = 'signature-only';
process.env.SWAGGER_ENABLED = 'true';
process.env.STRIPE_SECRET_KEY = 'sk_test_dummy_for_signature_tests';
process.env.STRIPE_WEBHOOK_SECRET = 'whsec_test_secret';
process.env.LOG_LEVEL = 'silent';
