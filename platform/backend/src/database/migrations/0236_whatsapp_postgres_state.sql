CREATE TABLE "chatops_whatsapp_state" (
	"session_id" text NOT NULL,
	"key" text NOT NULL,
	"value" jsonb NOT NULL,
	"expires_at" timestamp,
	"updated_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "chatops_whatsapp_state_session_id_key_pk" PRIMARY KEY("session_id","key")
);
--> statement-breakpoint
CREATE INDEX "chatops_whatsapp_state_expires_at_idx" ON "chatops_whatsapp_state" USING btree ("expires_at");
