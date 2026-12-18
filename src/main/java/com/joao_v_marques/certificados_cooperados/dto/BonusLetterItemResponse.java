package com.joao_v_marques.certificados_cooperados.dto;

public record BonusLetterItemResponse(
        Integer optionId,
        Integer quantity,
        String renderedText,
        int position
) {}
