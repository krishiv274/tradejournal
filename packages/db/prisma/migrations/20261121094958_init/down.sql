-- DropForeignKey
ALTER TABLE "public"."sessions" DROP CONSTRAINT "sessions_userId_fkey";

-- DropForeignKey
ALTER TABLE "public"."auth_accounts" DROP CONSTRAINT "auth_accounts_userId_fkey";

-- DropForeignKey
ALTER TABLE "public"."accounts" DROP CONSTRAINT "accounts_userId_fkey";

-- DropForeignKey
ALTER TABLE "public"."executions" DROP CONSTRAINT "executions_userId_fkey";

-- DropForeignKey
ALTER TABLE "public"."executions" DROP CONSTRAINT "executions_accountId_fkey";

-- DropForeignKey
ALTER TABLE "public"."executions" DROP CONSTRAINT "executions_tradeId_fkey";

-- DropForeignKey
ALTER TABLE "public"."executions" DROP CONSTRAINT "executions_importJobId_fkey";

-- DropForeignKey
ALTER TABLE "public"."trades" DROP CONSTRAINT "trades_userId_fkey";

-- DropForeignKey
ALTER TABLE "public"."trades" DROP CONSTRAINT "trades_accountId_fkey";

-- DropForeignKey
ALTER TABLE "public"."trades" DROP CONSTRAINT "trades_strategyId_fkey";

-- DropForeignKey
ALTER TABLE "public"."tags" DROP CONSTRAINT "tags_userId_fkey";

-- DropForeignKey
ALTER TABLE "public"."trade_tags" DROP CONSTRAINT "trade_tags_tradeId_fkey";

-- DropForeignKey
ALTER TABLE "public"."trade_tags" DROP CONSTRAINT "trade_tags_tagId_fkey";

-- DropForeignKey
ALTER TABLE "public"."strategies" DROP CONSTRAINT "strategies_userId_fkey";

-- DropForeignKey
ALTER TABLE "public"."strategy_rule_groups" DROP CONSTRAINT "strategy_rule_groups_strategyId_fkey";

-- DropForeignKey
ALTER TABLE "public"."strategy_rules" DROP CONSTRAINT "strategy_rules_groupId_fkey";

-- DropForeignKey
ALTER TABLE "public"."trade_rule_checks" DROP CONSTRAINT "trade_rule_checks_tradeId_fkey";

-- DropForeignKey
ALTER TABLE "public"."trade_rule_checks" DROP CONSTRAINT "trade_rule_checks_ruleId_fkey";

-- DropForeignKey
ALTER TABLE "public"."missed_trades" DROP CONSTRAINT "missed_trades_userId_fkey";

-- DropForeignKey
ALTER TABLE "public"."missed_trades" DROP CONSTRAINT "missed_trades_accountId_fkey";

-- DropForeignKey
ALTER TABLE "public"."missed_trades" DROP CONSTRAINT "missed_trades_strategyId_fkey";

-- DropForeignKey
ALTER TABLE "public"."daily_journals" DROP CONSTRAINT "daily_journals_userId_fkey";

-- DropForeignKey
ALTER TABLE "public"."note_folders" DROP CONSTRAINT "note_folders_userId_fkey";

-- DropForeignKey
ALTER TABLE "public"."note_folders" DROP CONSTRAINT "note_folders_parentId_fkey";

-- DropForeignKey
ALTER TABLE "public"."notes" DROP CONSTRAINT "notes_userId_fkey";

-- DropForeignKey
ALTER TABLE "public"."notes" DROP CONSTRAINT "notes_folderId_fkey";

-- DropForeignKey
ALTER TABLE "public"."notes" DROP CONSTRAINT "notes_tradeId_fkey";

-- DropForeignKey
ALTER TABLE "public"."notes" DROP CONSTRAINT "notes_journalId_fkey";

-- DropForeignKey
ALTER TABLE "public"."progress_rules" DROP CONSTRAINT "progress_rules_userId_fkey";

-- DropForeignKey
ALTER TABLE "public"."progress_checks" DROP CONSTRAINT "progress_checks_userId_fkey";

-- DropForeignKey
ALTER TABLE "public"."progress_checks" DROP CONSTRAINT "progress_checks_ruleId_fkey";

-- DropForeignKey
ALTER TABLE "public"."dashboard_templates" DROP CONSTRAINT "dashboard_templates_userId_fkey";

-- DropForeignKey
ALTER TABLE "public"."report_presets" DROP CONSTRAINT "report_presets_userId_fkey";

-- DropForeignKey
ALTER TABLE "public"."import_jobs" DROP CONSTRAINT "import_jobs_userId_fkey";

-- DropForeignKey
ALTER TABLE "public"."import_jobs" DROP CONSTRAINT "import_jobs_accountId_fkey";

-- DropForeignKey
ALTER TABLE "public"."broker_connections" DROP CONSTRAINT "broker_connections_userId_fkey";

-- DropForeignKey
ALTER TABLE "public"."broker_connections" DROP CONSTRAINT "broker_connections_accountId_fkey";

-- DropForeignKey
ALTER TABLE "public"."prop_firm_accounts" DROP CONSTRAINT "prop_firm_accounts_userId_fkey";

-- DropForeignKey
ALTER TABLE "public"."prop_firm_accounts" DROP CONSTRAINT "prop_firm_accounts_accountId_fkey";

-- DropForeignKey
ALTER TABLE "public"."prop_evaluations" DROP CONSTRAINT "prop_evaluations_propFirmAccountId_fkey";

