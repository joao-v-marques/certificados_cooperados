package com.joao_v_marques.certificados_cooperados.controller;

import com.joao_v_marques.certificados_cooperados.dto.BonusLetterRequest;
import com.joao_v_marques.certificados_cooperados.dto.BonusLetterResponse;
import com.joao_v_marques.certificados_cooperados.dto.BonusLetterSummaryResponse;
import com.joao_v_marques.certificados_cooperados.security.UserPrincipal;
import com.joao_v_marques.certificados_cooperados.service.BonusLetterService;
import com.joao_v_marques.certificados_cooperados.service.pdf.BonusLetterPdfService;
import jakarta.validation.Valid;
import org.springframework.http.ContentDisposition;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.servlet.mvc.method.annotation.StreamingResponseBody;

import java.nio.charset.StandardCharsets;
import java.time.Year;
import java.util.List;

@RestController
@RequestMapping("/api/v1/bonus-letters")
public class BonusLetterController {

    private final BonusLetterService bonusLetterService;
    private final BonusLetterPdfService bonusLetterPdfService;

    public BonusLetterController(BonusLetterService bonusLetterService,
                                 BonusLetterPdfService bonusLetterPdfService) {
        this.bonusLetterService = bonusLetterService;
        this.bonusLetterPdfService = bonusLetterPdfService;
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

    // Sem produces = application/pdf de propósito: com ele um 400 não consegue sair como ApiError
    // em JSON e vira 500. O PDF é gerado inteiro antes de responder pelo mesmo motivo.
    @GetMapping("/{year}/members/{memberId}/pdf")
    public ResponseEntity<byte[]> downloadPdf(@PathVariable int year, @PathVariable Integer memberId) {

        BonusLetterPdfService.PdfFile pdf = bonusLetterPdfService.renderOne(year, memberId);

        ContentDisposition disposition = ContentDisposition.attachment()
                .filename(pdf.filename(), StandardCharsets.UTF_8)
                .build();

        return ResponseEntity.ok()
                .header(HttpHeaders.CONTENT_DISPOSITION, disposition.toString())
                .contentType(MediaType.APPLICATION_PDF)
                .body(pdf.content());
    }

    // Um PDF por cooperado ativo com carta salva no ano. A validação (ano, existir carta) roda
    // aqui, antes do corpo: depois que o stream começa não dá mais para responder 400 em JSON
    @GetMapping("/{year}/pdf")
    public ResponseEntity<StreamingResponseBody> downloadArchive(@PathVariable int year) {

        BonusLetterPdfService.LetterArchive archive = bonusLetterPdfService.prepareArchive(year);

        ContentDisposition disposition = ContentDisposition.attachment()
                .filename(archive.filename(), StandardCharsets.UTF_8)
                .build();

        return ResponseEntity.ok()
                .header(HttpHeaders.CONTENT_DISPOSITION, disposition.toString())
                .contentType(MediaType.parseMediaType("application/zip"))
                .body(output -> bonusLetterPdfService.writeZip(archive, output));
    }
}
