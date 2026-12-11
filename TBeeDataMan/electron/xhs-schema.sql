CREATE TABLE keywords (
	id INTEGER NOT NULL, 
	word VARCHAR(128) NOT NULL, 
	enabled BOOLEAN NOT NULL, 
	created_at DATETIME NOT NULL, 
	PRIMARY KEY (id)
);
CREATE TABLE posts (
	id INTEGER NOT NULL, 
	note_id VARCHAR(128) NOT NULL, 
	keyword VARCHAR(128) NOT NULL, 
	title TEXT NOT NULL, 
	content TEXT NOT NULL, 
	author VARCHAR(128) NOT NULL, 
	url TEXT NOT NULL, 
	publish_at DATETIME NOT NULL, 
	collected_at DATETIME NOT NULL, 
	likes INTEGER NOT NULL, 
	comments INTEGER NOT NULL, 
	collects INTEGER NOT NULL, 
	shares INTEGER NOT NULL, 
	source VARCHAR(32) NOT NULL, 
	sentiment_label VARCHAR(16) NOT NULL, 
	sentiment_score FLOAT NOT NULL, 
	extra JSON NOT NULL, 
	PRIMARY KEY (id)
);
CREATE TABLE buckets (
	id INTEGER NOT NULL, 
	keyword VARCHAR(128) NOT NULL, 
	bucket_start DATETIME NOT NULL, 
	post_count INTEGER NOT NULL, 
	total_engagement INTEGER NOT NULL, 
	negative_count INTEGER NOT NULL, 
	avg_sentiment FLOAT NOT NULL, 
	PRIMARY KEY (id)
);
CREATE TABLE events (
	id INTEGER NOT NULL, 
	keyword VARCHAR(128) NOT NULL, 
	title TEXT NOT NULL, 
	keywords JSON NOT NULL, 
	summary TEXT NOT NULL, 
	heat_score FLOAT NOT NULL, 
	level VARCHAR(16) NOT NULL, 
	status VARCHAR(16) NOT NULL, 
	post_count INTEGER NOT NULL, 
	first_seen DATETIME NOT NULL, 
	last_seen DATETIME NOT NULL, 
	updated_at DATETIME NOT NULL, 
	PRIMARY KEY (id)
);
CREATE TABLE alerts (
	id INTEGER NOT NULL, 
	keyword VARCHAR(128) NOT NULL, 
	kind VARCHAR(32) NOT NULL, 
	level VARCHAR(16) NOT NULL, 
	title TEXT NOT NULL, 
	content TEXT NOT NULL, 
	dedup_key VARCHAR(256) NOT NULL, 
	event_id INTEGER, 
	created_at DATETIME NOT NULL, 
	sent BOOLEAN NOT NULL, 
	channel TEXT NOT NULL, 
	PRIMARY KEY (id)
);
CREATE TABLE event_posts (
	id INTEGER NOT NULL, 
	event_id INTEGER NOT NULL, 
	post_id INTEGER NOT NULL, 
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
	PRIMARY KEY (id)
);
CREATE TABLE post_groups (
	id INTEGER NOT NULL, 
	post_id INTEGER NOT NULL, 
	group_id INTEGER NOT NULL, 
	PRIMARY KEY (id)
);
CREATE TABLE group_post_noise (
	group_id INTEGER NOT NULL, 
	post_id INTEGER NOT NULL, 
	PRIMARY KEY (group_id, post_id)
);
CREATE TABLE collection_runs (
	id VARCHAR(32) NOT NULL, 
	started_at DATETIME NOT NULL, 
	snapshot JSON NOT NULL, 
	PRIMARY KEY (id)
);
CREATE TABLE collection_reviews (
	run_id VARCHAR(32) NOT NULL, 
	post_id INTEGER NOT NULL, 
	group_id INTEGER, 
	verdict VARCHAR(12) NOT NULL, 
	PRIMARY KEY (run_id, post_id)
);
CREATE TABLE collection_schedule (
	id INTEGER NOT NULL, 
	daily_enabled BOOLEAN NOT NULL, 
	daily_time VARCHAR(5) NOT NULL, 
	realtime_enabled BOOLEAN NOT NULL, 
	realtime_interval INTEGER NOT NULL, 
	PRIMARY KEY (id)
);
CREATE TABLE collection_candidates (
	id INTEGER NOT NULL, 
	run_id VARCHAR(32) NOT NULL, 
	scope VARCHAR(140) NOT NULL, 
	note_id VARCHAR(128) NOT NULL, 
	group_id INTEGER, 
	keyword VARCHAR(128) NOT NULL, 
	payload JSON NOT NULL, 
	guidance JSON NOT NULL, 
	verdict VARCHAR(12) NOT NULL, 
	post_id INTEGER, 
	PRIMARY KEY (id)
);
CREATE TABLE collection_cursors (
	scope VARCHAR(140) NOT NULL, 
	term VARCHAR(128) NOT NULL, 
	publish_at DATETIME NOT NULL, 
	PRIMARY KEY (scope, term)
);
CREATE TABLE official_accounts (
	user_id VARCHAR(64) NOT NULL, 
	name VARCHAR(128) NOT NULL, 
	group_id INTEGER NOT NULL, 
	enabled BOOLEAN NOT NULL, 
	PRIMARY KEY (user_id)
);
CREATE TABLE note_followups (
	post_id INTEGER NOT NULL, 
	status VARCHAR(12) NOT NULL, 
	events JSON NOT NULL, 
	PRIMARY KEY (post_id)
);