-- Row-level security on every member-owned table (defence in depth behind application ownership checks).
-- The API sets app.user_id transaction-locally for each authenticated member request (owner-scope.ts). With it set, a
-- row is visible and writable only when it belongs to that user; without it (admin routes, auth flows before sign-in,
-- the worker, migrations) every row is allowed because those paths are authorized in the application.
-- FORCE applies the policies to the table owner too. Superusers / BYPASSRLS roles are exempt, so production must run
-- as a NOSUPERUSER NOBYPASSRLS role (enforced at startup by runtime-role.ts).

CREATE OR REPLACE FUNCTION shecare_owner_allows(owner uuid) RETURNS boolean
LANGUAGE sql STABLE PARALLEL SAFE AS $$
  SELECT CASE
    WHEN NULLIF(current_setting('app.user_id', true), '') IS NULL THEN true
    ELSE owner = NULLIF(current_setting('app.user_id', true), '')::uuid
  END
$$;

ALTER TABLE "ai_conversations" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "ai_conversations" FORCE ROW LEVEL SECURITY;
CREATE POLICY owner_isolation ON "ai_conversations" USING (shecare_owner_allows("ownerUserId")) WITH CHECK (shecare_owner_allows("ownerUserId"));

ALTER TABLE "ai_feedback" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "ai_feedback" FORCE ROW LEVEL SECURITY;
CREATE POLICY owner_isolation ON "ai_feedback" USING (shecare_owner_allows("ownerUserId")) WITH CHECK (shecare_owner_allows("ownerUserId"));

ALTER TABLE "ai_messages" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "ai_messages" FORCE ROW LEVEL SECURITY;
CREATE POLICY owner_isolation ON "ai_messages" USING (shecare_owner_allows("ownerUserId")) WITH CHECK (shecare_owner_allows("ownerUserId"));

ALTER TABLE "appointments" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "appointments" FORCE ROW LEVEL SECURITY;
CREATE POLICY owner_isolation ON "appointments" USING (shecare_owner_allows("ownerUserId")) WITH CHECK (shecare_owner_allows("ownerUserId"));

ALTER TABLE "bbt_logs" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "bbt_logs" FORCE ROW LEVEL SECURITY;
CREATE POLICY owner_isolation ON "bbt_logs" USING (shecare_owner_allows("ownerUserId")) WITH CHECK (shecare_owner_allows("ownerUserId"));

ALTER TABLE "birth_records" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "birth_records" FORCE ROW LEVEL SECURITY;
CREATE POLICY owner_isolation ON "birth_records" USING (shecare_owner_allows("ownerUserId")) WITH CHECK (shecare_owner_allows("ownerUserId"));

ALTER TABLE "cervical_mucus_logs" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "cervical_mucus_logs" FORCE ROW LEVEL SECURITY;
CREATE POLICY owner_isolation ON "cervical_mucus_logs" USING (shecare_owner_allows("ownerUserId")) WITH CHECK (shecare_owner_allows("ownerUserId"));

ALTER TABLE "clinician_references" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "clinician_references" FORCE ROW LEVEL SECURITY;
CREATE POLICY owner_isolation ON "clinician_references" USING (shecare_owner_allows("ownerUserId")) WITH CHECK (shecare_owner_allows("ownerUserId"));

ALTER TABLE "condition_records" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "condition_records" FORCE ROW LEVEL SECURITY;
CREATE POLICY owner_isolation ON "condition_records" USING (shecare_owner_allows("ownerUserId")) WITH CHECK (shecare_owner_allows("ownerUserId"));

ALTER TABLE "cycle_predictions" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "cycle_predictions" FORCE ROW LEVEL SECURITY;
CREATE POLICY owner_isolation ON "cycle_predictions" USING (shecare_owner_allows("ownerUserId")) WITH CHECK (shecare_owner_allows("ownerUserId"));

ALTER TABLE "document_access_logs" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "document_access_logs" FORCE ROW LEVEL SECURITY;
CREATE POLICY owner_isolation ON "document_access_logs" USING (shecare_owner_allows("ownerUserId")) WITH CHECK (shecare_owner_allows("ownerUserId"));

ALTER TABLE "documents" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "documents" FORCE ROW LEVEL SECURITY;
CREATE POLICY owner_isolation ON "documents" USING (shecare_owner_allows("ownerUserId")) WITH CHECK (shecare_owner_allows("ownerUserId"));

ALTER TABLE "exercise_logs" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "exercise_logs" FORCE ROW LEVEL SECURITY;
CREATE POLICY owner_isolation ON "exercise_logs" USING (shecare_owner_allows("ownerUserId")) WITH CHECK (shecare_owner_allows("ownerUserId"));

