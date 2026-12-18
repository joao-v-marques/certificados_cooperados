package com.joao_v_marques.certificados_cooperados.entity;

import jakarta.persistence.*;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

@Entity
@Table(name = "bonus_letter_items")
@Getter
@Setter
@NoArgsConstructor
public class BonusLetterItem {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Integer id;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "bonus_letter_id", nullable = false)
    private BonusLetter bonusLetter;

    // Só rastreabilidade: o texto da carta é o renderedText, não o template atual da opção
    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "benefit_option_id", nullable = false)
    private BenefitOption benefitOption;

    @Column(name = "quantity")
    private Integer quantity;

    // Cópia do texto no momento em que foi salvo, para a carta emitida não mudar se o catálogo mudar
    @Column(name = "rendered_text", nullable = false, length = 250)
    private String renderedText;

    @Column(name = "position", nullable = false)
    private int position;
}
