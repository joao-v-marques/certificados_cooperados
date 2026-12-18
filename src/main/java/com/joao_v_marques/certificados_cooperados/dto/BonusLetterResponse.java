package com.joao_v_marques.certificados_cooperados.dto;

import java.time.OffsetDateTime;
import java.util.List;

// benefitsSentence é a frase exatamente como sai no PDF: a tela mostra a prévia daqui, sem
// repetir em JS a regra de montagem.
public record BonusLetterResponse(
        Integer memberId,
        int baseYear,
        int benefitsYear,
        List<BonusLetterItemResponse> items,
        String complement,
        String benefitsSentence,
        OffsetDateTime updatedAt
) {}
