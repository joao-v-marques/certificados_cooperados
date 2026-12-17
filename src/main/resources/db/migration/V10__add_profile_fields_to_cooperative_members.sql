-- Dados de perfil do cooperado, usados nos recortes de diversidade (geração, raça e PCD).
-- As datas ficam nulas para quem já estava cadastrado: não há valor razoável a inventar,
-- e a colaboradora completa o cadastro pela tela de cooperados.
ALTER TABLE cooperative_members
    -- A geração (Boomer, Gen. Z...) é derivada desta data, nunca gravada: muda a régua, não muda o dado
    ADD COLUMN birth_date DATE,

    -- Preenchida manualmente no cadastro
    ADD COLUMN admission_date DATE,

    -- Preenchida automaticamente quando o cooperado é finalizado (is_active = false)
    ADD COLUMN exclusion_date DATE,

    ADD COLUMN is_pcd BOOLEAN NOT NULL DEFAULT FALSE,

    -- Categorias de cor/raça do IBGE, autodeclaradas; NOT_DECLARED para quem preferiu não informar
    ADD COLUMN race VARCHAR(20),

    ADD CONSTRAINT ck_cooperative_member_race
        CHECK (race IN ('WHITE', 'BLACK', 'BROWN', 'YELLOW', 'INDIGENOUS', 'NOT_DECLARED')),

    ADD CONSTRAINT ck_cooperative_member_admission_after_birth
        CHECK (admission_date IS NULL OR birth_date IS NULL OR admission_date > birth_date),

    ADD CONSTRAINT ck_cooperative_member_exclusion_after_admission
        CHECK (exclusion_date IS NULL OR admission_date IS NULL OR exclusion_date >= admission_date),

    -- Só quem foi finalizado tem data de exclusão
    ADD CONSTRAINT ck_cooperative_member_exclusion_only_inactive
        CHECK (exclusion_date IS NULL OR is_active = FALSE);
