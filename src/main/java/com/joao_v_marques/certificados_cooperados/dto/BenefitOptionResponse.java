package com.joao_v_marques.certificados_cooperados.dto;

// Uma opção do catálogo como o modal mostra: o rótulo para escolher e o modelo para a tela
// saber se pede quantidade. O texto final quem monta é o backend.
public record BenefitOptionResponse(
        Integer id,
        String label,
        String textTemplate,
        boolean requiresQuantity
) {}
