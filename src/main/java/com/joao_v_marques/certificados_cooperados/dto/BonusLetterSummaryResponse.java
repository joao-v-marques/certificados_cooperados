package com.joao_v_marques.certificados_cooperados.dto;

import java.time.OffsetDateTime;

// Quem já tem carta salva no ano; quem não aparece aqui está pendente
public record BonusLetterSummaryResponse(
        Integer memberId,
        OffsetDateTime updatedAt
) {}