ALTER TABLE "feeding_logs" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "feeding_logs" FORCE ROW LEVEL SECURITY;
CREATE POLICY owner_isolation ON "feeding_logs" USING (shecare_owner_allows("ownerUserId")) WITH CHECK (shecare_owner_allows("ownerUserId"));

ALTER TABLE "fertility_logs" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "fertility_logs" FORCE ROW LEVEL SECURITY;
CREATE POLICY owner_isolation ON "fertility_logs" USING (shecare_owner_allows("ownerUserId")) WITH CHECK (shecare_owner_allows("ownerUserId"));

ALTER TABLE "fertility_profiles" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "fertility_profiles" FORCE ROW LEVEL SECURITY;
CREATE POLICY owner_isolation ON "fertility_profiles" USING (shecare_owner_allows("ownerUserId")) WITH CHECK (shecare_owner_allows("ownerUserId"));

ALTER TABLE "flow_observations" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "flow_observations" FORCE ROW LEVEL SECURITY;
CREATE POLICY owner_isolation ON "flow_observations" USING (shecare_owner_allows("ownerUserId")) WITH CHECK (shecare_owner_allows("ownerUserId"));

ALTER TABLE "health_metrics" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "health_metrics" FORCE ROW LEVEL SECURITY;
CREATE POLICY owner_isolation ON "health_metrics" USING (shecare_owner_allows("ownerUserId")) WITH CHECK (shecare_owner_allows("ownerUserId"));

ALTER TABLE "health_reports" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "health_reports" FORCE ROW LEVEL SECURITY;
CREATE POLICY owner_isolation ON "health_reports" USING (shecare_owner_allows("ownerUserId")) WITH CHECK (shecare_owner_allows("ownerUserId"));

ALTER TABLE "hydration_logs" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "hydration_logs" FORCE ROW LEVEL SECURITY;
CREATE POLICY owner_isolation ON "hydration_logs" USING (shecare_owner_allows("ownerUserId")) WITH CHECK (shecare_owner_allows("ownerUserId"));

ALTER TABLE "import_jobs" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "import_jobs" FORCE ROW LEVEL SECURITY;
CREATE POLICY owner_isolation ON "import_jobs" USING (shecare_owner_allows("ownerUserId")) WITH CHECK (shecare_owner_allows("ownerUserId"));

ALTER TABLE "insights" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "insights" FORCE ROW LEVEL SECURITY;
CREATE POLICY owner_isolation ON "insights" USING (shecare_owner_allows("ownerUserId")) WITH CHECK (shecare_owner_allows("ownerUserId"));

ALTER TABLE "lh_tests" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "lh_tests" FORCE ROW LEVEL SECURITY;
CREATE POLICY owner_isolation ON "lh_tests" USING (shecare_owner_allows("ownerUserId")) WITH CHECK (shecare_owner_allows("ownerUserId"));

ALTER TABLE "medication_logs" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "medication_logs" FORCE ROW LEVEL SECURITY;
CREATE POLICY owner_isolation ON "medication_logs" USING (shecare_owner_allows("ownerUserId")) WITH CHECK (shecare_owner_allows("ownerUserId"));

ALTER TABLE "medications" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "medications" FORCE ROW LEVEL SECURITY;
CREATE POLICY owner_isolation ON "medications" USING (shecare_owner_allows("ownerUserId")) WITH CHECK (shecare_owner_allows("ownerUserId"));

ALTER TABLE "menopause_profiles" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "menopause_profiles" FORCE ROW LEVEL SECURITY;
CREATE POLICY owner_isolation ON "menopause_profiles" USING (shecare_owner_allows("ownerUserId")) WITH CHECK (shecare_owner_allows("ownerUserId"));

ALTER TABLE "menopause_symptom_episodes" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "menopause_symptom_episodes" FORCE ROW LEVEL SECURITY;
CREATE POLICY owner_isolation ON "menopause_symptom_episodes" USING (shecare_owner_allows("ownerUserId")) WITH CHECK (shecare_owner_allows("ownerUserId"));

ALTER TABLE "mood_logs" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "mood_logs" FORCE ROW LEVEL SECURITY;
CREATE POLICY owner_isolation ON "mood_logs" USING (shecare_owner_allows("ownerUserId")) WITH CHECK (shecare_owner_allows("ownerUserId"));

ALTER TABLE "nutrition_logs" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "nutrition_logs" FORCE ROW LEVEL SECURITY;
CREATE POLICY owner_isolation ON "nutrition_logs" USING (shecare_owner_allows("ownerUserId")) WITH CHECK (shecare_owner_allows("ownerUserId"));

ALTER TABLE "nutrition_preferences" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "nutrition_preferences" FORCE ROW LEVEL SECURITY;
CREATE POLICY owner_isolation ON "nutrition_preferences" USING (shecare_owner_allows("ownerUserId")) WITH CHECK (shecare_owner_allows("ownerUserId"));

