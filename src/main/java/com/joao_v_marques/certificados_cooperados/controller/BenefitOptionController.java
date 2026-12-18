package com.joao_v_marques.certificados_cooperados.controller;

import com.joao_v_marques.certificados_cooperados.dto.BenefitOptionResponse;
import com.joao_v_marques.certificados_cooperados.service.BonusLetterService;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;

@RestController
@RequestMapping("/api/v1/benefit-options")
public class BenefitOptionController {

    private final BonusLetterService bonusLetterService;

    public BenefitOptionController(BonusLetterService bonusLetterService) {
        this.bonusLetterService = bonusLetterService;
    }

    // Catálogo que o modal da carta oferece: só as opções ativas, na ordem do sort_order
    @GetMapping
    public List<BenefitOptionResponse> findActive() {
        return bonusLetterService.findOptions();
    }
}
