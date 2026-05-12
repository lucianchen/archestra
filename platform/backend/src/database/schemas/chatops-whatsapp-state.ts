import {
  index,
  jsonb,
  pgTable,
  primaryKey,
  text,
  timestamp,
} from "drizzle-orm/pg-core";

const chatopsWhatsappStateTable = pgTable(
  "chatops_whatsapp_state",
  {
    sessionId: text("session_id").notNull(),
    key: text("key").notNull(),
    value: jsonb("value").notNull(),
    expiresAt: timestamp("expires_at", { mode: "date" }),
    updatedAt: timestamp("updated_at", { mode: "date" }).notNull().defaultNow(),
  },
  (table) => ({
    pk: primaryKey({ columns: [table.sessionId, table.key] }),
    expiresAtIdx: index("chatops_whatsapp_state_expires_at_idx").on(
      table.expiresAt,
    ),
  }),
);

export default chatopsWhatsappStateTable;