ALTER TABLE "pcos_journal" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "pcos_journal" FORCE ROW LEVEL SECURITY;
CREATE POLICY owner_isolation ON "pcos_journal" USING (shecare_owner_allows("ownerUserId")) WITH CHECK (shecare_owner_allows("ownerUserId"));

ALTER TABLE "period_entries" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "period_entries" FORCE ROW LEVEL SECURITY;
CREATE POLICY owner_isolation ON "period_entries" USING (shecare_owner_allows("ownerUserId")) WITH CHECK (shecare_owner_allows("ownerUserId"));

ALTER TABLE "postpartum_journal" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "postpartum_journal" FORCE ROW LEVEL SECURITY;
CREATE POLICY owner_isolation ON "postpartum_journal" USING (shecare_owner_allows("ownerUserId")) WITH CHECK (shecare_owner_allows("ownerUserId"));

ALTER TABLE "prediction_runs" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "prediction_runs" FORCE ROW LEVEL SECURITY;
CREATE POLICY owner_isolation ON "prediction_runs" USING (shecare_owner_allows("ownerUserId")) WITH CHECK (shecare_owner_allows("ownerUserId"));

ALTER TABLE "pregnancies" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "pregnancies" FORCE ROW LEVEL SECURITY;
CREATE POLICY owner_isolation ON "pregnancies" USING (shecare_owner_allows("ownerUserId")) WITH CHECK (shecare_owner_allows("ownerUserId"));

ALTER TABLE "pregnancy_appointments" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "pregnancy_appointments" FORCE ROW LEVEL SECURITY;
CREATE POLICY owner_isolation ON "pregnancy_appointments" USING (shecare_owner_allows("ownerUserId")) WITH CHECK (shecare_owner_allows("ownerUserId"));

ALTER TABLE "pregnancy_events" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "pregnancy_events" FORCE ROW LEVEL SECURITY;
CREATE POLICY owner_isolation ON "pregnancy_events" USING (shecare_owner_allows("ownerUserId")) WITH CHECK (shecare_owner_allows("ownerUserId"));

ALTER TABLE "pumping_logs" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "pumping_logs" FORCE ROW LEVEL SECURITY;
CREATE POLICY owner_isolation ON "pumping_logs" USING (shecare_owner_allows("ownerUserId")) WITH CHECK (shecare_owner_allows("ownerUserId"));

ALTER TABLE "sleep_logs" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "sleep_logs" FORCE ROW LEVEL SECURITY;
CREATE POLICY owner_isolation ON "sleep_logs" USING (shecare_owner_allows("ownerUserId")) WITH CHECK (shecare_owner_allows("ownerUserId"));

ALTER TABLE "spotting_entries" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "spotting_entries" FORCE ROW LEVEL SECURITY;
CREATE POLICY owner_isolation ON "spotting_entries" USING (shecare_owner_allows("ownerUserId")) WITH CHECK (shecare_owner_allows("ownerUserId"));

ALTER TABLE "symptom_favourites" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "symptom_favourites" FORCE ROW LEVEL SECURITY;
CREATE POLICY owner_isolation ON "symptom_favourites" USING (shecare_owner_allows("ownerUserId")) WITH CHECK (shecare_owner_allows("ownerUserId"));

ALTER TABLE "symptom_logs" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "symptom_logs" FORCE ROW LEVEL SECURITY;
CREATE POLICY owner_isolation ON "symptom_logs" USING (shecare_owner_allows("ownerUserId")) WITH CHECK (shecare_owner_allows("ownerUserId"));

ALTER TABLE "symptom_templates" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "symptom_templates" FORCE ROW LEVEL SECURITY;
CREATE POLICY owner_isolation ON "symptom_templates" USING (shecare_owner_allows("ownerUserId")) WITH CHECK (shecare_owner_allows("ownerUserId"));

ALTER TABLE "treatment_records" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "treatment_records" FORCE ROW LEVEL SECURITY;
CREATE POLICY owner_isolation ON "treatment_records" USING (shecare_owner_allows("ownerUserId")) WITH CHECK (shecare_owner_allows("ownerUserId"));

ALTER TABLE "trigger_observations" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "trigger_observations" FORCE ROW LEVEL SECURITY;
CREATE POLICY owner_isolation ON "trigger_observations" USING (shecare_owner_allows("ownerUserId")) WITH CHECK (shecare_owner_allows("ownerUserId"));

ALTER TABLE "user_custom_symptoms" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "user_custom_symptoms" FORCE ROW LEVEL SECURITY;
CREATE POLICY owner_isolation ON "user_custom_symptoms" USING (shecare_owner_allows("ownerUserId")) WITH CHECK (shecare_owner_allows("ownerUserId"));

