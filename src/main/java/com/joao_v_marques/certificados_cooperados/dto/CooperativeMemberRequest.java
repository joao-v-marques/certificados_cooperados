package com.joao_v_marques.certificados_cooperados.dto;

import com.joao_v_marques.certificados_cooperados.entity.Race;
import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Past;
import jakarta.validation.constraints.PastOrPresent;
import jakarta.validation.constraints.Size;

import java.time.LocalDate;

public record CooperativeMemberRequest(

        @NotBlank(message = "Informe o nome do cooperado")
        @Size(max = 255, message = "O nome deve ter no máximo 255 caracteres")
        String name,

        // Campo opcional: vazio passa na validação e o service transforma em null
        @Email(message = "Informe um email válido")
        @Size(max = 255, message = "O email deve ter no máximo 255 caracteres")
        String email,

        // A regra "admissão depois do nascimento" é cruzada entre campos e fica no service
        @NotNull(message = "Informe a data de nascimento")
        @Past(message = "A data de nascimento precisa estar no passado")
        LocalDate birthDate,

        @NotNull(message = "Informe a data de admissão")
        @PastOrPresent(message = "A data de admissão não pode estar no futuro")
        LocalDate admissionDate,

        // Boolean, e não boolean: no Jackson 3 primitivo ausente no JSON é recusado.
        // Nulo ou ausente o service grava false.
        Boolean isPcd,

        // Quem preferir não declarar vai como NOT_DECLARED, nunca em branco
        @NotNull(message = "Selecione a raça/cor do cooperado")
        Race race

        // exclusionDate não entra aqui de propósito: vem só na desativação (CooperativeMemberDeactivateRequest)
)  {}
