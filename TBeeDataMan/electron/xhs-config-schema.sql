CREATE TABLE keywords (
	id INTEGER NOT NULL, 
	word VARCHAR(128) NOT NULL, 
	enabled BOOLEAN NOT NULL, 
	created_at DATETIME NOT NULL, 
	PRIMARY KEY (id)
);
CREATE TABLE monitor_groups (
	id INTEGER NOT NULL, 
	name VARCHAR(128) NOT NULL, 
	description TEXT NOT NULL, 
	enabled BOOLEAN NOT NULL, 
	mode VARCHAR(8) NOT NULL, 
	priority VARCHAR(4) NOT NULL, 
	created_at DATETIME NOT NULL, 
	updated_at DATETIME NOT NULL, 
	PRIMARY KEY (id)
);
CREATE TABLE group_keywords (
	id INTEGER NOT NULL, 
	group_id INTEGER NOT NULL, 
	word VARCHAR(128) NOT NULL, 
	kind VARCHAR(16) NOT NULL, 
	enabled BOOLEAN NOT NULL, 
	trusted BOOLEAN DEFAULT 1, 
	PRIMARY KEY (id)
);
CREATE TABLE collection_schedule (
	id INTEGER NOT NULL, 
	daily_enabled BOOLEAN NOT NULL, 
	daily_time VARCHAR(5) NOT NULL, 
	realtime_enabled BOOLEAN NOT NULL, 
	realtime_interval INTEGER NOT NULL, 
	PRIMARY KEY (id)
);
CREATE UNIQUE INDEX ix_keywords_word ON keywords (word);
CREATE UNIQUE INDEX ix_monitor_groups_name ON monitor_groups (name);
CREATE INDEX ix_group_keywords_group_id ON group_keywords (group_id);
CREATE UNIQUE INDEX uq_group_word ON group_keywords (group_id, word, kind);
CREATE TABLE official_accounts (
	user_id VARCHAR(64) NOT NULL, 
	name VARCHAR(128) NOT NULL, 
	group_id INTEGER NOT NULL, 
	enabled BOOLEAN NOT NULL, 
	PRIMARY KEY (user_id)
);
CREATE INDEX ix_official_accounts_group_id ON official_accounts (group_id);