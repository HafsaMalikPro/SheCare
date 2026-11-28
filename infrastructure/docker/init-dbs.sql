-- Extra databases for migration drift checks, integration tests and E2E (each isolated from development data).
CREATE DATABASE shecare_app_shadow OWNER shecare;
CREATE DATABASE shecare_app_test OWNER shecare;
CREATE DATABASE shecare_app_e2e OWNER shecare;
