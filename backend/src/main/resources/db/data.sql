-- Synthetic demo data only. No real customer information.
-- Demo accounts: all use the local-only password Demo@1234, stored as BCrypt hashes.
INSERT IGNORE INTO app_users (id, username, display_name, role, password_hash) VALUES
    (1, 'customer_lin', '林女士', 'CUSTOMER', '$2a$10$YmBL/h4kDfAcYun2Zgowd.AC96rWQy1Kh5C80mUvh1MKzzKnFeIjK'),
    (2, 'customer_zhou', '周先生', 'CUSTOMER', '$2a$10$YmBL/h4kDfAcYun2Zgowd.AC96rWQy1Kh5C80mUvh1MKzzKnFeIjK'),
    (3, 'agent_chen', '陈坐席', 'AGENT', '$2a$10$YmBL/h4kDfAcYun2Zgowd.AC96rWQy1Kh5C80mUvh1MKzzKnFeIjK');

INSERT IGNORE INTO service_items (id, name, duration_minutes, price_cents) VALUES
    (101, '日常保洁', 120, 19900),
    (102, '空调清洗', 120, 15900);

INSERT IGNORE INTO technicians (id, name) VALUES
    (201, '李阿姨'),
    (202, '王师傅'),
    (203, '张师傅');

INSERT IGNORE INTO technician_services (technician_id, service_item_id) VALUES
    (201, 101),
    (202, 101),
    (203, 102);

INSERT IGNORE INTO service_orders (id, customer_id, service_item_id, service_address, order_status) VALUES
    (1001, 1, 101, '深圳市南山区科技园科苑路 88 号 3 栋 502', 'SCHEDULED'),
    (1002, 1, 102, '深圳市南山区科技园科苑路 88 号 3 栋 502', 'SCHEDULED'),
    (1003, 2, 101, '深圳市宝安区新安街道海旺路 18 号 2 栋 901', 'SCHEDULED');

-- Slots are generated relative to the date when the database is initialised.
-- 101 = 日常保洁 (technicians 201/202), 102 = 空调清洗 (technician 203).
INSERT IGNORE INTO service_slots (id, technician_id, service_item_id, start_time, end_time, status) VALUES
    (5001, 201, 101, TIMESTAMP(DATE_ADD(CURDATE(), INTERVAL 2 DAY), '09:00:00'), TIMESTAMP(DATE_ADD(CURDATE(), INTERVAL 2 DAY), '11:00:00'), 'BOOKED'),
    (5002, 201, 101, TIMESTAMP(DATE_ADD(CURDATE(), INTERVAL 2 DAY), '14:00:00'), TIMESTAMP(DATE_ADD(CURDATE(), INTERVAL 2 DAY), '16:00:00'), 'AVAILABLE'),
    (5003, 202, 101, TIMESTAMP(DATE_ADD(CURDATE(), INTERVAL 2 DAY), '09:00:00'), TIMESTAMP(DATE_ADD(CURDATE(), INTERVAL 2 DAY), '11:00:00'), 'AVAILABLE'),
    (5004, 201, 101, TIMESTAMP(DATE_ADD(CURDATE(), INTERVAL 3 DAY), '09:00:00'), TIMESTAMP(DATE_ADD(CURDATE(), INTERVAL 3 DAY), '11:00:00'), 'AVAILABLE'),
    (5005, 202, 101, TIMESTAMP(DATE_ADD(CURDATE(), INTERVAL 3 DAY), '14:00:00'), TIMESTAMP(DATE_ADD(CURDATE(), INTERVAL 3 DAY), '16:00:00'), 'AVAILABLE'),
    (5006, 202, 101, TIMESTAMP(DATE_ADD(CURDATE(), INTERVAL 4 DAY), '09:00:00'), TIMESTAMP(DATE_ADD(CURDATE(), INTERVAL 4 DAY), '11:00:00'), 'AVAILABLE'),
    (5007, 201, 101, TIMESTAMP(DATE_ADD(CURDATE(), INTERVAL 4 DAY), '14:00:00'), TIMESTAMP(DATE_ADD(CURDATE(), INTERVAL 4 DAY), '16:00:00'), 'AVAILABLE'),
    -- Expired AVAILABLE row used by regression tests: APIs must filter it and reschedule must reject it.
    (5099, 201, 101, TIMESTAMP(DATE_SUB(CURDATE(), INTERVAL 1 DAY), '09:00:00'), TIMESTAMP(DATE_SUB(CURDATE(), INTERVAL 1 DAY), '11:00:00'), 'AVAILABLE'),
    (5101, 203, 102, TIMESTAMP(DATE_ADD(CURDATE(), INTERVAL 1 DAY), '14:00:00'), TIMESTAMP(DATE_ADD(CURDATE(), INTERVAL 1 DAY), '16:00:00'), 'BOOKED'),
    (5102, 203, 102, TIMESTAMP(DATE_ADD(CURDATE(), INTERVAL 2 DAY), '14:00:00'), TIMESTAMP(DATE_ADD(CURDATE(), INTERVAL 2 DAY), '16:00:00'), 'AVAILABLE'),
    (5103, 203, 102, TIMESTAMP(DATE_ADD(CURDATE(), INTERVAL 3 DAY), '14:00:00'), TIMESTAMP(DATE_ADD(CURDATE(), INTERVAL 3 DAY), '16:00:00'), 'AVAILABLE'),
    (5104, 203, 102, TIMESTAMP(DATE_ADD(CURDATE(), INTERVAL 4 DAY), '14:00:00'), TIMESTAMP(DATE_ADD(CURDATE(), INTERVAL 4 DAY), '16:00:00'), 'AVAILABLE'),
    (5105, 203, 102, TIMESTAMP(DATE_ADD(CURDATE(), INTERVAL 5 DAY), '09:00:00'), TIMESTAMP(DATE_ADD(CURDATE(), INTERVAL 5 DAY), '11:00:00'), 'AVAILABLE'),
    (5201, 202, 101, TIMESTAMP(DATE_ADD(CURDATE(), INTERVAL 3 DAY), '09:00:00'), TIMESTAMP(DATE_ADD(CURDATE(), INTERVAL 3 DAY), '11:00:00'), 'BOOKED');

INSERT IGNORE INTO appointments (id, order_id, technician_id, slot_id, start_time, end_time, status) VALUES
    (3001, 1001, 201, 5001,
        TIMESTAMP(DATE_ADD(CURDATE(), INTERVAL 2 DAY), '09:00:00'),
        TIMESTAMP(DATE_ADD(CURDATE(), INTERVAL 2 DAY), '11:00:00'), 'SCHEDULED'),
    (3002, 1002, 203, 5101,
        TIMESTAMP(DATE_ADD(CURDATE(), INTERVAL 1 DAY), '14:00:00'),
        TIMESTAMP(DATE_ADD(CURDATE(), INTERVAL 1 DAY), '16:00:00'), 'SCHEDULED'),
    (3003, 1003, 202, 5201,
        TIMESTAMP(DATE_ADD(CURDATE(), INTERVAL 3 DAY), '09:00:00'),
        TIMESTAMP(DATE_ADD(CURDATE(), INTERVAL 3 DAY), '11:00:00'), 'SCHEDULED');
