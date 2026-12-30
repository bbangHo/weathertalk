-- 게시물·작성자 신고와 차단. 신고는 운영자가 확인하고, 1년 뒤 지운다.
CREATE TABLE community_report (
    id               uuid PRIMARY KEY,
    reporter_id      uuid          NOT NULL,
    target_type      varchar(10)   NOT NULL,
    target_id        uuid          NOT NULL,
    target_author_id uuid          NOT NULL,
    reason           varchar(20)   NOT NULL,
    body             varchar(2000),                     -- 작성자가 지워도 확인할 수 있게 남기는 사본
    created_at       timestamp with time zone NOT NULL,
    CONSTRAINT community_report_once_uk UNIQUE (reporter_id, target_id),
    CONSTRAINT community_report_type_ck CHECK (target_type IN ('POST', 'COMMENT')),
    CONSTRAINT community_report_reason_ck CHECK (reason IN ('ABUSE', 'ILLEGAL', 'SPAM', 'PRIVACY', 'USER', 'OTHER'))
);

CREATE TABLE community_block (
    id         uuid PRIMARY KEY,
    blocker_id uuid NOT NULL,
    blocked_id uuid NOT NULL,
    created_at timestamp with time zone NOT NULL,
    CONSTRAINT community_block_once_uk UNIQUE (blocker_id, blocked_id)
);
