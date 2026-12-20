-- Long-lived estimates contain only a group, a temperature bin, and its representative level.
CREATE TABLE feeling_group_baseline (
    temperature_sensitivity varchar(20) NOT NULL,
    temp_min integer NOT NULL,
    temp_max integer NOT NULL,
    bin_width integer NOT NULL,
    temperature_bin smallint NOT NULL,
    temperature_level smallint NOT NULL CHECK (temperature_level BETWEEN 1 AND 7),
    PRIMARY KEY (temperature_sensitivity, temp_min, temp_max, bin_width, temperature_bin)
);

CREATE INDEX feeling_record_unlinked_retention_idx ON feeling_record (recorded_at) WHERE member_id IS NULL;
CREATE INDEX member_withdrawn_retention_idx ON member_member (withdrawn_at) WHERE status = 'WITHDRAWN';
CREATE INDEX community_admin_deletion_retention_idx ON community_admin_deletion (deleted_at);

ALTER TABLE member_member ADD COLUMN retention_hold_until timestamptz;
ALTER TABLE community_admin_deletion ADD COLUMN retention_hold_until timestamptz;

-- Evidence is retained independently of the withdrawn account and its profile.
CREATE TABLE member_withdrawn_terms_evidence (
    member_id uuid NOT NULL,
    kind varchar(40) NOT NULL,
    version integer NOT NULL,
    agreed_at timestamptz NOT NULL,
    expires_at timestamptz NOT NULL,
    PRIMARY KEY (member_id, kind, version)
);
CREATE INDEX member_withdrawn_terms_evidence_expiry_idx ON member_withdrawn_terms_evidence (expires_at);
