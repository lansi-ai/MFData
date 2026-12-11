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
CREATE INDEX ix_posts_keyword_publish ON posts (keyword, publish_at);
CREATE INDEX ix_posts_keyword ON posts (keyword);
CREATE UNIQUE INDEX ix_posts_note_id ON posts (note_id);
CREATE INDEX ix_posts_publish_at ON posts (publish_at);
CREATE UNIQUE INDEX uq_bucket_keyword_time ON buckets (keyword, bucket_start);
CREATE INDEX ix_events_keyword ON events (keyword);
CREATE INDEX ix_alerts_dedup_key ON alerts (dedup_key);
CREATE INDEX ix_alerts_keyword ON alerts (keyword);
CREATE INDEX ix_event_posts_event_id ON event_posts (event_id);
CREATE INDEX ix_event_posts_post_id ON event_posts (post_id);
CREATE UNIQUE INDEX uq_event_post ON event_posts (event_id, post_id);
CREATE INDEX ix_post_groups_post_id ON post_groups (post_id);
CREATE INDEX ix_post_groups_group_id ON post_groups (group_id);
CREATE UNIQUE INDEX uq_post_group ON post_groups (post_id, group_id);
CREATE INDEX ix_group_post_noise_post_id ON group_post_noise (post_id);
CREATE INDEX ix_collection_runs_started_at ON collection_runs (started_at);
CREATE INDEX ix_collection_reviews_post_id ON collection_reviews (post_id);
CREATE UNIQUE INDEX uq_collection_candidate_scope ON collection_candidates (scope, note_id);
CREATE INDEX ix_collection_candidates_post_id ON collection_candidates (post_id);
CREATE INDEX ix_collection_candidates_run_id ON collection_candidates (run_id);
CREATE TABLE collection_cursors (
	scope VARCHAR(140) NOT NULL, 
	term VARCHAR(128) NOT NULL, 
	publish_at DATETIME NOT NULL, 
	PRIMARY KEY (scope, term)
);
CREATE TABLE note_followups (
	post_id INTEGER NOT NULL, 
	status VARCHAR(12) NOT NULL, 
	events JSON NOT NULL, 
	PRIMARY KEY (post_id)
);