import { sql } from "drizzle-orm";
import { db } from "@/db";

const SCHEMA_STATEMENTS = [
  `CREATE TABLE IF NOT EXISTS "users" (
    "id" serial PRIMARY KEY NOT NULL,
    "email" text NOT NULL UNIQUE,
    "password_hash" text,
    "name" text NOT NULL,
    "native_lang" text DEFAULT 'en' NOT NULL,
    "goal" text DEFAULT 'conversation' NOT NULL,
    "target_level" text DEFAULT 'C1' NOT NULL,
    "role" text DEFAULT 'learner' NOT NULL,
    "is_guest" boolean DEFAULT false NOT NULL,
    "avatar" text DEFAULT '🦜' NOT NULL,
    "xp" integer DEFAULT 0 NOT NULL,
    "streak" integer DEFAULT 0 NOT NULL,
    "last_study_date" text,
    "minutes_studied" integer DEFAULT 0 NOT NULL,
    "created_at" timestamp with time zone DEFAULT now() NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS "sessions" (
    "id" text PRIMARY KEY NOT NULL,
    "user_id" integer NOT NULL REFERENCES "users"("id") ON DELETE cascade,
    "expires_at" timestamp with time zone NOT NULL,
    "created_at" timestamp with time zone DEFAULT now() NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS "levels" (
    "id" text PRIMARY KEY NOT NULL,
    "title_en" text NOT NULL,
    "title_ar" text NOT NULL,
    "description_en" text NOT NULL,
    "description_ar" text NOT NULL,
    "order_index" integer NOT NULL,
    "status" text DEFAULT 'published' NOT NULL,
    "color" text DEFAULT 'violet' NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS "units" (
    "id" serial PRIMARY KEY NOT NULL,
    "level_id" text NOT NULL REFERENCES "levels"("id") ON DELETE cascade,
    "title_en" text NOT NULL,
    "title_ar" text NOT NULL,
    "description_en" text NOT NULL,
    "description_ar" text NOT NULL,
    "order_index" integer NOT NULL,
    "status" text DEFAULT 'published' NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS "lessons" (
    "id" serial PRIMARY KEY NOT NULL,
    "slug" text NOT NULL UNIQUE,
    "unit_id" integer NOT NULL REFERENCES "units"("id") ON DELETE cascade,
    "title_en" text NOT NULL,
    "title_ar" text NOT NULL,
    "summary_en" text NOT NULL,
    "summary_ar" text NOT NULL,
    "cefr" text NOT NULL,
    "order_index" integer NOT NULL,
    "minutes" integer DEFAULT 10 NOT NULL,
    "objectives" jsonb DEFAULT '[]'::jsonb NOT NULL,
    "content" jsonb NOT NULL,
    "published" boolean DEFAULT true NOT NULL,
    "created_at" timestamp with time zone DEFAULT now() NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS "progress" (
    "id" serial PRIMARY KEY NOT NULL,
    "user_id" integer NOT NULL REFERENCES "users"("id") ON DELETE cascade,
    "lesson_id" integer NOT NULL REFERENCES "lessons"("id") ON DELETE cascade,
    "completed" boolean DEFAULT false NOT NULL,
    "best_score" integer DEFAULT 0 NOT NULL,
    "attempts" integer DEFAULT 0 NOT NULL,
    "last_studied_at" timestamp with time zone DEFAULT now() NOT NULL
  )`,
  `CREATE UNIQUE INDEX IF NOT EXISTS "progress_user_lesson" ON "progress" USING btree ("user_id","lesson_id")`,
  `CREATE TABLE IF NOT EXISTS "vocabulary" (
    "id" serial PRIMARY KEY NOT NULL,
    "user_id" integer NOT NULL REFERENCES "users"("id") ON DELETE cascade,
    "spanish" text NOT NULL,
    "arabic" text NOT NULL,
    "english" text NOT NULL,
    "part_of_speech" text DEFAULT 'noun' NOT NULL,
    "cefr" text DEFAULT 'A1' NOT NULL,
    "example_es" text DEFAULT '' NOT NULL,
    "example_en" text DEFAULT '' NOT NULL,
    "notes" text DEFAULT '' NOT NULL,
    "created_at" timestamp with time zone DEFAULT now() NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS "review_cards" (
    "id" serial PRIMARY KEY NOT NULL,
    "user_id" integer NOT NULL REFERENCES "users"("id") ON DELETE cascade,
    "vocabulary_id" integer NOT NULL REFERENCES "vocabulary"("id") ON DELETE cascade,
    "ease" real DEFAULT 2.5 NOT NULL,
    "interval_days" integer DEFAULT 0 NOT NULL,
    "repetitions" integer DEFAULT 0 NOT NULL,
    "lapses" integer DEFAULT 0 NOT NULL,
    "due_at" timestamp with time zone DEFAULT now() NOT NULL,
    "last_grade" integer
  )`,
  `CREATE UNIQUE INDEX IF NOT EXISTS "review_user_word" ON "review_cards" USING btree ("user_id","vocabulary_id")`,
  `CREATE TABLE IF NOT EXISTS "practice_cards" (
    "id" serial PRIMARY KEY NOT NULL,
    "user_id" integer NOT NULL REFERENCES "users"("id") ON DELETE cascade,
    "lesson_id" integer NOT NULL REFERENCES "lessons"("id") ON DELETE cascade,
    "word_index" integer NOT NULL,
    "ease" real DEFAULT 2.5 NOT NULL,
    "interval_days" integer DEFAULT 0 NOT NULL,
    "repetitions" integer DEFAULT 0 NOT NULL,
    "lapses" integer DEFAULT 0 NOT NULL,
    "correct_count" integer DEFAULT 0 NOT NULL,
    "incorrect_count" integer DEFAULT 0 NOT NULL,
    "due_at" timestamp with time zone DEFAULT now() NOT NULL,
    "last_practiced_at" timestamp with time zone DEFAULT now() NOT NULL
  )`,
  `CREATE UNIQUE INDEX IF NOT EXISTS "practice_card_user_lesson_word" ON "practice_cards" USING btree ("user_id","lesson_id","word_index")`,
  `CREATE TABLE IF NOT EXISTS "practice_sessions" (
    "id" text PRIMARY KEY NOT NULL,
    "user_id" integer NOT NULL REFERENCES "users"("id") ON DELETE cascade,
    "question_count" integer NOT NULL,
    "correct_count" integer NOT NULL,
    "hinted_count" integer DEFAULT 0 NOT NULL,
    "duration_seconds" integer DEFAULT 0 NOT NULL,
    "breakdown" jsonb DEFAULT '[]'::jsonb NOT NULL,
    "completed_at" timestamp with time zone DEFAULT now() NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS "conversation_progress" (
    "id" serial PRIMARY KEY NOT NULL,
    "user_id" integer NOT NULL REFERENCES "users"("id") ON DELETE cascade,
    "conversation_id" text NOT NULL,
    "day" text NOT NULL,
    "best_score" integer DEFAULT 0 NOT NULL,
    "attempts" integer DEFAULT 0 NOT NULL,
    "turns_spoken" integer DEFAULT 0 NOT NULL,
    "last_practiced_at" timestamp with time zone DEFAULT now() NOT NULL
  )`,
  `CREATE UNIQUE INDEX IF NOT EXISTS "conversation_progress_user_conv_day" ON "conversation_progress" USING btree ("user_id","conversation_id","day")`,
  `CREATE TABLE IF NOT EXISTS "learning_plans" (
    "id" serial PRIMARY KEY NOT NULL,
    "user_id" integer NOT NULL UNIQUE REFERENCES "users"("id") ON DELETE cascade,
    "start_date" text NOT NULL,
    "total_days" integer DEFAULT 150 NOT NULL,
    "daily_minutes" integer DEFAULT 25 NOT NULL,
    "pace" text DEFAULT 'balanced' NOT NULL,
    "created_at" timestamp with time zone DEFAULT now() NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS "activities" (
    "id" serial PRIMARY KEY NOT NULL,
    "user_id" integer NOT NULL REFERENCES "users"("id") ON DELETE cascade,
    "day" text NOT NULL,
    "minutes" integer DEFAULT 0 NOT NULL,
    "xp" integer DEFAULT 0 NOT NULL,
    "lessons" integer DEFAULT 0 NOT NULL,
    "exercises" integer DEFAULT 0 NOT NULL,
    "correct" integer DEFAULT 0 NOT NULL
  )`,
  `CREATE UNIQUE INDEX IF NOT EXISTS "activity_user_day" ON "activities" USING btree ("user_id","day")`,
  `CREATE TABLE IF NOT EXISTS "achievements" (
    "id" serial PRIMARY KEY NOT NULL,
    "user_id" integer NOT NULL REFERENCES "users"("id") ON DELETE cascade,
    "code" text NOT NULL,
    "unlocked_at" timestamp with time zone DEFAULT now() NOT NULL
  )`,
  `CREATE UNIQUE INDEX IF NOT EXISTS "achievement_user_code" ON "achievements" USING btree ("user_id","code")`,
  `CREATE TABLE IF NOT EXISTS "translations" (
    "id" serial PRIMARY KEY NOT NULL,
    "user_id" integer NOT NULL REFERENCES "users"("id") ON DELETE cascade,
    "source_lang" text NOT NULL,
    "target_lang" text NOT NULL,
    "source_text" text NOT NULL,
    "translated_text" text NOT NULL,
    "favorite" boolean DEFAULT false NOT NULL,
    "created_at" timestamp with time zone DEFAULT now() NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS "conversations" (
    "id" serial PRIMARY KEY NOT NULL,
    "user_id" integer NOT NULL REFERENCES "users"("id") ON DELETE cascade,
    "title" text NOT NULL,
    "scenario" text NOT NULL,
    "level" text DEFAULT 'A1' NOT NULL,
    "mode" text DEFAULT 'rule-based' NOT NULL,
    "messages" jsonb DEFAULT '[]'::jsonb NOT NULL,
    "updated_at" timestamp with time zone DEFAULT now() NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS "content_packages" (
    "id" serial PRIMARY KEY NOT NULL,
    "lesson_id" integer NOT NULL REFERENCES "lessons"("id") ON DELETE cascade,
    "version" integer DEFAULT 1 NOT NULL,
    "size_kb" integer DEFAULT 0 NOT NULL,
    "published_at" timestamp with time zone DEFAULT now() NOT NULL
  )`,
  `CREATE UNIQUE INDEX IF NOT EXISTS "package_lesson" ON "content_packages" USING btree ("lesson_id")`,
  `CREATE TABLE IF NOT EXISTS "sync_events" (
    "id" serial PRIMARY KEY NOT NULL,
    "user_id" integer NOT NULL REFERENCES "users"("id") ON DELETE cascade,
    "entity" text NOT NULL,
    "entity_id" text NOT NULL,
    "operation" text NOT NULL,
    "payload" jsonb DEFAULT '{}'::jsonb NOT NULL,
    "device_id" text DEFAULT 'web' NOT NULL,
    "created_at" timestamp with time zone DEFAULT now() NOT NULL,
    "applied_at" timestamp with time zone
  )`,
  `CREATE TABLE IF NOT EXISTS "ai_configs" (
    "id" serial PRIMARY KEY NOT NULL,
    "key" text NOT NULL UNIQUE,
    "value" jsonb DEFAULT '{}'::jsonb NOT NULL,
    "updated_at" timestamp with time zone DEFAULT now() NOT NULL
  )`,
];

let schemaReady: Promise<void> | null = null;

/** Creates missing database tables and indexes idempotently on fresh deployments. */
export async function ensureSchema(): Promise<void> {
  if (!schemaReady) {
    schemaReady = (async () => {
      for (const stmt of SCHEMA_STATEMENTS) {
        await db.execute(sql.raw(stmt));
      }
    })().catch((err) => {
      schemaReady = null;
      throw err;
    });
  }
  await schemaReady;
}
