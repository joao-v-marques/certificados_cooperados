package com.joao_v_marques.certificados_cooperados.service.pdf;

import java.util.List;

// Tudo o que o template da carta mostra, já formatado: o template só posiciona, não calcula
public record BonusLetterView(
        String salutation,
        String memberName,
        int baseYear,
        int benefitsYear,
        List<Column> columns,
        int totalPoints,
        int percentage,
        int maxPossiblePoints,
        int band,
        List<LegendBand> legend,
        String benefitsSentence
) {

    // Uma coluna de pontuação da tabela: os eventos do ano e, por último, os cursos
    public record Column(String title, int maxPoints, int points) {
    }

    // Os limites saem da PointsBandPolicy; o texto e a cor de cada faixa ficam no template
    public record LegendBand(int band, int lowerBoundPercent, int upperBoundPercent) {
    }
}
