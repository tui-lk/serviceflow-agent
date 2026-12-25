CREATE TABLE IF NOT EXISTS app_users (
    id BIGINT NOT NULL AUTO_INCREMENT,
    username VARCHAR(50) NOT NULL,
    display_name VARCHAR(100) NOT NULL,
    role VARCHAR(20) NOT NULL,
    token_hash CHAR(64) NOT NULL,
    password_hash VARCHAR(100) NOT NULL,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    UNIQUE KEY uk_app_users_username (username),
    UNIQUE KEY uk_app_users_token_hash (token_hash)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS service_items (
    id BIGINT NOT NULL,
    name VARCHAR(100) NOT NULL,
    duration_minutes INT NOT NULL,
    price_cents INT NOT NULL,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS technicians (
    id BIGINT NOT NULL,
    name VARCHAR(100) NOT NULL,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS technician_services (
    technician_id BIGINT NOT NULL,
    service_item_id BIGINT NOT NULL,
    PRIMARY KEY (technician_id, service_item_id),
    CONSTRAINT fk_tech_services_tech FOREIGN KEY (technician_id) REFERENCES technicians (id),
    CONSTRAINT fk_tech_services_item FOREIGN KEY (service_item_id) REFERENCES service_items (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS service_orders (
    id BIGINT NOT NULL,
    customer_id BIGINT NOT NULL,
    service_item_id BIGINT NOT NULL,
    service_address VARCHAR(255) NOT NULL,
    order_status VARCHAR(20) NOT NULL DEFAULT 'SCHEDULED',
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    CONSTRAINT fk_orders_customer FOREIGN KEY (customer_id) REFERENCES app_users (id),
    CONSTRAINT fk_orders_item FOREIGN KEY (service_item_id) REFERENCES service_items (id),
    INDEX idx_orders_customer (customer_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS service_slots (
    id BIGINT NOT NULL,
    technician_id BIGINT NOT NULL,
    service_item_id BIGINT NOT NULL,
    start_time DATETIME NOT NULL,
    end_time DATETIME NOT NULL,
    status VARCHAR(20) NOT NULL DEFAULT 'AVAILABLE',
    PRIMARY KEY (id),
    CONSTRAINT fk_slots_tech FOREIGN KEY (technician_id) REFERENCES technicians (id),
    CONSTRAINT fk_slots_item FOREIGN KEY (service_item_id) REFERENCES service_items (id),
    INDEX idx_slots_item_status_time (service_item_id, status, start_time)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS appointments (
    id BIGINT NOT NULL AUTO_INCREMENT,
    order_id BIGINT NOT NULL,
    technician_id BIGINT NOT NULL,
    slot_id BIGINT NOT NULL,
    start_time DATETIME NOT NULL,
    end_time DATETIME NOT NULL,
    status VARCHAR(20) NOT NULL DEFAULT 'SCHEDULED',
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    UNIQUE KEY uk_appointments_order (order_id),
    UNIQUE KEY uk_appointments_slot (slot_id),
    CONSTRAINT fk_appointments_order FOREIGN KEY (order_id) REFERENCES service_orders (id),
    CONSTRAINT fk_appointments_tech FOREIGN KEY (technician_id) REFERENCES technicians (id),
    CONSTRAINT fk_appointments_slot FOREIGN KEY (slot_id) REFERENCES service_slots (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS tickets (
    id BIGINT NOT NULL AUTO_INCREMENT,
    customer_id BIGINT NOT NULL,
    order_id BIGINT NULL,
    type VARCHAR(30) NOT NULL,
    status VARCHAR(20) NOT NULL,
    priority VARCHAR(20) NOT NULL,
    summary VARCHAR(500) NOT NULL,
    details TEXT NULL,
    assignee_id BIGINT NULL,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    CONSTRAINT fk_tickets_customer FOREIGN KEY (customer_id) REFERENCES app_users (id),
    CONSTRAINT fk_tickets_order FOREIGN KEY (order_id) REFERENCES service_orders (id),
    CONSTRAINT fk_tickets_assignee FOREIGN KEY (assignee_id) REFERENCES app_users (id),
    INDEX idx_tickets_customer (customer_id, created_at),
    INDEX idx_tickets_status (status, created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS ticket_events (
    id BIGINT NOT NULL AUTO_INCREMENT,
    ticket_id BIGINT NOT NULL,
    event_type VARCHAR(40) NOT NULL,
    actor_user_id BIGINT NULL,
    actor_role VARCHAR(20) NULL,
    content VARCHAR(1000) NOT NULL,
    metadata_json VARCHAR(1000) NULL,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    CONSTRAINT fk_ticket_events_ticket FOREIGN KEY (ticket_id) REFERENCES tickets (id),
    INDEX idx_ticket_events_ticket (ticket_id, created_at, id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS reschedule_confirmations (
    id CHAR(36) NOT NULL,
    customer_id BIGINT NOT NULL,
    order_id BIGINT NOT NULL,
    old_slot_id BIGINT NOT NULL,
    new_slot_id BIGINT NOT NULL,
    summary VARCHAR(1000) NOT NULL,
    status VARCHAR(20) NOT NULL,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    expires_at DATETIME NOT NULL,
    confirmed_at DATETIME NULL,
    consumed_at DATETIME NULL,
    PRIMARY KEY (id),
    CONSTRAINT fk_confirmations_customer FOREIGN KEY (customer_id) REFERENCES app_users (id),
    CONSTRAINT fk_confirmations_order FOREIGN KEY (order_id) REFERENCES service_orders (id),
    CONSTRAINT fk_confirmations_old_slot FOREIGN KEY (old_slot_id) REFERENCES service_slots (id),
    CONSTRAINT fk_confirmations_new_slot FOREIGN KEY (new_slot_id) REFERENCES service_slots (id),
    INDEX idx_confirmations_customer (customer_id, created_at),
    INDEX idx_confirmations_order (order_id, status)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS idempotency_records (
    idempotency_key VARCHAR(128) NOT NULL,
    customer_id BIGINT NOT NULL,
    operation VARCHAR(50) NOT NULL,
    request_hash CHAR(64) NOT NULL,
    status VARCHAR(20) NOT NULL,
    response_json MEDIUMTEXT NULL,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (idempotency_key),
    CONSTRAINT fk_idempotency_customer FOREIGN KEY (customer_id) REFERENCES app_users (id),
    INDEX idx_idempotency_customer (customer_id, created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS conversations (
    id CHAR(36) NOT NULL,
    customer_id BIGINT NOT NULL,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    CONSTRAINT fk_conversations_customer FOREIGN KEY (customer_id) REFERENCES app_users (id),
    INDEX idx_conversations_customer (customer_id, created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS conversation_messages (
    id BIGINT NOT NULL AUTO_INCREMENT,
    conversation_id CHAR(36) NOT NULL,
    role VARCHAR(20) NOT NULL,
    content TEXT NOT NULL,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    CONSTRAINT fk_conv_messages_conversation FOREIGN KEY (conversation_id) REFERENCES conversations (id),
    INDEX idx_conv_messages_conversation (conversation_id, id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS conversation_confirmations (
    id BIGINT NOT NULL AUTO_INCREMENT,
    conversation_id CHAR(36) NOT NULL,
    confirmation_id CHAR(36) NOT NULL,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    UNIQUE KEY uk_conv_confirmation (conversation_id, confirmation_id),
    CONSTRAINT fk_conv_confirmations_conversation FOREIGN KEY (conversation_id) REFERENCES conversations (id),
    CONSTRAINT fk_conv_confirmations_confirmation FOREIGN KEY (confirmation_id) REFERENCES reschedule_confirmations (id),
    INDEX idx_conv_confirmations_confirmation (confirmation_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS agent_runs (
    id BIGINT NOT NULL AUTO_INCREMENT,
    trace_id CHAR(36) NOT NULL,
    conversation_id CHAR(36) NOT NULL,
    customer_id BIGINT NOT NULL,
    trigger_type VARCHAR(30) NOT NULL,
    model_name VARCHAR(80) NULL,
    status VARCHAR(30) NOT NULL,
    started_at DATETIME NOT NULL,
    finished_at DATETIME NULL,
    latency_ms BIGINT NULL,
    prompt_tokens INT NULL,
    completion_tokens INT NULL,
    total_tokens INT NULL,
    finish_reason VARCHAR(40) NULL,
    handoff_ticket_id BIGINT NULL,
    error_code VARCHAR(80) NULL,
    error_message VARCHAR(500) NULL,
    PRIMARY KEY (id),
    UNIQUE KEY uk_agent_runs_trace (trace_id),
    CONSTRAINT fk_agent_runs_conversation FOREIGN KEY (conversation_id) REFERENCES conversations (id),
    INDEX idx_agent_runs_conversation (conversation_id, id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS agent_steps (
    id BIGINT NOT NULL AUTO_INCREMENT,
    run_id BIGINT NOT NULL,
    step_no INT NOT NULL,
    step_type VARCHAR(30) NOT NULL,
    tool_name VARCHAR(100) NULL,
    arguments_json TEXT NULL,
    content TEXT NULL,
    result_text MEDIUMTEXT NULL,
    is_error TINYINT(1) NULL,
    duration_ms BIGINT NULL,
    prompt_tokens INT NULL,
    completion_tokens INT NULL,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    CONSTRAINT fk_agent_steps_run FOREIGN KEY (run_id) REFERENCES agent_runs (id),
    INDEX idx_agent_steps_run (run_id, step_no, id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
