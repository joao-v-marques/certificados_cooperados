-- Catálogo do que pode entrar na seção de benefícios da carta de pontuação premiada.
-- text_template aceita {n} (a quantidade informada) e {n*K} (quantidade vezes K), que o
-- BenefitTextPolicy formata com dois dígitos: "{n} reuniões ({n*2} consultas)" -> "03 reuniões (06 consultas)"
CREATE TABLE benefit_options (
    id INT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,

    label VARCHAR(100) NOT NULL,          -- nome que a tela mostra no modal
    text_template VARCHAR(200) NOT NULL,  -- texto que vai para a carta
    requires_quantity BOOLEAN NOT NULL,   -- se o colaborador precisa informar o {n}
    sort_order INT NOT NULL,
    is_active BOOLEAN NOT NULL DEFAULT TRUE, -- soft delete, como bonus_events

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

INSERT INTO benefit_options (label, text_template, requires_quantity, sort_order)
VALUES
    ('Benefícios do regimento interno', 'Benefícios descritos no regimento interno da cooperativa', FALSE, 1),
    ('Dias de férias', '{n} dias de férias', TRUE, 2),
    ('Anuidade da Especialidade', 'Anuidade da Especialidade', FALSE, 3),
    ('Reuniões (consultas)', '{n} reuniões ({n*2} consultas)', TRUE, 4);

-- Uma carta por cooperado por ano-base. Só a seção manual de benefícios é guardada: a pontuação
-- sai sempre do relatório da matriz, na hora de gerar o PDF, e o PDF em si não é guardado.
CREATE TABLE bonus_letters (
    id INT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,

    cooperative_member_id INT NOT NULL, -- FK cooperative_members
    base_year INT NOT NULL,             -- o ano dos benefícios é sempre base_year + 1, nunca gravado
    complement VARCHAR(300),            -- texto livre depois dos itens ("que serão pagos na próxima produção.")

    updated_by INT NOT NULL,            -- FK users, quem salvou por último
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    -- FOREIGN KEYS
    CONSTRAINT fk_bonus_letter_member FOREIGN KEY (cooperative_member_id) REFERENCES cooperative_members(id),
    CONSTRAINT fk_bonus_letter_user FOREIGN KEY (updated_by) REFERENCES users(id),

    -- Constraints de checagem
    CONSTRAINT uq_bonus_letter_member_year UNIQUE (cooperative_member_id, base_year)
);

-- O resumo e o lote buscam por ano; a unique acima começa pelo cooperado e não serve para isso
CREATE INDEX ix_bonus_letter_base_year ON bonus_letters (base_year);

-- Os itens escolhidos, na ordem em que saem na frase
CREATE TABLE bonus_letter_items (
    id INT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,

    bonus_letter_id INT NOT NULL,   -- FK bonus_letters
    benefit_option_id INT NOT NULL, -- FK benefit_options, só para rastrear de onde o texto veio
    quantity INT,                   -- nula quando a opção não pede quantidade

    -- Cópia do texto final no momento em que foi salvo: editar o catálogo depois não muda carta já emitida
    rendered_text VARCHAR(250) NOT NULL,
    position INT NOT NULL,

    -- FOREIGN KEYS
    CONSTRAINT fk_bonus_letter_item_letter FOREIGN KEY (bonus_letter_id) REFERENCES bonus_letters(id) ON DELETE CASCADE,
    CONSTRAINT fk_bonus_letter_item_option FOREIGN KEY (benefit_option_id) REFERENCES benefit_options(id),

    -- Constraints de checagem
    CONSTRAINT ck_bonus_letter_item_quantity CHECK (quantity IS NULL OR quantity > 0),
    CONSTRAINT uq_bonus_letter_item_position UNIQUE (bonus_letter_id, position)
);
