package com.joao_v_marques.certificados_cooperados.entity;

public enum OccurrenceRelationship {
    MEMBER,
    NETWORK,
    BOTH;

    // Um tipo BOTH serve aos dois lados; os demais só ao próprio
    public boolean accepts(OccurrenceRelationship side) {
        return this == BOTH || this == side;
    }
}
