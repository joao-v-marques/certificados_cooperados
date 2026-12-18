package com.joao_v_marques.certificados_cooperados.dto;

import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.PastOrPresent;

import java.time.LocalDate;

public record CooperativeMemberDeactivateRequest(

        // A regra "exclusão não antes da admissão" depende do cooperado gravado e fica no service
        @NotNull(message = "Informe a data de exclusão")
        @PastOrPresent(message = "A data de exclusão não pode estar no futuro")
        LocalDate exclusionDate
) {}
