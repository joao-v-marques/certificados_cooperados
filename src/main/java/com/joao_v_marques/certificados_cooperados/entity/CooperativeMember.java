package com.joao_v_marques.certificados_cooperados.entity;

import jakarta.persistence.*;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.util.Optional;

@Entity
@Table(name = "cooperative_members")
@Getter
@Setter
@NoArgsConstructor
public class CooperativeMember {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Integer id;

    @Column(name = "name", nullable = false, unique = true)
    private String name;

    @Column(name = "email", unique = true)
    private String email;

    @Column(name = "created_at", nullable = false)
    private OffsetDateTime createdAt = OffsetDateTime.now();

    @Column(name = "is_active", nullable = false)
    private boolean isActive = true;

    // A geração sai daqui por getGeneration(); não existe coluna para ela
    @Column(name = "birth_date")
    private LocalDate birthDate;

    @Column(name = "admission_date")
    private LocalDate admissionDate;

    // Gravada pelo service na desativação, junto com isActive = false, e limpa na reativação; nunca vem do cadastro nem da edição
    @Column(name = "exclusion_date")
    private LocalDate exclusionDate;

    @Column(name = "is_pcd", nullable = false)
    private boolean isPcd = false;

    // STRING e não ORDINAL: reordenar o enum não pode trocar a raça de ninguém
    @Enumerated(EnumType.STRING)
    @Column(name = "race", length = 20)
    private Race race;

    // Calculada a cada leitura; vazia enquanto a data de nascimento não for cadastrada
    public Optional<Generation> getGeneration() {
        return Generation.of(birthDate);
    }
}
