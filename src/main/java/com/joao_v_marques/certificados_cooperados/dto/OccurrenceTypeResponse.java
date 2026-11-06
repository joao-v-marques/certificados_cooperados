package com.joao_v_marques.certificados_cooperados.dto;

import com.joao_v_marques.certificados_cooperados.entity.OccurrenceRelationship;

public record OccurrenceTypeResponse(
        Integer id,
        String name,
        OccurrenceRelationship relationship,
        Boolean isActive
) {}
