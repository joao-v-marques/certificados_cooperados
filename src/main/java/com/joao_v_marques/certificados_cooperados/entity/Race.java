package com.joao_v_marques.certificados_cooperados.entity;

// Categorias de cor/raça do IBGE, sempre autodeclaradas pelo cooperado.
// O nome da constante é o que vai para o banco (ver ck_cooperative_member_race na V10):
// renomear uma constante exige migration.
public enum Race {
    WHITE("Branca"),
    BLACK("Preta"),
    BROWN("Parda"),
    YELLOW("Amarela"),
    INDIGENOUS("Indígena"),
    // Recusar a declaração é uma resposta válida, diferente de "ainda não perguntado" (null)
    NOT_DECLARED("Não declarada");

    private final String label;

    Race(String label) {
        this.label = label;
    }

    public String getLabel() {
        return label;
    }
}