-- DropForeignKey
ALTER TABLE "public"."prop_payouts" DROP CONSTRAINT "prop_payouts_propFirmAccountId_fkey";

-- DropForeignKey
ALTER TABLE "public"."backtest_sessions" DROP CONSTRAINT "backtest_sessions_userId_fkey";

-- DropForeignKey
ALTER TABLE "public"."backtest_trades" DROP CONSTRAINT "backtest_trades_sessionId_fkey";

-- DropForeignKey
ALTER TABLE "public"."replay_sessions" DROP CONSTRAINT "replay_sessions_userId_fkey";

-- DropForeignKey
ALTER TABLE "public"."replay_sessions" DROP CONSTRAINT "replay_sessions_tradeId_fkey";

-- DropForeignKey
ALTER TABLE "public"."ai_conversations" DROP CONSTRAINT "ai_conversations_userId_fkey";

-- DropForeignKey
ALTER TABLE "public"."ai_messages" DROP CONSTRAINT "ai_messages_conversationId_fkey";

-- DropForeignKey
ALTER TABLE "public"."ai_credit_ledger" DROP CONSTRAINT "ai_credit_ledger_userId_fkey";

-- DropForeignKey
ALTER TABLE "public"."spaces" DROP CONSTRAINT "spaces_ownerId_fkey";

-- DropForeignKey
ALTER TABLE "public"."space_members" DROP CONSTRAINT "space_members_spaceId_fkey";

-- DropForeignKey
ALTER TABLE "public"."space_members" DROP CONSTRAINT "space_members_userId_fkey";

-- DropForeignKey
ALTER TABLE "public"."space_comments" DROP CONSTRAINT "space_comments_spaceId_fkey";

-- DropForeignKey
ALTER TABLE "public"."space_comments" DROP CONSTRAINT "space_comments_authorId_fkey";

-- DropForeignKey
ALTER TABLE "public"."lessons" DROP CONSTRAINT "lessons_courseId_fkey";

-- DropForeignKey
ALTER TABLE "public"."audit_logs" DROP CONSTRAINT "audit_logs_userId_fkey";

-- DropTable
DROP TABLE "public"."users";

-- DropTable
DROP TABLE "public"."sessions";

-- DropTable
DROP TABLE "public"."auth_accounts";

-- DropTable
DROP TABLE "public"."verifications";

-- DropTable
DROP TABLE "public"."accounts";

-- DropTable
DROP TABLE "public"."executions";

-- DropTable
DROP TABLE "public"."trades";

-- DropTable
DROP TABLE "public"."tags";

-- DropTable
DROP TABLE "public"."trade_tags";

-- DropTable
DROP TABLE "public"."strategies";

-- DropTable
DROP TABLE "public"."strategy_rule_groups";

-- DropTable
DROP TABLE "public"."strategy_rules";

-- DropTable
DROP TABLE "public"."trade_rule_checks";

-- DropTable
DROP TABLE "public"."missed_trades";

-- DropTable
DROP TABLE "public"."daily_journals";

-- DropTable
DROP TABLE "public"."note_folders";

-- DropTable
DROP TABLE "public"."notes";

-- DropTable
DROP TABLE "public"."progress_rules";

-- DropTable
DROP TABLE "public"."progress_checks";

-- DropTable
DROP TABLE "public"."dashboard_templates";

-- DropTable
DROP TABLE "public"."report_presets";

-- DropTable
DROP TABLE "public"."import_jobs";

-- DropTable
DROP TABLE "public"."broker_connections";

-- DropTable
DROP TABLE "public"."prop_firm_accounts";

-- DropTable
DROP TABLE "public"."prop_evaluations";

-- DropTable
DROP TABLE "public"."prop_payouts";

-- DropTable
DROP TABLE "public"."backtest_sessions";

-- DropTable
DROP TABLE "public"."backtest_trades";

-- DropTable
DROP TABLE "public"."replay_sessions";

-- DropTable
DROP TABLE "public"."ai_conversations";

-- DropTable
DROP TABLE "public"."ai_messages";

-- DropTable
DROP TABLE "public"."ai_credit_ledger";

-- DropTable
DROP TABLE "public"."spaces";

-- DropTable
DROP TABLE "public"."space_members";

-- DropTable
DROP TABLE "public"."space_comments";

-- DropTable
DROP TABLE "public"."courses";

-- DropTable
DROP TABLE "public"."lessons";

-- DropTable
DROP TABLE "public"."audit_logs";

-- DropEnum
DROP TYPE "public"."AccountType";

-- DropEnum
DROP TYPE "public"."AccountStatus";

-- DropEnum
DROP TYPE "public"."PnlMethod";

-- DropEnum
DROP TYPE "public"."ThemePreference";

-- DropEnum
DROP TYPE "public"."AssetClass";

-- DropEnum
DROP TYPE "public"."TradeSide";

-- DropEnum
DROP TYPE "public"."ExecutionSide";

-- DropEnum
DROP TYPE "public"."ImportStatus";

-- DropEnum
DROP TYPE "public"."ConnectionStatus";

-- DropEnum
DROP TYPE "public"."PropEvaluationStatus";

-- DropEnum
DROP TYPE "public"."BacktestStatus";

-- DropEnum
DROP TYPE "public"."AiRole";

-- DropEnum
DROP TYPE "public"."SpaceRole";

-- DropEnum
DROP TYPE "public"."ProgressRuleKind";
