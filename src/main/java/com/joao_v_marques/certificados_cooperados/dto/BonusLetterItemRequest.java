package com.joao_v_marques.certificados_cooperados.dto;

// quantity é Integer, e não int: nas opções sem quantidade ela vem ausente ou nula
public record BonusLetterItemRequest(
        Integer optionId,
        Integer quantity
) {}
