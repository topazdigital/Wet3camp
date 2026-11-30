-- =============================================================================
-- Wet3.camp — PostgreSQL Dev Schema (auto-generated for Replit dev environment)
-- DO NOT use this on production — production uses MySQL/MariaDB.
-- =============================================================================

CREATE TABLE IF NOT EXISTS users (
  id            SERIAL PRIMARY KEY,
  username      VARCHAR(100)        NOT NULL,
  email         VARCHAR(255)        NOT NULL UNIQUE,
  password_hash VARCHAR(255)        NOT NULL,
  display_name  VARCHAR(150)        DEFAULT NULL,
  phone         VARCHAR(30)         DEFAULT NULL,
  role          VARCHAR(20)         NOT NULL DEFAULT 'user',
  avatar        VARCHAR(500)        DEFAULT NULL,
  is_active     SMALLINT            NOT NULL DEFAULT 1,
  created_at    TIMESTAMP           NOT NULL DEFAULT NOW(),
  updated_at    TIMESTAMP           NOT NULL DEFAULT NOW(),
  UNIQUE (username)
);

CREATE TABLE IF NOT EXISTS user_auth_providers (
  id                 SERIAL PRIMARY KEY,
  user_id            INTEGER NOT NULL,
  provider           VARCHAR(32)  NOT NULL,
  provider_user_id   VARCHAR(191) NOT NULL,
  provider_username  VARCHAR(191) DEFAULT NULL,
  created_at         TIMESTAMP NOT NULL DEFAULT NOW(),
  UNIQUE (provider, provider_user_id),
  UNIQUE (user_id, provider)
);

