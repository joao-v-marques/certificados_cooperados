package com.joao_v_marques.certificados_cooperados.entity;

import java.time.LocalDate;
import java.util.Optional;

// Geração do cooperado, derivada do ano de nascimento. Não tem coluna no banco:
// se a régua mudar, basta mexer aqui que todos os cooperados se reclassificam.
// Faixas na convenção mais usada (Pew Research), com os anos inclusivos.
public enum Generation {
    SILENT("Geração silenciosa", Integer.MIN_VALUE, 1945),
    BABY_BOOMER("Baby Boomer", 1946, 1964),
    GEN_X("Geração X", 1965, 1980),
    MILLENNIAL("Millennial (Geração Y)", 1981, 1996),
    GEN_Z("Geração Z", 1997, 2012),
    GEN_ALPHA("Geração Alpha", 2013, Integer.MAX_VALUE);

    private final String label;
    private final int firstYear;
    private final int lastYear;

    Generation(String label, int firstYear, int lastYear) {
        this.label = label;
        this.firstYear = firstYear;
        this.lastYear = lastYear;
    }

    public String getLabel() {
        return label;
    }

    // Vazio quando o cooperado ainda não tem data de nascimento cadastrada
    public static Optional<Generation> of(LocalDate birthDate) {
        if (birthDate == null) {
            return Optional.empty();
        }

        int year = birthDate.getYear();

        for (Generation generation : values()) {
            if (year >= generation.firstYear && year <= generation.lastYear) {
                return Optional.of(generation);
            }
        }

        // As faixas cobrem de MIN_VALUE a MAX_VALUE sem buraco, então não chega aqui
        throw new IllegalStateException("Ano sem geração definida: " + year);
    }
}
