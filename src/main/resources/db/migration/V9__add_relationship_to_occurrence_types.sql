-- Indica em qual relacionamento o tipo aparece no lançamento: cooperado, rede ou ambos.
-- O DEFAULT classifica os tipos já cadastrados como de cooperado, que era o único uso original deles.
ALTER TABLE occurrence_types
    ADD COLUMN relationship VARCHAR(20) NOT NULL DEFAULT 'MEMBER',

    ADD CONSTRAINT ck_occurrence_type_relationship CHECK (relationship IN ('MEMBER', 'NETWORK', 'BOTH'));
