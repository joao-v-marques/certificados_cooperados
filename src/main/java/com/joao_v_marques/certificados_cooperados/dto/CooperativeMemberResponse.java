package com.joao_v_marques.certificados_cooperados.dto;

import com.joao_v_marques.certificados_cooperados.entity.Generation;
import com.joao_v_marques.certificados_cooperados.entity.Race;

import java.time.LocalDate;
import java.time.OffsetDateTime;

public record CooperativeMemberResponse(
        Integer id,
        String name,
        String email,
        OffsetDateTime createdAt,
        boolean isActive,
        LocalDate birthDate,
        LocalDate admissionDate,
        // Nula enquanto o cooperado estiver ativo
        LocalDate exclusionDate,
        boolean isPcd,
        // Raça e geração saem com código e rótulo: o código serve para filtro, o rótulo para exibir.
        // Os dois ficam nulos nos cadastros antigos, anteriores a esses campos.
        Race race,
        String raceLabel,
        Generation generation,
        String generationLabel
) {
}
