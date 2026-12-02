-- Existing installations: run after seed-regulations.sql and before deploying
-- the updated case-service. This only adds a nullable column; no data is rewritten.
USE `fazhitong`;

SET @fzt_source_column_exists = (
    SELECT COUNT(*) FROM information_schema.columns
    WHERE table_schema = DATABASE()
      AND table_name = 'regulation' AND column_name = 'source_url'
);
SET @fzt_source_ddl = IF(@fzt_source_column_exists = 0,
    'ALTER TABLE `regulation` ADD COLUMN `source_url` VARCHAR(2048) DEFAULT NULL COMMENT ''管理员录入的原文链接，未自动核验''',
    'SELECT ''source_url already exists'' AS migration_result');
PREPARE fzt_source_migration FROM @fzt_source_ddl;
EXECUTE fzt_source_migration;
DEALLOCATE PREPARE fzt_source_migration;
