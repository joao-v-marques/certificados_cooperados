package com.joao_v_marques.certificados_cooperados.service.pdf;

import com.openhtmltopdf.outputdevice.helper.BaseRendererBuilder.FontStyle;
import com.openhtmltopdf.pdfboxout.PdfRendererBuilder;
import org.jsoup.Jsoup;
import org.jsoup.helper.W3CDom;
import org.springframework.core.io.ClassPathResource;
import org.springframework.stereotype.Component;
import org.thymeleaf.ITemplateEngine;
import org.thymeleaf.context.Context;

import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.UncheckedIOException;
import java.nio.ByteBuffer;
import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.Locale;
import java.util.Map;

// Converte um template Thymeleaf em PDF. Genérico de propósito: qualquer PDF futuro reaproveita,
// basta um template em templates/pdf/ e os recursos (CSS, imagens) em resources/pdf/.
@Component
public class PdfRenderer {

    private static final Locale PT_BR = Locale.forLanguageTag("pt-BR");

    // Raiz dos recursos do PDF: <img src="assets/..."> e <link href="...css"> resolvem a partir daqui
    private static final String RESOURCE_ROOT = "pdf/";

    // Fontes livres embutidas: sem elas os acentos e a aparência dependeriam da máquina que gera.
    // Carlito tem a métrica do Calibri (corpo do Word) e Liberation Sans a da Arial (tabela).
    private static final List<FontFile> FONTS = List.of(
            new FontFile("fonts/Carlito-Regular.ttf", "Carlito", 400),
            new FontFile("fonts/Carlito-Bold.ttf", "Carlito", 700),
            new FontFile("fonts/LiberationSans-Regular.ttf", "Liberation Sans", 400),
            new FontFile("fonts/LiberationSans-Bold.ttf", "Liberation Sans", 700)
    );

    // Tags da tabela de substituição de glifos: a original e a que o PDFBox não reconhece
    private static final int GSUB_TAG = tagOf("GSUB");
    private static final int DISABLED_GSUB_TAG = tagOf("xSUB");

    private final ITemplateEngine templateEngine;

    private final String baseUri;

    // Lidas uma vez só: no lote seriam centenas de leituras dos mesmos ~2 MB do classpath
    private final List<LoadedFont> fonts;

    public PdfRenderer(ITemplateEngine templateEngine) throws IOException {
        this.templateEngine = templateEngine;
        // URL de verdade, e não caminho de arquivo: dentro do jar os recursos não existem em disco
        this.baseUri = new ClassPathResource(RESOURCE_ROOT).getURL().toExternalForm();
        this.fonts = FONTS.stream().map(PdfRenderer::load).toList();
    }

    public byte[] render(String template, Map<String, Object> variables) {

        String html = templateEngine.process(template, new Context(PT_BR, variables));

        // O parser XML do OpenHTMLtoPDF quebra com &nbsp; e tag sem fechar; o jsoup tolera e
        // entrega um DOM W3C equivalente
        org.w3c.dom.Document document = new W3CDom().fromJsoup(Jsoup.parse(html, baseUri));

        ByteArrayOutputStream output = new ByteArrayOutputStream();

        PdfRendererBuilder builder = new PdfRendererBuilder();
        builder.useFastMode();
        builder.withW3cDocument(document, baseUri);

        for (LoadedFont font : fonts) {
            builder.useFont(() -> new ByteArrayInputStream(font.bytes()), font.family(), font.weight(),
                    FontStyle.NORMAL, true);
        }

        builder.toStream(output);

        try {
            builder.run();
        } catch (IOException ex) {
            // Em memória não há I/O real que falhe; se falhar, é defeito e vai para o handler como 500
            throw new UncheckedIOException("Falha ao gerar o PDF do template " + template, ex);
        }

        return output.toByteArray();
    }

    private static LoadedFont load(FontFile font) {
        try (InputStream input = new ClassPathResource(RESOURCE_ROOT + font.path()).getInputStream()) {
            return new LoadedFont(font.family(), font.weight(), withoutLigatures(input.readAllBytes()));
        } catch (IOException ex) {
            // Falha no boot, e não na primeira carta: fonte faltando é erro de empacotamento
            throw new UncheckedIOException("Fonte do PDF não encontrada: " + font.path(), ex);
        }
    }

    // O PDFBox 3 aplica as ligaduras da tabela GSUB ("ti", "tti", "fí") e não mapeia o glifo
    // de volta para as letras: o texto do PDF sai certo no papel, mas copiar ou pesquisar
    // "Guttierrez" e "benefícios" falha. Renomear a tabela na cópia em memória faz o PDFBox
    // ignorá-la; o arquivo da fonte não muda, e o subconjunto embutido no PDF já não leva GSUB.
    private static byte[] withoutLigatures(byte[] font) {
        ByteBuffer buffer = ByteBuffer.wrap(font);

        int tableCount = Short.toUnsignedInt(buffer.getShort(4));

        // Diretório de tabelas do TrueType: começa no byte 12, 16 bytes por tabela, tag nos 4 primeiros
        for (int i = 0; i < tableCount; i++) {
            int tagOffset = 12 + i * 16;

            if (buffer.getInt(tagOffset) == GSUB_TAG) {
                buffer.putInt(tagOffset, DISABLED_GSUB_TAG);
            }
        }

        return font;
    }

    private static int tagOf(String tag) {
        return ByteBuffer.wrap(tag.getBytes(StandardCharsets.US_ASCII)).getInt();
    }

    private record FontFile(String path, String family, int weight) {
    }

    private record LoadedFont(String family, int weight, byte[] bytes) {
    }
}
