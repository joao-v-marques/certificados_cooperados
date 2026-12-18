package com.joao_v_marques.certificados_cooperados.dto;

import jakarta.validation.constraints.NotNull;

import java.util.List;

// A carta inteira de uma vez: salvar substitui todos os itens, na ordem em que vieram.
// As regras de quantidade e de catálogo dependem do banco e ficam no service.
public record BonusLetterRequest(

        @NotNull(message = "Escolha pelo menos um benefício.")
        List<BonusLetterItemRequest> items,

        // Opcional: texto livre depois dos itens
        String complement
) {}
