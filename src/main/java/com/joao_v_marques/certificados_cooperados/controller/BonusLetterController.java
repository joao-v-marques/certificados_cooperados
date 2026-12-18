package com.joao_v_marques.certificados_cooperados.controller;

import com.joao_v_marques.certificados_cooperados.dto.BonusLetterRequest;
import com.joao_v_marques.certificados_cooperados.dto.BonusLetterResponse;
import com.joao_v_marques.certificados_cooperados.dto.BonusLetterSummaryResponse;
import com.joao_v_marques.certificados_cooperados.security.UserPrincipal;
import com.joao_v_marques.certificados_cooperados.service.BonusLetterService;
import jakarta.validation.Valid;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;

import java.time.Year;
import java.util.List;

@RestController
@RequestMapping("/api/v1/bonus-letters")
public class BonusLetterController {

    private final BonusLetterService bonusLetterService;

    public BonusLetterController(BonusLetterService bonusLetterService) {
        this.bonusLetterService = bonusLetterService;
    }

    // Quem já tem carta salva no ano. Sem year assume o ano corrente, como a matriz
    @GetMapping
    public List<BonusLetterSummaryResponse> findSummary(@RequestParam(required = false) Integer year) {

        int baseYear = (year != null) ? year : Year.now().getValue();

        return bonusLetterService.findSummary(baseYear);
    }

    // 204 quando ainda não há carta: para a tela é só uma carta nova, não um erro a mostrar
    @GetMapping("/{year}/members/{memberId}")
    public ResponseEntity<BonusLetterResponse> find(@PathVariable int year, @PathVariable Integer memberId) {

        return bonusLetterService.find(year, memberId)
                .map(ResponseEntity::ok)
                .orElseGet(() -> ResponseEntity.noContent().build());
    }

    // PUT porque é upsert: a carta do cooperado no ano é uma só, criada ou substituída inteira
    @PutMapping(value = "/{year}/members/{memberId}", consumes = MediaType.APPLICATION_JSON_VALUE)
    public ResponseEntity<BonusLetterResponse> save(@PathVariable int year,
                                                    @PathVariable Integer memberId,
                                                    @Valid @RequestBody BonusLetterRequest request,
                                                    @AuthenticationPrincipal UserPrincipal currentUser) {

        return ResponseEntity.ok(bonusLetterService.save(year, memberId, request, currentUser.getId()));
    }
}