CREATE TABLE IF NOT EXISTS escorts (
  id               SERIAL PRIMARY KEY,
  user_id          INTEGER          DEFAULT NULL,
  merged_into_id   INTEGER          DEFAULT NULL,
  name             VARCHAR(100)     NOT NULL,
  age              SMALLINT         NOT NULL DEFAULT 0,
  city             VARCHAR(100)     NOT NULL DEFAULT '',
  area             VARCHAR(100)     NOT NULL DEFAULT '',
  lat              DECIMAL(9,6)     NOT NULL DEFAULT 0,
  lng              DECIMAL(9,6)     NOT NULL DEFAULT 0,
  tier             VARCHAR(20)      NOT NULL DEFAULT 'standard',
  tier_expires_at  TIMESTAMP        DEFAULT NULL,
  rating           DECIMAL(2,1)     NOT NULL DEFAULT 0.0,
  reviews_count    SMALLINT         NOT NULL DEFAULT 0,
  views_count      BIGINT           NOT NULL DEFAULT 0,
  bio              TEXT             DEFAULT NULL,
  image            VARCHAR(500)     DEFAULT NULL,
  height           VARCHAR(20)      DEFAULT NULL,
  body_type        VARCHAR(50)      DEFAULT NULL,
  ethnicity        VARCHAR(50)      DEFAULT NULL,
  hair_color       VARCHAR(50)      DEFAULT NULL,
  gender           VARCHAR(30)      NOT NULL DEFAULT 'Female',
  price_hourly     INTEGER          NOT NULL DEFAULT 0,
  price_overnight  INTEGER          NOT NULL DEFAULT 0,
  price_video      INTEGER          NOT NULL DEFAULT 0,
  price_incall     INTEGER          NOT NULL DEFAULT 0,
  price_outcall    INTEGER          NOT NULL DEFAULT 0,
  whatsapp         VARCHAR(20)      DEFAULT NULL,
  telegram         VARCHAR(100)     DEFAULT NULL,
  telegram_promo_opt_in SMALLINT NOT NULL DEFAULT 0,
  telegram_promo_status VARCHAR(16) NOT NULL DEFAULT 'pending',
  telegram_promo_message_id BIGINT DEFAULT NULL,
  telegram_promo_sent_at TIMESTAMP DEFAULT NULL,
  telegram_promo_error VARCHAR(500) DEFAULT NULL,
  phone            VARCHAR(20)      DEFAULT NULL,
  available        SMALLINT         NOT NULL DEFAULT 0,
  verified         SMALLINT         NOT NULL DEFAULT 0,
  approval_status  VARCHAR(20)      DEFAULT NULL,
  online           SMALLINT         NOT NULL DEFAULT 0,
  map_visible      SMALLINT         NOT NULL DEFAULT 1,
  featured         SMALLINT         NOT NULL DEFAULT 0,
  instagram        VARCHAR(100)     DEFAULT NULL,
  facebook         VARCHAR(100)     DEFAULT NULL,
  incall           SMALLINT         NOT NULL DEFAULT 1,
  outcall          SMALLINT         NOT NULL DEFAULT 1,
  price_incall_overnight  INTEGER   DEFAULT 0,
  price_outcall_overnight INTEGER   DEFAULT 0,
  source_site      VARCHAR(100)     DEFAULT NULL,
  source_url       VARCHAR(500)     DEFAULT NULL,
  is_active        SMALLINT         NOT NULL DEFAULT 1,
  created_at       TIMESTAMP        NOT NULL DEFAULT NOW(),
  updated_at       TIMESTAMP        NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_escorts_city ON escorts (city);
CREATE INDEX IF NOT EXISTS idx_escorts_tier ON escorts (tier);
CREATE INDEX IF NOT EXISTS idx_escorts_user_id ON escorts (user_id);
ALTER TABLE escorts ADD COLUMN IF NOT EXISTS approval_status VARCHAR(20) DEFAULT NULL;

CREATE TABLE IF NOT EXISTS platform_settings (
  "key"       VARCHAR(100)  NOT NULL PRIMARY KEY,
  value       TEXT          NOT NULL DEFAULT '',
  updated_at  TIMESTAMP     NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS escort_gallery (
  id          SERIAL PRIMARY KEY,
  escort_id   INTEGER      NOT NULL,
  image_url   VARCHAR(500) NOT NULL,
  sort_order  INTEGER      NOT NULL DEFAULT 0,
  created_at  TIMESTAMP    NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_escort_gallery_escort_id ON escort_gallery (escort_id);

CREATE TABLE IF NOT EXISTS escort_languages (
  id         SERIAL PRIMARY KEY,
  escort_id  INTEGER     NOT NULL,
  language   VARCHAR(50) NOT NULL,
  UNIQUE (escort_id, language)
);
CREATE INDEX IF NOT EXISTS idx_escort_languages_escort_id ON escort_languages (escort_id);

CREATE TABLE IF NOT EXISTS escort_services (
  id         SERIAL PRIMARY KEY,
  escort_id  INTEGER      NOT NULL,
  name       VARCHAR(100) NOT NULL,
  available  SMALLINT     NOT NULL DEFAULT 1,
  UNIQUE (escort_id, name)
);
CREATE INDEX IF NOT EXISTS idx_escort_services_escort_id ON escort_services (escort_id);

CREATE TABLE IF NOT EXISTS rooms (
  id            SERIAL PRIMARY KEY,
  name          VARCHAR(150)  NOT NULL,
  hotel         VARCHAR(150)  NOT NULL,
  city          VARCHAR(80)   NOT NULL,
  area          VARCHAR(80)   NOT NULL,
  type          VARCHAR(50)   NOT NULL DEFAULT 'Standard',
  price_night   INTEGER       NOT NULL DEFAULT 0,
  price_hourly  INTEGER       NOT NULL DEFAULT 0,
  rating        DECIMAL(3,1)  NOT NULL DEFAULT 0.0,
  reviews_count INTEGER       NOT NULL DEFAULT 0,
  amenities     TEXT,
  image         VARCHAR(500),
  available     SMALLINT      NOT NULL DEFAULT 1,
  created_at    TIMESTAMP     NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS room_bookings (
  id           SERIAL PRIMARY KEY,
  room_id      INTEGER      NOT NULL,
  guest_name   VARCHAR(150) NOT NULL,
  guest_email  VARCHAR(255) NOT NULL,
  guest_phone  VARCHAR(30),
  check_in     DATE         NOT NULL,
  check_out    DATE         NOT NULL,
  nights       INTEGER      NOT NULL DEFAULT 1,
  guests       INTEGER      NOT NULL DEFAULT 1,
  total_amount INTEGER      NOT NULL DEFAULT 0,
  notes        TEXT,
  status       VARCHAR(20)  NOT NULL DEFAULT 'pending',
  created_at   TIMESTAMP    NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_room_bookings_room_id ON room_bookings (room_id);

CREATE TABLE IF NOT EXISTS bookings (
  id           SERIAL PRIMARY KEY,
  user_id      INTEGER      NOT NULL,
  escort_id    INTEGER      NOT NULL,
  booking_date DATE         NOT NULL,
  start_time   TIME         NOT NULL,
  duration_hrs SMALLINT     NOT NULL DEFAULT 1,
  type         VARCHAR(20)  NOT NULL DEFAULT 'hourly',
  amount       INTEGER      NOT NULL DEFAULT 0,
  location     VARCHAR(300) DEFAULT NULL,
  notes        TEXT         DEFAULT NULL,
  status       VARCHAR(20)  NOT NULL DEFAULT 'pending',
  created_at   TIMESTAMP    NOT NULL DEFAULT NOW(),
  updated_at   TIMESTAMP    NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_bookings_user_id ON bookings (user_id);
CREATE INDEX IF NOT EXISTS idx_bookings_escort_id ON bookings (escort_id);

CREATE TABLE IF NOT EXISTS password_resets (
  id         SERIAL PRIMARY KEY,
  email      VARCHAR(255) NOT NULL,
  token      VARCHAR(100) NOT NULL,
  expires_at TIMESTAMP    NOT NULL,
  created_at TIMESTAMP    NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_password_resets_token ON password_resets (token);

CREATE TABLE IF NOT EXISTS reviews (
  id         SERIAL PRIMARY KEY,
  escort_id  INTEGER   NOT NULL,
  user_id    INTEGER   NOT NULL,
  rating     SMALLINT  NOT NULL DEFAULT 5,
  comment    TEXT,
  created_at TIMESTAMP NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_reviews_escort_id ON reviews (escort_id);

CREATE TABLE IF NOT EXISTS favorites (
  id         SERIAL PRIMARY KEY,
  user_id    INTEGER   NOT NULL,
  escort_id  INTEGER   NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT NOW(),
  UNIQUE (user_id, escort_id)
);

CREATE TABLE IF NOT EXISTS followers (
  id         SERIAL PRIMARY KEY,
  user_id    INTEGER   NOT NULL,
  escort_id  INTEGER   NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT NOW(),
  UNIQUE (user_id, escort_id)
);

CREATE TABLE IF NOT EXISTS escort_profile_events (
  id           BIGSERIAL PRIMARY KEY,
  escort_id    INTEGER      NOT NULL,
  event_type   VARCHAR(32)  NOT NULL,
  visitor_hash CHAR(64)     NOT NULL,
  source       VARCHAR(24)  NOT NULL DEFAULT 'direct',
  city_context VARCHAR(80)  DEFAULT NULL,
  created_at   TIMESTAMP    NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_profile_events_escort_created
  ON escort_profile_events (escort_id, created_at);
CREATE INDEX IF NOT EXISTS idx_profile_events_escort_type_created
  ON escort_profile_events (escort_id, event_type, created_at);
CREATE INDEX IF NOT EXISTS idx_profile_events_escort_visitor_created
  ON escort_profile_events (escort_id, visitor_hash, created_at);

CREATE TABLE IF NOT EXISTS adverts (
  id          SERIAL PRIMARY KEY,
  escort_id   INTEGER      DEFAULT NULL,
  title       VARCHAR(200) NOT NULL,
  description TEXT         DEFAULT NULL,
  image       VARCHAR(500) DEFAULT NULL,
  link        VARCHAR(500) DEFAULT NULL,
  position    VARCHAR(20)  NOT NULL DEFAULT 'banner',
  is_active   SMALLINT     NOT NULL DEFAULT 1,
  starts_at   TIMESTAMP    DEFAULT NULL,
  ends_at     TIMESTAMP    DEFAULT NULL,
  created_at  TIMESTAMP    NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS blacklist (
  id          SERIAL PRIMARY KEY,
  name        VARCHAR(200) NOT NULL,
  phone       VARCHAR(20)  DEFAULT NULL,
  reason      TEXT         NOT NULL,
  reported_by INTEGER      DEFAULT NULL,
  created_at  TIMESTAMP    NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS messages (
  id          SERIAL PRIMARY KEY,
  sender_id   INTEGER   NOT NULL,
  escort_id   INTEGER   DEFAULT NULL,
  content     TEXT      DEFAULT NULL,
  is_from_escort SMALLINT NOT NULL DEFAULT 0,
  read_at     TIMESTAMP DEFAULT NULL,
  created_at  TIMESTAMP NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_messages_sender ON messages (sender_id);
ALTER TABLE messages ADD COLUMN IF NOT EXISTS escort_id INTEGER DEFAULT NULL;
ALTER TABLE messages ADD COLUMN IF NOT EXISTS content TEXT DEFAULT NULL;
ALTER TABLE messages ADD COLUMN IF NOT EXISTS is_from_escort SMALLINT NOT NULL DEFAULT 0;
ALTER TABLE messages ADD COLUMN IF NOT EXISTS read_at TIMESTAMP DEFAULT NULL;
CREATE INDEX IF NOT EXISTS idx_messages_escort_id ON messages (escort_id);

CREATE TABLE IF NOT EXISTS notifications (
  id         SERIAL PRIMARY KEY,
  user_id    INTEGER      NOT NULL,
  type       VARCHAR(50)  NOT NULL DEFAULT 'system',
  text       VARCHAR(500) NOT NULL DEFAULT '',
  link       VARCHAR(300) NOT NULL DEFAULT '/',
  dot        VARCHAR(20)  NOT NULL DEFAULT '#8B0000',
  avatar     VARCHAR(500) DEFAULT NULL,
  read_at    TIMESTAMP    DEFAULT NULL,
  created_at TIMESTAMP    NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_notifications_user_id ON notifications (user_id);

CREATE TABLE IF NOT EXISTS sessions (
  id         VARCHAR(128) NOT NULL PRIMARY KEY,
  user_id    INTEGER      NOT NULL,
  data       TEXT         DEFAULT NULL,
  expires_at TIMESTAMP    NOT NULL,
  created_at TIMESTAMP    NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_sessions_user_id ON sessions (user_id);

CREATE TABLE IF NOT EXISTS subscriptions (
  id         SERIAL PRIMARY KEY,
  user_id    INTEGER      NOT NULL,
  escort_id  INTEGER      DEFAULT NULL,
  plan       VARCHAR(50)  NOT NULL DEFAULT 'monthly',
  amount     INTEGER      NOT NULL DEFAULT 0,
  phone      VARCHAR(30)  DEFAULT NULL,
  tx_ref     VARCHAR(100) DEFAULT NULL,
  provider_ref VARCHAR(100) DEFAULT NULL,
  status     VARCHAR(20)  NOT NULL DEFAULT 'pending',
  expires_at TIMESTAMP    DEFAULT NULL,
  created_at TIMESTAMP    NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMP    NOT NULL DEFAULT NOW()
);
ALTER TABLE escorts ADD COLUMN IF NOT EXISTS tier_expires_at TIMESTAMP DEFAULT NULL;
ALTER TABLE subscriptions ADD COLUMN IF NOT EXISTS provider_ref VARCHAR(100) DEFAULT NULL;
CREATE INDEX IF NOT EXISTS idx_subscriptions_user_id ON subscriptions (user_id);
CREATE INDEX IF NOT EXISTS idx_subscriptions_status ON subscriptions (status);

-- Default platform settings
INSERT INTO platform_settings ("key", value) VALUES
  ('tier_elite_monthly',    '8500'),
  ('tier_vip_monthly',      '4500'),
  ('tier_premium_monthly',  '2200'),
  ('tier_standard_monthly', '0'),
  ('featured_3day',         '500'),
  ('featured_weekly',       '1500'),
  ('featured_monthly',      '4500'),
  ('sub_monthly',           '500'),
  ('sub_quarterly',         '1200'),
  ('sub_annual',            '4000')
ON CONFLICT ("key") DO NOTHING;

CREATE TABLE IF NOT EXISTS profile_claims (
  id         SERIAL PRIMARY KEY,
  escort_id  INTEGER      NOT NULL,
  user_id    INTEGER      NOT NULL,
  merge_into_escort_id INTEGER DEFAULT NULL,
  message    TEXT         DEFAULT NULL,
  status     VARCHAR(20)  NOT NULL DEFAULT 'pending',
  created_at TIMESTAMP    NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMP    NOT NULL DEFAULT NOW()
);
ALTER TABLE profile_claims ADD COLUMN IF NOT EXISTS merge_into_escort_id INTEGER DEFAULT NULL;
ALTER TABLE profile_claims ADD COLUMN IF NOT EXISTS verification_method VARCHAR(20) NOT NULL DEFAULT 'manual';
ALTER TABLE profile_claims ADD COLUMN IF NOT EXISTS verification_video_data BYTEA DEFAULT NULL;
ALTER TABLE profile_claims ADD COLUMN IF NOT EXISTS verification_video_mime VARCHAR(80) DEFAULT NULL;
CREATE INDEX IF NOT EXISTS idx_profile_claims_escort_id ON profile_claims (escort_id);
CREATE INDEX IF NOT EXISTS idx_profile_claims_user_id ON profile_claims (user_id);
CREATE INDEX IF NOT EXISTS idx_profile_claims_status ON profile_claims (status);

CREATE TABLE IF NOT EXISTS schema_migrations (
  id         SERIAL PRIMARY KEY,
  filename   VARCHAR(200) NOT NULL,
  applied_at TIMESTAMP    NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_schema_migrations_filename UNIQUE (filename)
);

CREATE TABLE IF NOT EXISTS referrals (
  id               SERIAL PRIMARY KEY,
  user_id          INTEGER      NOT NULL,
  code             VARCHAR(20)  NOT NULL,
  referred_user_id INTEGER      DEFAULT NULL,
  type             VARCHAR(20)  NOT NULL DEFAULT 'registration',
  reward_kes       INTEGER      NOT NULL DEFAULT 500,
  status           VARCHAR(20)  NOT NULL DEFAULT 'pending',
  created_at       TIMESTAMP    NOT NULL DEFAULT NOW(),
  converted_at     TIMESTAMP    DEFAULT NULL,
  CONSTRAINT uq_referral_code UNIQUE (code)
);
CREATE INDEX IF NOT EXISTS idx_referrals_user_id          ON referrals (user_id);
CREATE INDEX IF NOT EXISTS idx_referrals_referred_user_id ON referrals (referred_user_id);

CREATE TABLE IF NOT EXISTS shop_products (
  id           SERIAL PRIMARY KEY,
  name         VARCHAR(300) NOT NULL,
  description  TEXT,
  price_kes    INTEGER      NOT NULL DEFAULT 0,
  image_url    TEXT,
  category     VARCHAR(100) NOT NULL DEFAULT 'General',
  rating       DECIMAL(2,1) DEFAULT 4.0,
  review_count INTEGER      NOT NULL DEFAULT 0,
  tag          VARCHAR(50)  DEFAULT NULL,
  features     TEXT         DEFAULT NULL,
  in_stock     SMALLINT     NOT NULL DEFAULT 1,
  is_active    SMALLINT     NOT NULL DEFAULT 1,
  source_url   VARCHAR(500) DEFAULT NULL,
  created_at   TIMESTAMP    NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_sp_category  ON shop_products (category);
CREATE INDEX IF NOT EXISTS idx_sp_is_active ON shop_products (is_active);

CREATE TABLE IF NOT EXISTS feed_likes (
  id         SERIAL PRIMARY KEY,
  escort_id  INTEGER   NOT NULL,
  user_id    INTEGER   DEFAULT NULL,
  guest_key  VARCHAR(64) DEFAULT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT NOW(),
  UNIQUE (escort_id, user_id),
  UNIQUE (escort_id, guest_key)
);
CREATE INDEX IF NOT EXISTS idx_feed_likes_escort_id ON feed_likes (escort_id);

CREATE TABLE IF NOT EXISTS feed_comments (
  id          SERIAL PRIMARY KEY,
  escort_id   INTEGER      NOT NULL,
  user_id     INTEGER      DEFAULT NULL,
  parent_id   INTEGER      DEFAULT NULL,
  author_name VARCHAR(100) NOT NULL DEFAULT 'Anonymous',
  body        TEXT         NOT NULL,
  created_at  TIMESTAMP    NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_feed_comments_escort_id ON feed_comments (escort_id);
CREATE INDEX IF NOT EXISTS idx_feed_comments_parent_id ON feed_comments (parent_id);

CREATE TABLE IF NOT EXISTS feed_posts (
  id         SERIAL PRIMARY KEY,
  escort_id  INTEGER      NOT NULL,
  user_id    INTEGER      NOT NULL,
  body       TEXT         NOT NULL,
  media_json TEXT         NOT NULL,
  is_active  SMALLINT     NOT NULL DEFAULT 1,
  created_at TIMESTAMP    NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_feed_posts_escort_created ON feed_posts (escort_id, created_at);
CREATE INDEX IF NOT EXISTS idx_feed_posts_user_id ON feed_posts (user_id);
CREATE INDEX IF NOT EXISTS idx_feed_posts_active_created ON feed_posts (is_active, created_at);

CREATE TABLE IF NOT EXISTS feed_post_likes (
  id         SERIAL PRIMARY KEY,
  post_id    INTEGER      NOT NULL,
  guest_key  VARCHAR(64)  NOT NULL,
  created_at TIMESTAMP    NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_feed_post_likes_guest UNIQUE (post_id, guest_key)
);
CREATE INDEX IF NOT EXISTS idx_feed_post_likes_post_id ON feed_post_likes (post_id);

CREATE TABLE IF NOT EXISTS feed_post_comments (
  id          SERIAL PRIMARY KEY,
  post_id     INTEGER      NOT NULL,
  parent_id   INTEGER      DEFAULT NULL,
  author_name VARCHAR(100) NOT NULL DEFAULT 'Anonymous',
  body        TEXT         NOT NULL,
  created_at  TIMESTAMP    NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_feed_post_comments_post_id ON feed_post_comments (post_id);
CREATE INDEX IF NOT EXISTS idx_feed_post_comments_parent_id ON feed_post_comments (parent_id);

CREATE TABLE IF NOT EXISTS feed_post_reports (
  id          SERIAL PRIMARY KEY,
  post_id     INTEGER      NOT NULL,
  reporter_id INTEGER      NOT NULL,
  reason      VARCHAR(100) NOT NULL,
  details     TEXT         DEFAULT NULL,
  status      VARCHAR(20)  NOT NULL DEFAULT 'pending',
  created_at  TIMESTAMP    NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_feed_post_reporter UNIQUE (post_id, reporter_id)
);
CREATE INDEX IF NOT EXISTS idx_feed_post_reports_status ON feed_post_reports (status, created_at);

-- Idempotent column additions for existing dev DBs (safe to re-run)
ALTER TABLE escorts ADD COLUMN IF NOT EXISTS views_count BIGINT NOT NULL DEFAULT 0;
ALTER TABLE escorts ADD COLUMN IF NOT EXISTS incall                  SMALLINT DEFAULT 1;
ALTER TABLE escorts ADD COLUMN IF NOT EXISTS outcall                 SMALLINT DEFAULT 1;
ALTER TABLE escorts ADD COLUMN IF NOT EXISTS price_incall_overnight  INTEGER  DEFAULT 0;
ALTER TABLE escorts ADD COLUMN IF NOT EXISTS price_outcall_overnight INTEGER  DEFAULT 0;
ALTER TABLE escorts ADD COLUMN IF NOT EXISTS source_site             VARCHAR(100) DEFAULT NULL;
ALTER TABLE escorts ADD COLUMN IF NOT EXISTS source_url              VARCHAR(500) DEFAULT NULL;
ALTER TABLE escorts ADD COLUMN IF NOT EXISTS map_visible             SMALLINT NOT NULL DEFAULT 1;
ALTER TABLE escorts ADD COLUMN IF NOT EXISTS merged_into_id          INTEGER DEFAULT NULL;
ALTER TABLE escorts ADD COLUMN IF NOT EXISTS telegram_promo_opt_in SMALLINT NOT NULL DEFAULT 0;
ALTER TABLE escorts ADD COLUMN IF NOT EXISTS telegram_promo_status VARCHAR(16) NOT NULL DEFAULT 'pending';
ALTER TABLE escorts ADD COLUMN IF NOT EXISTS telegram_promo_message_id BIGINT DEFAULT NULL;
ALTER TABLE escorts ADD COLUMN IF NOT EXISTS telegram_promo_sent_at TIMESTAMP DEFAULT NULL;
ALTER TABLE escorts ADD COLUMN IF NOT EXISTS telegram_promo_error VARCHAR(500) DEFAULT NULL;

CREATE TABLE IF NOT EXISTS events (
  id          SERIAL PRIMARY KEY,
  title       VARCHAR(200) NOT NULL,
  description TEXT,
  event_date  DATE         NOT NULL DEFAULT CURRENT_DATE,
  event_time  VARCHAR(20)  DEFAULT '',
  venue       VARCHAR(200) DEFAULT '',
  city        VARCHAR(100) DEFAULT 'Nairobi',
  price       INTEGER      DEFAULT 0,
  capacity    INTEGER      DEFAULT 50,
  attending   INTEGER      DEFAULT 0,
  category    VARCHAR(50)  DEFAULT 'Mixer',
  image_url   TEXT,
  featured    SMALLINT     DEFAULT 0,
  is_active   SMALLINT     DEFAULT 1,
  created_at  TIMESTAMP    NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_events_city      ON events (city);
CREATE INDEX IF NOT EXISTS idx_events_is_active ON events (is_active);

CREATE TABLE IF NOT EXISTS escort_videos (
  id          SERIAL PRIMARY KEY,
  escort_id   INTEGER      DEFAULT NULL,
  title       VARCHAR(200) NOT NULL,
  thumbnail   TEXT,
  video_url   TEXT,
  tier        VARCHAR(20)  DEFAULT 'free',
  is_locked   SMALLINT     DEFAULT 0,
  price_kes   INTEGER      DEFAULT 0,
  duration    VARCHAR(20)  DEFAULT '',
  view_count  INTEGER      DEFAULT 0,
  is_active   SMALLINT     DEFAULT 1,
  created_at  TIMESTAMP    NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_ev_escort_id ON escort_videos (escort_id);
CREATE INDEX IF NOT EXISTS idx_ev_is_active ON escort_videos (is_active);

CREATE TABLE IF NOT EXISTS user_follows (
  id         SERIAL PRIMARY KEY,
  user_id    INTEGER   NOT NULL,
  escort_id  INTEGER   NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_user_follows UNIQUE (user_id, escort_id)
);
CREATE INDEX IF NOT EXISTS idx_user_follows_user_id ON user_follows (user_id);
CREATE INDEX IF NOT EXISTS idx_user_follows_escort  ON user_follows (escort_id);

CREATE TABLE IF NOT EXISTS blog_posts (
  id              SERIAL PRIMARY KEY,
  slug            VARCHAR(120) NOT NULL UNIQUE,
  title           VARCHAR(300) NOT NULL,
  excerpt         TEXT,
  content         TEXT,
  author          VARCHAR(100) NOT NULL DEFAULT 'Wet3Camp Editorial',
  category        VARCHAR(80),
  tags            JSONB,
  image_url       VARCHAR(500),
  read_time       SMALLINT DEFAULT 3,
  published       SMALLINT NOT NULL DEFAULT 1,
  seo_title       VARCHAR(120),
  seo_description VARCHAR(200),
  source_url      VARCHAR(500) DEFAULT NULL,
  published_at    TIMESTAMP NOT NULL DEFAULT NOW(),
  updated_at      TIMESTAMP NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_blog_published ON blog_posts (published, published_at);
CREATE INDEX IF NOT EXISTS idx_blog_category  ON blog_posts (category);

CREATE TABLE IF NOT EXISTS support_conversations (
  id                    SERIAL PRIMARY KEY,
  user_id               INTEGER,
  guest_name            VARCHAR(120),
  guest_email           VARCHAR(254),
  guest_token_hash      CHAR(64),
  category              VARCHAR(40) NOT NULL DEFAULT 'general',
  status                VARCHAR(20) NOT NULL DEFAULT 'open',
  admin_unread_count    INTEGER NOT NULL DEFAULT 0,
  customer_unread_count INTEGER NOT NULL DEFAULT 0,
  last_message_at       TIMESTAMP NOT NULL DEFAULT NOW(),
  created_at            TIMESTAMP NOT NULL DEFAULT NOW(),
  updated_at            TIMESTAMP NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_support_conversations_user_status ON support_conversations (user_id, status, last_message_at);
CREATE INDEX IF NOT EXISTS idx_support_conversations_status_last ON support_conversations (status, last_message_at);
CREATE INDEX IF NOT EXISTS idx_support_conversations_guest_hash ON support_conversations (guest_token_hash);

CREATE TABLE IF NOT EXISTS support_messages (
  id              SERIAL PRIMARY KEY,
  conversation_id INTEGER NOT NULL,
  sender_type     VARCHAR(12) NOT NULL,
  sender_user_id  INTEGER,
  content         TEXT NOT NULL,
  read_at         TIMESTAMP,
  created_at      TIMESTAMP NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_support_messages_conversation_created ON support_messages (conversation_id, created_at);
CREATE INDEX IF NOT EXISTS idx_support_messages_unread ON support_messages (conversation_id, sender_type, read_at);

CREATE TABLE IF NOT EXISTS lounge_messages (
  id         SERIAL PRIMARY KEY,
  user_id    INTEGER     NOT NULL,
  category   VARCHAR(20) NOT NULL DEFAULT 'general',
  body       VARCHAR(800) NOT NULL,
  created_at TIMESTAMP   NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_lounge_messages_created ON lounge_messages (created_at, id);
CREATE INDEX IF NOT EXISTS idx_lounge_messages_category_created ON lounge_messages (category, created_at, id);
CREATE INDEX IF NOT EXISTS idx_lounge_messages_user_created ON lounge_messages (user_id, created_at);

CREATE TABLE IF NOT EXISTS lounge_presence (
  id         SERIAL PRIMARY KEY,
  user_id    INTEGER   NOT NULL UNIQUE,
  last_seen  TIMESTAMP NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_lounge_presence_last_seen ON lounge_presence (last_seen);

CREATE TABLE IF NOT EXISTS lounge_conversations (
  id             SERIAL PRIMARY KEY,
  member_one_id  INTEGER   NOT NULL,
  member_two_id  INTEGER   NOT NULL,
  created_at     TIMESTAMP NOT NULL DEFAULT NOW(),
  updated_at     TIMESTAMP NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_lounge_conversations_pair UNIQUE (member_one_id, member_two_id)
);
CREATE INDEX IF NOT EXISTS idx_lounge_conversations_one_updated ON lounge_conversations (member_one_id, updated_at);
CREATE INDEX IF NOT EXISTS idx_lounge_conversations_two_updated ON lounge_conversations (member_two_id, updated_at);

CREATE TABLE IF NOT EXISTS lounge_direct_messages (
  id              SERIAL PRIMARY KEY,
  conversation_id INTEGER   NOT NULL,
  sender_id       INTEGER   NOT NULL,
  body            VARCHAR(800) NOT NULL,
  created_at      TIMESTAMP NOT NULL DEFAULT NOW(),
  read_at         TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_lounge_direct_messages_conversation ON lounge_direct_messages (conversation_id, id);
CREATE INDEX IF NOT EXISTS idx_lounge_direct_messages_sender_created ON lounge_direct_messages (sender_id, created_at);
CREATE INDEX IF NOT EXISTS idx_lounge_direct_messages_unread ON lounge_direct_messages (conversation_id, sender_id, read_at);

-- Weekly appointment windows are stored in Africa/Nairobi local time.
CREATE TABLE IF NOT EXISTS escort_weekly_availability (
  id         SERIAL PRIMARY KEY,
  escort_id  INTEGER NOT NULL,
  weekday    SMALLINT NOT NULL CHECK (weekday BETWEEN 0 AND 6),
  start_time TIME NOT NULL,
  end_time   TIME NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMP NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_escort_weekday UNIQUE (escort_id, weekday),
  CHECK (start_time < end_time)
);
CREATE INDEX IF NOT EXISTS idx_availability_escort ON escort_weekly_availability (escort_id);

CREATE TABLE IF NOT EXISTS escort_availability_exceptions (
  id             SERIAL PRIMARY KEY,
  escort_id      INTEGER NOT NULL,
  exception_date DATE NOT NULL,
  is_available   SMALLINT NOT NULL DEFAULT 0,
  start_time     TIME,
  end_time       TIME,
  created_at     TIMESTAMP NOT NULL DEFAULT NOW(),
  updated_at     TIMESTAMP NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_escort_exception_date UNIQUE (escort_id, exception_date),
  CHECK (start_time IS NULL OR end_time IS NULL OR start_time < end_time)
);
CREATE INDEX IF NOT EXISTS idx_exception_date ON escort_availability_exceptions (exception_date);

CREATE TABLE IF NOT EXISTS saved_searches (
  id            SERIAL PRIMARY KEY,
  user_id       INTEGER NOT NULL,
  name          VARCHAR(100) NOT NULL,
  search_term   VARCHAR(160),
  city          VARCHAR(100),
  area          VARCHAR(100),
  tier          VARCHAR(30),
  service       VARCHAR(100),
  available_only SMALLINT NOT NULL DEFAULT 0,
  is_active     SMALLINT NOT NULL DEFAULT 1,
  created_at    TIMESTAMP NOT NULL DEFAULT NOW(),
  updated_at    TIMESTAMP NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_saved_search_user_active ON saved_searches (user_id, is_active);

CREATE TABLE IF NOT EXISTS saved_search_matches (
  id               SERIAL PRIMARY KEY,
  saved_search_id  INTEGER NOT NULL,
  escort_id        INTEGER NOT NULL,
  created_at       TIMESTAMP NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_saved_search_match UNIQUE (saved_search_id, escort_id)
);
CREATE INDEX IF NOT EXISTS idx_saved_match_escort ON saved_search_matches (escort_id);