ALTER TABLE "article_bookmarks" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "article_bookmarks" FORCE ROW LEVEL SECURITY;
CREATE POLICY owner_isolation ON "article_bookmarks" USING (shecare_owner_allows("userId")) WITH CHECK (shecare_owner_allows("userId"));

ALTER TABLE "auth_sessions" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "auth_sessions" FORCE ROW LEVEL SECURITY;
CREATE POLICY owner_isolation ON "auth_sessions" USING (shecare_owner_allows("userId")) WITH CHECK (shecare_owner_allows("userId"));

ALTER TABLE "consent_records" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "consent_records" FORCE ROW LEVEL SECURITY;
CREATE POLICY owner_isolation ON "consent_records" USING (shecare_owner_allows("userId")) WITH CHECK (shecare_owner_allows("userId"));

ALTER TABLE "data_export_requests" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "data_export_requests" FORCE ROW LEVEL SECURITY;
CREATE POLICY owner_isolation ON "data_export_requests" USING (shecare_owner_allows("userId")) WITH CHECK (shecare_owner_allows("userId"));

ALTER TABLE "deletion_requests" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "deletion_requests" FORCE ROW LEVEL SECURITY;
CREATE POLICY owner_isolation ON "deletion_requests" USING (shecare_owner_allows("userId")) WITH CHECK (shecare_owner_allows("userId"));

ALTER TABLE "entitlements" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "entitlements" FORCE ROW LEVEL SECURITY;
CREATE POLICY owner_isolation ON "entitlements" USING (shecare_owner_allows("userId")) WITH CHECK (shecare_owner_allows("userId"));

ALTER TABLE "notification_category_settings" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "notification_category_settings" FORCE ROW LEVEL SECURITY;
CREATE POLICY owner_isolation ON "notification_category_settings" USING (shecare_owner_allows("userId")) WITH CHECK (shecare_owner_allows("userId"));

ALTER TABLE "notification_deliveries" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "notification_deliveries" FORCE ROW LEVEL SECURITY;
CREATE POLICY owner_isolation ON "notification_deliveries" USING (shecare_owner_allows("userId")) WITH CHECK (shecare_owner_allows("userId"));

ALTER TABLE "notification_preferences" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "notification_preferences" FORCE ROW LEVEL SECURITY;
CREATE POLICY owner_isolation ON "notification_preferences" USING (shecare_owner_allows("userId")) WITH CHECK (shecare_owner_allows("userId"));

ALTER TABLE "notifications" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "notifications" FORCE ROW LEVEL SECURITY;
CREATE POLICY owner_isolation ON "notifications" USING (shecare_owner_allows("userId")) WITH CHECK (shecare_owner_allows("userId"));

ALTER TABLE "payment_transactions" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "payment_transactions" FORCE ROW LEVEL SECURITY;
CREATE POLICY owner_isolation ON "payment_transactions" USING (shecare_owner_allows("userId")) WITH CHECK (shecare_owner_allows("userId"));

ALTER TABLE "subscriptions" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "subscriptions" FORCE ROW LEVEL SECURITY;
CREATE POLICY owner_isolation ON "subscriptions" USING (shecare_owner_allows("userId")) WITH CHECK (shecare_owner_allows("userId"));

ALTER TABLE "support_tickets" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "support_tickets" FORCE ROW LEVEL SECURITY;
CREATE POLICY owner_isolation ON "support_tickets" USING (shecare_owner_allows("userId")) WITH CHECK (shecare_owner_allows("userId"));

ALTER TABLE "user_goals" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "user_goals" FORCE ROW LEVEL SECURITY;
CREATE POLICY owner_isolation ON "user_goals" USING (shecare_owner_allows("userId")) WITH CHECK (shecare_owner_allows("userId"));

ALTER TABLE "user_life_stages" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "user_life_stages" FORCE ROW LEVEL SECURITY;
CREATE POLICY owner_isolation ON "user_life_stages" USING (shecare_owner_allows("userId")) WITH CHECK (shecare_owner_allows("userId"));

ALTER TABLE "user_module_settings" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "user_module_settings" FORCE ROW LEVEL SECURITY;
CREATE POLICY owner_isolation ON "user_module_settings" USING (shecare_owner_allows("userId")) WITH CHECK (shecare_owner_allows("userId"));

ALTER TABLE "user_preferences" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "user_preferences" FORCE ROW LEVEL SECURITY;
CREATE POLICY owner_isolation ON "user_preferences" USING (shecare_owner_allows("userId")) WITH CHECK (shecare_owner_allows("userId"));

ALTER TABLE "user_profiles" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "user_profiles" FORCE ROW LEVEL SECURITY;
CREATE POLICY owner_isolation ON "user_profiles" USING (shecare_owner_allows("userId")) WITH CHECK (shecare_owner_allows("userId"));
