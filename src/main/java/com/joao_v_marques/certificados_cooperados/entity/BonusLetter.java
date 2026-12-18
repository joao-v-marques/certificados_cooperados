package com.joao_v_marques.certificados_cooperados.entity;

import jakarta.persistence.*;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

import java.time.OffsetDateTime;
import java.util.ArrayList;
import java.util.List;

@Entity
@Table(name = "bonus_letters")
@Getter
@Setter
@NoArgsConstructor
public class BonusLetter {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Integer id;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "cooperative_member_id", nullable = false)
    private CooperativeMember cooperativeMember;

    // O ano dos benefícios é sempre baseYear + 1: calculado, nunca gravado
    @Column(name = "base_year", nullable = false)
    private int baseYear;

    @Column(name = "complement", length = 300)
    private String complement;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "updated_by", nullable = false)
    private User updatedBy;

    @Column(name = "created_at", nullable = false)
    private OffsetDateTime createdAt = OffsetDateTime.now();

    @Column(name = "updated_at", nullable = false)
    private OffsetDateTime updatedAt = OffsetDateTime.now();

    // A carta é dona dos itens: salvar substitui a lista inteira, e o orphanRemoval apaga os que saíram
    @OneToMany(mappedBy = "bonusLetter", cascade = CascadeType.ALL, orphanRemoval = true)
    @OrderBy("position asc")
    private List<BonusLetterItem> items = new ArrayList<>();
}
