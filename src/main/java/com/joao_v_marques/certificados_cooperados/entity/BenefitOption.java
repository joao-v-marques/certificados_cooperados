package com.joao_v_marques.certificados_cooperados.entity;

import jakarta.persistence.*;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

import java.time.OffsetDateTime;

@Entity
@Table(name = "benefit_options")
@Getter
@Setter
@NoArgsConstructor
public class BenefitOption {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Integer id;

    @Column(name = "label", nullable = false, length = 100)
    private String label;

    // Aceita {n} e {n*K}; quem interpreta é o BenefitTextPolicy
    @Column(name = "text_template", nullable = false, length = 200)
    private String textTemplate;

    @Column(name = "requires_quantity", nullable = false)
    private boolean requiresQuantity;

    @Column(name = "sort_order", nullable = false)
    private int sortOrder;

    @Column(name = "is_active", nullable = false)
    private boolean isActive = true;

    @Column(name = "created_at", nullable = false)
    private OffsetDateTime createdAt = OffsetDateTime.now();
}
