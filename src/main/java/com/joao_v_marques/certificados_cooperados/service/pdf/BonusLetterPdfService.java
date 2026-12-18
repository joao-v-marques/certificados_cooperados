package com.joao_v_marques.certificados_cooperados.service.pdf;

import com.joao_v_marques.certificados_cooperados.dto.BonusEventColumnResponse;
import com.joao_v_marques.certificados_cooperados.dto.BonusPointsReportResponse;
import com.joao_v_marques.certificados_cooperados.dto.MemberBonusPointsResponse;
import com.joao_v_marques.certificados_cooperados.service.BonusLetterService;
import com.joao_v_marques.certificados_cooperados.service.BonusLetterService.LetterContent;
import com.joao_v_marques.certificados_cooperados.service.BonusLetterService.PdfData;
import com.joao_v_marques.certificados_cooperados.service.PointsBandPolicy;
import com.joao_v_marques.certificados_cooperados.service.Slug;
import org.springframework.stereotype.Service;

import java.io.IOException;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.stream.Collectors;
import java.util.stream.IntStream;
import java.util.zip.ZipEntry;
import java.util.zip.ZipOutputStream;

// Sem @Transactional de propósito: a leitura é do BonusLetterService.loadPdfData, e a geração
// do PDF, que é a parte lenta, roda sem conexão do pool presa.
@Service
public class BonusLetterPdfService {

    private static final String TEMPLATE = "pdf/bonus_letter";

    // Genérico até o cadastro ter o sexo do cooperado; é aqui que a saudação vai passar a variar
    private static final String SALUTATION = "Dr(a).";

    private static final DateTimeFormatter EVENT_DATE = DateTimeFormatter.ofPattern("dd/MM");

    private final BonusLetterService bonusLetterService;
    private final PdfRenderer pdfRenderer;

    public BonusLetterPdfService(BonusLetterService bonusLetterService, PdfRenderer pdfRenderer) {
        this.bonusLetterService = bonusLetterService;
        this.pdfRenderer = pdfRenderer;
    }

    // Um PDF pronto para virar resposta
    public record PdfFile(String filename, byte[] content) {
    }

    // Uma carta do lote, conferida e com o nome que terá dentro do zip, faltando só renderizar
    public record ArchiveEntry(String nameInZip, BonusLetterView view) {
    }

    public record LetterArchive(String filename, List<ArchiveEntry> entries) {
    }

    public PdfFile renderOne(int year, Integer memberId) {

        PdfData data = bonusLetterService.loadPdfData(year, memberId);

        // A matriz só tem cooperados ativos: inativo e inexistente caem aqui do mesmo jeito
        MemberBonusPointsResponse member = data.report().members().stream()
                .filter(row -> row.id().equals(memberId))
                .findFirst()
                .orElseThrow(() -> new IllegalArgumentException("Cooperado não encontrado ou inativo."));

        LetterContent letter = data.letters().stream()
                .findFirst()
                .orElseThrow(() -> new IllegalArgumentException(
                        "Preencha os benefícios do cooperado antes de gerar a carta."));

        BonusLetterView view = viewOf(data.report(), member, letter.benefitsSentence());

        return new PdfFile(fileNameOf(year, member.name()), render(view));
    }

    // Valida tudo antes de a resposta começar: depois que o zip começa a sair não dá mais para
    // devolver erro em JSON. Só a geração dos PDFs fica para o writeZip.
    public LetterArchive prepareArchive(int year) {

        PdfData data = bonusLetterService.loadPdfData(year, null);

        Map<Integer, String> sentenceByMember = data.letters().stream()
                .collect(Collectors.toMap(LetterContent::memberId, LetterContent::benefitsSentence));

        Set<String> usedNames = new HashSet<>();
        List<ArchiveEntry> entries = new ArrayList<>();

        // Percorre a matriz, e não as cartas: sai em ordem de nome, e a carta de quem foi
        // desativado depois de salvar fica de fora, como na tela
        for (MemberBonusPointsResponse member : data.report().members()) {
            String sentence = sentenceByMember.get(member.id());

            if (sentence == null) {
                continue;
            }

            entries.add(new ArchiveEntry(
                    uniqueName(fileNameOf(year, member.name()), usedNames),
                    viewOf(data.report(), member, sentence)));
        }

        if (entries.isEmpty()) {
            throw new IllegalArgumentException("Nenhuma carta preenchida para " + year + ".");
        }

        return new LetterArchive("pontuacao-premiada-" + year + ".zip", entries);
    }

    // Escreve o zip direto na resposta. Cada PDF é gerado inteiro em memória antes de abrir a
    // entrada: uma falha no meio não deixa uma entrada pela metade dentro do arquivo.
    public void writeZip(LetterArchive archive, OutputStream output) throws IOException {

        try (ZipOutputStream zip = new ZipOutputStream(output, StandardCharsets.UTF_8)) {
            for (ArchiveEntry entry : archive.entries()) {
                byte[] pdf = render(entry.view());

                zip.putNextEntry(new ZipEntry(entry.nameInZip()));
                zip.write(pdf);
                zip.closeEntry();
            }
        }
    }

    public byte[] render(BonusLetterView view) {
        return pdfRenderer.render(TEMPLATE, Map.of("letter", view));
    }

    private BonusLetterView viewOf(BonusPointsReportResponse report,
                                   MemberBonusPointsResponse member,
                                   String benefitsSentence) {

        Set<Integer> participated = new HashSet<>(member.participatedEventIds());

        List<BonusLetterView.Column> columns = new ArrayList<>();

        // Quem participou leva os pontos cheios do evento; quem não participou, zero
        for (BonusEventColumnResponse event : report.events()) {
            columns.add(new BonusLetterView.Column(
                    event.name() + " - " + EVENT_DATE.format(event.eventDate()),
                    event.points(),
                    participated.contains(event.id()) ? event.points() : 0));
        }

        // Os pontos de curso já vêm com o teto aplicado; o máximo da coluna é a própria meta
        columns.add(new BonusLetterView.Column(
                "CURSOS - CONGRESSOS - EVENTOS " + report.year(),
                report.annualGoalPoints(),
                member.coursePoints()));

        List<BonusLetterView.LegendBand> legend = IntStream.rangeClosed(1, PointsBandPolicy.BAND_COUNT)
                .mapToObj(band -> new BonusLetterView.LegendBand(
                        band,
                        PointsBandPolicy.lowerBoundOf(band),
                        PointsBandPolicy.upperBoundOf(band)))
                .toList();

        return new BonusLetterView(
                SALUTATION,
                member.name(),
                report.year(),
                report.year() + 1,
                columns,
                member.totalPoints(),
                member.percentage(),
                report.maxPossiblePoints(),
                member.band(),
                legend,
                benefitsSentence
        );
    }

    private static String fileNameOf(int year, String memberName) {
        return "pontuacao-" + year + "-" + Slug.of(memberName) + ".pdf";
    }

    // Dois nomes diferentes podem dar o mesmo slug ("João" e "Joao"); o zip não aceita entrada repetida
    private static String uniqueName(String name, Set<String> usedNames) {
        if (usedNames.add(name)) {
            return name;
        }

        String base = name.substring(0, name.length() - ".pdf".length());

        for (int sequence = 2; ; sequence++) {
            String candidate = base + "-" + sequence + ".pdf";

            if (usedNames.add(candidate)) {
                return candidate;
            }
        }
    }
}
