-- 校园墙 MySQL 8.0+ 表结构，金额单位为分，时间统一存 UTC。
-- 在独立的 campus_wall 数据库中执行；本脚本不删除已有数据。
CREATE TABLE IF NOT EXISTS users (
 id VARCHAR(40) PRIMARY KEY, username VARCHAR(40) NOT NULL UNIQUE,
 password_hash VARCHAR(256) NOT NULL, nickname VARCHAR(40) NOT NULL,
 real_name VARCHAR(40) NOT NULL DEFAULT '', student_id VARCHAR(30) UNIQUE,
 role ENUM('student','moderator','admin') NOT NULL DEFAULT 'student',
 verified BOOLEAN NOT NULL DEFAULT FALSE, bio VARCHAR(240) NOT NULL DEFAULT '',
 created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
CREATE TABLE IF NOT EXISTS anonymous_identities (
 user_id VARCHAR(40) PRIMARY KEY, public_id VARCHAR(40) NOT NULL UNIQUE,
 nickname VARCHAR(40) NOT NULL UNIQUE,
 FOREIGN KEY(user_id) REFERENCES users(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
CREATE TABLE IF NOT EXISTS sessions (
 token_hash CHAR(64) PRIMARY KEY, user_id VARCHAR(40) NOT NULL,
 csrf_token CHAR(64) NOT NULL, expires_at DATETIME(3) NOT NULL,
 FOREIGN KEY(user_id) REFERENCES users(id), INDEX(expires_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
CREATE TABLE IF NOT EXISTS verification_codes (
 user_id VARCHAR(40) PRIMARY KEY, student_id VARCHAR(30) NOT NULL,
 code_hash CHAR(64) NOT NULL, attempts INT NOT NULL DEFAULT 0,
 expires_at DATETIME(3) NOT NULL, sent_at DATETIME(3) NOT NULL,
 FOREIGN KEY(user_id) REFERENCES users(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
CREATE TABLE IF NOT EXISTS restrictions (
 id VARCHAR(40) PRIMARY KEY, user_id VARCHAR(40) NOT NULL,
 kind ENUM('mute','ban','trade') NOT NULL, reason VARCHAR(500) NOT NULL,
 starts_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
 ends_at DATETIME(3), revoked_at DATETIME(3),
 FOREIGN KEY(user_id) REFERENCES users(id), INDEX(user_id,revoked_at,ends_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
CREATE TABLE IF NOT EXISTS categories (
 id VARCHAR(40) PRIMARY KEY, name VARCHAR(40) NOT NULL UNIQUE,
 kind ENUM('post','product') NOT NULL DEFAULT 'post', enabled BOOLEAN NOT NULL DEFAULT TRUE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
CREATE TABLE IF NOT EXISTS posts (
 id VARCHAR(40) PRIMARY KEY, author_id VARCHAR(40) NOT NULL,
 title VARCHAR(100) NOT NULL, content TEXT NOT NULL,
 identity_mode ENUM('normal','anonymous') NOT NULL,
 category_id VARCHAR(40) NOT NULL, tags JSON NOT NULL, images JSON NOT NULL,
 status ENUM('draft','pending','returned','rejected','published','hidden','deleted') NOT NULL,
 version INT NOT NULL DEFAULT 1, review_note VARCHAR(500) NOT NULL DEFAULT '',
 resolved BOOLEAN NOT NULL DEFAULT FALSE,
 created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
 updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
 FOREIGN KEY(author_id) REFERENCES users(id), FOREIGN KEY(category_id) REFERENCES categories(id),
 INDEX(status,created_at), INDEX(author_id,updated_at), INDEX(category_id,status)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
CREATE TABLE IF NOT EXISTS post_revisions (
 id VARCHAR(40) PRIMARY KEY, post_id VARCHAR(40) NOT NULL, version INT NOT NULL,
 snapshot JSON NOT NULL, created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
 FOREIGN KEY(post_id) REFERENCES posts(id), UNIQUE(post_id,version)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
CREATE TABLE IF NOT EXISTS comments (
 id VARCHAR(40) PRIMARY KEY, post_id VARCHAR(40) NOT NULL, author_id VARCHAR(40) NOT NULL,
 parent_id VARCHAR(40), content VARCHAR(2000) NOT NULL,
 identity_mode ENUM('normal','anonymous') NOT NULL,
 status ENUM('published','pending','rejected','hidden','deleted') NOT NULL,
 created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
 FOREIGN KEY(post_id) REFERENCES posts(id), FOREIGN KEY(author_id) REFERENCES users(id),
 FOREIGN KEY(parent_id) REFERENCES comments(id), INDEX(post_id,status,created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
CREATE TABLE IF NOT EXISTS reactions (
 user_id VARCHAR(40) NOT NULL, post_id VARCHAR(40) NOT NULL,
 kind ENUM('like','favorite') NOT NULL,
 created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
 PRIMARY KEY(user_id,post_id,kind),
 FOREIGN KEY(user_id) REFERENCES users(id), FOREIGN KEY(post_id) REFERENCES posts(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
CREATE TABLE IF NOT EXISTS products (
 id VARCHAR(40) PRIMARY KEY, seller_id VARCHAR(40) NOT NULL,
 title VARCHAR(100) NOT NULL, description TEXT NOT NULL,
 category_id VARCHAR(40) NOT NULL, condition_label VARCHAR(30) NOT NULL,
 price_cents INT NOT NULL, images JSON NOT NULL, delivery_modes JSON NOT NULL,
 status ENUM('draft','pending','returned','rejected','available','reserved','sold','hidden','off') NOT NULL,
 version INT NOT NULL DEFAULT 1, review_note VARCHAR(500) NOT NULL DEFAULT '',
 created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
 updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
 FOREIGN KEY(seller_id) REFERENCES users(id), FOREIGN KEY(category_id) REFERENCES categories(id),
 CHECK(price_cents > 0), INDEX(status,created_at), INDEX(seller_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
CREATE TABLE IF NOT EXISTS product_revisions (
 id VARCHAR(40) PRIMARY KEY, product_id VARCHAR(40) NOT NULL, version INT NOT NULL,
 snapshot JSON NOT NULL, UNIQUE(product_id,version), FOREIGN KEY(product_id) REFERENCES products(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
CREATE TABLE IF NOT EXISTS review_tasks (
 id VARCHAR(40) PRIMARY KEY, target_type ENUM('post','comment','product') NOT NULL,
 target_id VARCHAR(40) NOT NULL, target_version INT NOT NULL DEFAULT 1,
 status ENUM('pending','approved','returned','rejected','superseded') NOT NULL DEFAULT 'pending',
 reviewer_id VARCHAR(40), reason VARCHAR(500) NOT NULL DEFAULT '',
 created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3), reviewed_at DATETIME(3),
 FOREIGN KEY(reviewer_id) REFERENCES users(id), INDEX(status,created_at), INDEX(target_type,target_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
CREATE TABLE IF NOT EXISTS wallets (
 user_id VARCHAR(40) PRIMARY KEY, balance_cents INT NOT NULL DEFAULT 0,
 FOREIGN KEY(user_id) REFERENCES users(id), CHECK(balance_cents >= 0)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
CREATE TABLE IF NOT EXISTS orders (
 id VARCHAR(40) PRIMARY KEY, product_id VARCHAR(40) NOT NULL,
 buyer_id VARCHAR(40) NOT NULL, seller_id VARCHAR(40) NOT NULL,
 product_snapshot JSON NOT NULL, amount_cents INT NOT NULL,
 delivery_mode ENUM('meetup','shipping') NOT NULL, delivery JSON NOT NULL,
 status ENUM('unpaid','paid','delivered','completed','cancelled','refund_requested','refunded','disputed') NOT NULL,
 previous_status VARCHAR(30), escrow_cents INT NOT NULL DEFAULT 0,
 expires_at DATETIME(3) NOT NULL, created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
 paid_at DATETIME(3), delivered_at DATETIME(3), completed_at DATETIME(3),
 FOREIGN KEY(product_id) REFERENCES products(id), FOREIGN KEY(buyer_id) REFERENCES users(id),
 FOREIGN KEY(seller_id) REFERENCES users(id), CHECK(amount_cents > 0), CHECK(escrow_cents >= 0),
 INDEX(buyer_id,created_at), INDEX(seller_id,created_at), INDEX(status,expires_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
CREATE TABLE IF NOT EXISTS payments (
 id VARCHAR(40) PRIMARY KEY, order_id VARCHAR(40) NOT NULL UNIQUE,
 amount_cents INT NOT NULL, created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
 FOREIGN KEY(order_id) REFERENCES orders(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
CREATE TABLE IF NOT EXISTS refunds (
 id VARCHAR(40) PRIMARY KEY, order_id VARCHAR(40) NOT NULL UNIQUE,
 amount_cents INT NOT NULL, reason VARCHAR(500) NOT NULL,
 created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3), FOREIGN KEY(order_id) REFERENCES orders(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
CREATE TABLE IF NOT EXISTS ledger_entries (
 id VARCHAR(40) PRIMARY KEY, user_id VARCHAR(40) NOT NULL, order_id VARCHAR(40),
 business_key VARCHAR(100) NOT NULL UNIQUE,
 kind ENUM('initial','topup','payment','refund','settlement','after_sale_refund') NOT NULL,
 amount_cents INT NOT NULL, balance_after_cents INT NOT NULL,
 created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
 FOREIGN KEY(user_id) REFERENCES users(id), FOREIGN KEY(order_id) REFERENCES orders(id),
 INDEX(user_id,created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
CREATE TABLE IF NOT EXISTS disputes (
 id VARCHAR(40) PRIMARY KEY, order_id VARCHAR(40) NOT NULL UNIQUE,
 applicant_id VARCHAR(40) NOT NULL, reason VARCHAR(1000) NOT NULL,
 response VARCHAR(1000) NOT NULL DEFAULT '',
 status ENUM('pending','refunded','settled','closed') NOT NULL DEFAULT 'pending',
 result VARCHAR(1000) NOT NULL DEFAULT '', handler_id VARCHAR(40),
 created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
 FOREIGN KEY(order_id) REFERENCES orders(id), FOREIGN KEY(applicant_id) REFERENCES users(id),
 FOREIGN KEY(handler_id) REFERENCES users(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
CREATE TABLE IF NOT EXISTS conversations (
 id VARCHAR(40) PRIMARY KEY, pair_key VARCHAR(100) NOT NULL UNIQUE,
 identity_mode ENUM('normal','anonymous') NOT NULL, source_post_id VARCHAR(40),
 updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3), FOREIGN KEY(source_post_id) REFERENCES posts(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
CREATE TABLE IF NOT EXISTS conversation_members (
 conversation_id VARCHAR(40) NOT NULL, user_id VARCHAR(40) NOT NULL,
 member_id VARCHAR(40) NOT NULL UNIQUE, read_at DATETIME(3),
 PRIMARY KEY(conversation_id,user_id), FOREIGN KEY(conversation_id) REFERENCES conversations(id),
 FOREIGN KEY(user_id) REFERENCES users(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
CREATE TABLE IF NOT EXISTS messages (
 id VARCHAR(40) PRIMARY KEY, conversation_id VARCHAR(40) NOT NULL,
 sender_id VARCHAR(40) NOT NULL, content VARCHAR(2000) NOT NULL,
 created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
 FOREIGN KEY(conversation_id) REFERENCES conversations(id), FOREIGN KEY(sender_id) REFERENCES users(id),
 INDEX(conversation_id,created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
CREATE TABLE IF NOT EXISTS blocks (
 blocker_id VARCHAR(40) NOT NULL, blocked_id VARCHAR(40) NOT NULL,
 PRIMARY KEY(blocker_id,blocked_id), FOREIGN KEY(blocker_id) REFERENCES users(id),
 FOREIGN KEY(blocked_id) REFERENCES users(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
CREATE TABLE IF NOT EXISTS reports (
 id VARCHAR(40) PRIMARY KEY, reporter_id VARCHAR(40) NOT NULL,
 target_type ENUM('post','comment','product','message') NOT NULL, target_id VARCHAR(40) NOT NULL,
 reason VARCHAR(500) NOT NULL, evidence JSON NOT NULL,
 status ENUM('pending','resolved') NOT NULL DEFAULT 'pending', result VARCHAR(1000) NOT NULL DEFAULT '',
 handler_id VARCHAR(40), created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
 FOREIGN KEY(reporter_id) REFERENCES users(id), FOREIGN KEY(handler_id) REFERENCES users(id),
 INDEX(target_type,target_id,status)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
CREATE TABLE IF NOT EXISTS moderation_actions (
 id VARCHAR(40) PRIMARY KEY, actor_id VARCHAR(40) NOT NULL, user_id VARCHAR(40) NOT NULL,
 target_type VARCHAR(30) NOT NULL, target_id VARCHAR(40) NOT NULL,
 action VARCHAR(30) NOT NULL, reason VARCHAR(500) NOT NULL, before_state VARCHAR(30),
 restriction_id VARCHAR(40), revoked_at DATETIME(3),
 created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
 FOREIGN KEY(actor_id) REFERENCES users(id), FOREIGN KEY(user_id) REFERENCES users(id),
 FOREIGN KEY(restriction_id) REFERENCES restrictions(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
CREATE TABLE IF NOT EXISTS appeals (
 id VARCHAR(40) PRIMARY KEY, user_id VARCHAR(40) NOT NULL, action_id VARCHAR(40) NOT NULL UNIQUE,
 reason VARCHAR(1000) NOT NULL, status ENUM('pending','approved','rejected') NOT NULL DEFAULT 'pending',
 result VARCHAR(1000) NOT NULL DEFAULT '', handler_id VARCHAR(40),
 created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
 FOREIGN KEY(user_id) REFERENCES users(id), FOREIGN KEY(action_id) REFERENCES moderation_actions(id),
 FOREIGN KEY(handler_id) REFERENCES users(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
CREATE TABLE IF NOT EXISTS notifications (
 id VARCHAR(40) PRIMARY KEY, user_id VARCHAR(40) NOT NULL, kind VARCHAR(30) NOT NULL,
 title VARCHAR(100) NOT NULL, content VARCHAR(1000) NOT NULL,
 target_type VARCHAR(30), target_id VARCHAR(40), is_read BOOLEAN NOT NULL DEFAULT FALSE,
 created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
 FOREIGN KEY(user_id) REFERENCES users(id), INDEX(user_id,is_read,created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
CREATE TABLE IF NOT EXISTS sensitive_words (
 id VARCHAR(40) PRIMARY KEY, word VARCHAR(80) NOT NULL UNIQUE,
 level ENUM('block','review') NOT NULL, enabled BOOLEAN NOT NULL DEFAULT TRUE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
CREATE TABLE IF NOT EXISTS audit_logs (
 id VARCHAR(40) PRIMARY KEY, actor_id VARCHAR(40), action VARCHAR(60) NOT NULL,
 target_type VARCHAR(30) NOT NULL, target_id VARCHAR(40) NOT NULL, detail JSON NOT NULL,
 created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3), FOREIGN KEY(actor_id) REFERENCES users(id),
 INDEX(created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
CREATE TABLE IF NOT EXISTS media_assets (
 id VARCHAR(40) PRIMARY KEY, owner_id VARCHAR(40) NOT NULL, filename VARCHAR(100) NOT NULL UNIQUE,
 mime_type VARCHAR(40) NOT NULL, size_bytes INT NOT NULL,
 created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3), FOREIGN KEY(owner_id) REFERENCES users(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
